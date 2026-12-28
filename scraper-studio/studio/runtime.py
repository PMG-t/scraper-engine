"""Graph interpreter, independent of Selenium. Python objects stay in the runtime."""
from __future__ import annotations

import inspect
import json
import threading
import time
import traceback
from collections import defaultdict
from dataclasses import dataclass, field
from typing import Any, Callable

BRANCHES = {"if": ("true", "false"), "while": ("body", "done"),
            "foreach": ("body", "done"), "iterated": ("body", "done"),
            "end": (), "break": (), "continue": ()}
NODE_TYPES = {"open", "read", "click", "write", "scroll", "key", "hover", "wait",
              "python", "procedure", "wait_enter", *BRANCHES}


class StudioError(RuntimeError):
    pass


class Cancelled(StudioError):
    pass


def preview(value: Any, depth=0, seen=None):
    """JSON-safe inspection only; never replace the real object in the runtime."""
    if depth > 7:
        return "<depth limit>"
    if value is None or isinstance(value, (str, bool, int)):
        return value[:50000] if isinstance(value, str) else value
    if isinstance(value, float):
        return value if value == value and abs(value) != float("inf") else str(value)
    seen = set() if seen is None else seen
    if id(value) in seen:
        return "<cycle>"
    seen = seen | {id(value)}
    if isinstance(value, dict):
        return {str(k): preview(v, depth+1, seen) for k, v in list(value.items())[:500]}
    if isinstance(value, (list, tuple, set)):
        return [preview(v, depth+1, seen) for v in list(value)[:500]]
    # Selenium values are retained as live objects in memory, not JSON.
    if hasattr(value, "id") and type(value).__name__ == "WebElement":
        return {"$type": "WebElement", "id": value.id}
    if type(value).__name__ == "DataFrame":
        return {"$type": "DataFrame", "rows": preview(value.head(500).to_dict("records"), depth+1, seen)}
    return {"$type": type(value).__name__, "repr": repr(value)[:1000]}


def typed(value, kind):
    kind = (kind or "any").replace(" ", "")
    if kind in {"any", "Any", "object", ""}:
        return True
    if kind.endswith("?"):
        return value is None or typed(value, kind[:-1])
    if kind.startswith("list[") and kind.endswith("]"):
        return isinstance(value, list) and all(typed(x, kind[5:-1]) for x in value)
    aliases = {"str": str, "int": int, "float": (int, float), "bool": bool,
               "list": list, "dict": dict, "None": type(None), "null": type(None)}
    if kind in {"WebElement", "element"}:
        return type(value).__name__ == "WebElement"
    if kind not in aliases:
        raise StudioError(f"Unknown schema type: {kind}")
    if kind in {"int", "float"} and isinstance(value, bool):
        return False
    return isinstance(value, aliases[kind])


def manual(value, kind):
    if kind == "str?" and isinstance(value, str):
        return None if value == "null" else value
    if not isinstance(value, str) or kind in {"str", "any", "Any", "object"}:
        return value
    if kind == "bool" and value.lower() in {"true", "false"}:
        return value.lower() == "true"
    if kind in {"None", "null"} and value.lower() in {"none", "null", ""}:
        return None
    try:
        return json.loads(value)
    except ValueError:
        return value


def path_value(value, parts):
    for part in parts:
        if isinstance(value, dict):
            if part not in value:
                raise StudioError(f"Field '{part}' missing from data source")
            value = value[part]
        elif isinstance(value, (list, tuple)):
            try:
                value = value[int(part)]
            except (ValueError, IndexError):
                raise StudioError(f"Invalid list index: {part}") from None
        else:
            raise StudioError(f"Cannot access '{part}' on {type(value).__name__}")
    return value


def validate_graph(graph, *, depth=0, seen=None):
    seen = set() if seen is None else seen
    if depth > 12:
        raise StudioError("Nested procedure depth exceeds 12")
    if not isinstance(graph, dict) or not isinstance(graph.get("nodes"), list) or not isinstance(graph.get("links"), list):
        raise StudioError("Pipeline must contain nodes and links arrays")
    if len(graph["nodes"]) > 1000:
        raise StudioError("Maximum 1000 nodes per graph")
    nodes = {}
    for n in graph["nodes"]:
        if not isinstance(n, dict) or not isinstance(n.get("id"), str) or not n["id"] or n["id"] in nodes:
            raise StudioError("Nodes must have unique non-empty string IDs")
        if n.get("type") not in NODE_TYPES:
            raise StudioError(f"Unknown node type: {n.get('type')}")
        if n["id"] in seen:
            raise StudioError(f"Node IDs must be unique across nested graphs: {n['id']}")
        seen.add(n["id"])
        nodes[n["id"]] = n
        for direction in ("input", "output"):
            fields = n.get(direction, [])
            if not isinstance(fields, list):
                raise StudioError(f"{n['id']}: {direction} schema must be a list")
            names = [f.get("name") for f in fields if isinstance(f, dict)]
            if len(names) != len(fields) or any(not isinstance(x, str) or not x for x in names) or len(set(names)) != len(names):
                raise StudioError(f"{n['id']}: invalid/duplicate {direction} field")
        if n.get("type") == "procedure" and n.get("subgraph"):
            validate_graph(n["subgraph"], depth=depth+1, seen=seen)
    edges = {}
    for e in graph["links"]:
        if not isinstance(e, dict) or e.get("from") not in nodes or e.get("to") not in nodes:
            raise StudioError("Connection references a missing node")
        if e.get("kind") == "data":
            continue
        if e.get("kind") != "control":
            raise StudioError("Connection kind must be control or data")
        port = e.get("fromPort", "out")
        key = (e["from"], port)
        if port not in BRANCHES.get(nodes[e["from"]]["type"], ("out",)):
            raise StudioError(f"Invalid control port: {key}")
        if key in edges:
            raise StudioError(f"Only one outgoing control connection per port: {key}")
        edges[key] = e["to"]
    entry = graph.get("entry")
    if entry is not None and entry not in nodes:
        raise StudioError("Entry node does not exist")
    if entry is None and nodes:
        incoming = set(edges.values())
        roots = [n for n in nodes.values() if n["id"] not in incoming]
        entry = next((n["id"] for n in roots if n["type"] == "open"), None)
        entry = entry or (roots[0]["id"] if roots else next(iter(nodes)))
    return nodes, edges, entry


@dataclass
class Loop:
    id: str
    index: int
    item: Any = None
    name: str = "item"


@dataclass
class Frame:
    id: str
    iterator: Any = None
    count: int = 0


@dataclass
class Context:
    adapter: Any
    outputs: dict = field(default_factory=dict)
    history: dict = field(default_factory=lambda: defaultdict(list))
    variables: dict = field(default_factory=dict)
    inputs: dict = field(default_factory=dict)
    loops: list[Loop] = field(default_factory=list)
    names: dict = field(default_factory=dict)
    node_loops: dict = field(default_factory=dict)
    debug_loops: list[Loop] = field(default_factory=list)
    # Last successful execution, with real Python objects (not UI previews).
    node_inputs: dict = field(default_factory=dict)
    node_raw: dict = field(default_factory=dict)

    @property
    def driver(self):
        return self.adapter.driver

    @property
    def scraper(self):
        return self.adapter.scraper

    @property
    def loop(self):
        return self.loops[-1] if self.loops else None

    @property
    def page_available(self):
        return not self.variables.get("_pagination_finished", False)

    def by_name(self, name):
        return self.outputs[self.names[name]]

    def xpath(self, expression):
        return self.adapter.elements(expression)

    def exists(self, xpath, enabled=False):
        elements = self.xpath(xpath)
        return any(e.is_enabled() and e.get_attribute("aria-disabled") != "true" for e in elements) if enabled else bool(elements)


class Runtime:
    def __init__(self, adapter, emit: Callable | None = None, cancel: threading.Event | None = None, max_steps=10000, pause: Callable | None = None):
        self.adapter = adapter
        self.emit = emit or (lambda event: None)
        self.cancel = cancel or threading.Event()
        self.max_steps = max_steps
        self.pause = pause
        self.steps = 0
        self.context = Context(adapter)
        self._checkpoint = None

    def check(self):
        if self.cancel.is_set():
            raise Cancelled("Execution stopped")
        if self.steps >= self.max_steps:
            raise StudioError(f"Execution limit reached ({self.max_steps} nodes)")

    def code(self, node, key, function, **arguments):
        source = node.get(key)
        if not source or not str(source).strip():
            return arguments.get("inputs" if function == "pre_input" else "result")
        namespace = {"ctx": self.context, "__name__": "__studio_node__"}
        exec(compile(source, f"<{node.get('name', node['id'])}:{key}>", "exec"), namespace)
        fn = namespace.get(function)
        if not callable(fn):
            raise StudioError(f"{key} must define {function}(...)")
        values = {**arguments, "ctx": self.context}
        sig = inspect.signature(fn)
        kwargs = {name: values[name] for name, param in sig.parameters.items()
                  if name in values and param.kind in (param.POSITIONAL_OR_KEYWORD, param.KEYWORD_ONLY)}
        return fn(**kwargs)

    def resolve(self, source, value, kind):
        ctx = self.context
        if source in (None, "", "manual"):
            return manual(value, kind)
        parts = source.split(".")
        if parts[0] == "loop":
            if ctx.loop is None:
                raise StudioError("No current loop context")
            if len(parts) < 2:
                return ctx.loop
            attr = {"item": ctx.loop.item, "index": ctx.loop.index, ctx.loop.name: ctx.loop.item}
            return path_value(attr, parts[1:])
        if parts[0] == "input":
            return path_value(ctx.inputs, parts[1:])
        if parts[0] == "variables":
            return path_value(ctx.variables, parts[1:])
        if len(parts) < 2 or parts[1] != "output":
            raise StudioError(f"Invalid data source: {source}")
        if parts[0] not in ctx.outputs:
            raise StudioError(f"Source node has not been executed: {parts[0]}")
        return path_value(ctx.outputs[parts[0]], parts[2:])

    def inputs(self, n):
        out = {}
        for f in n.get("input", []):
            value = self.resolve(f.get("source"), f.get("value"), f.get("type", "any"))
            if not typed(value, f.get("type")):
                raise StudioError(f"Input {f['name']}: expected {f.get('type')}, got {type(value).__name__}")
            out[f["name"]] = value
        if n.get("preInput"):
            out = self.code(n, "preInput", "pre_input", inputs=out)
            if not isinstance(out, dict):
                raise StudioError("pre_input must return a dict")
        return out

    def output(self, n, raw, inputs):
        value = self.code(n, "preOutput", "pre_output", result=raw, inputs=inputs) if n.get("preOutput") else raw
        fields = n.get("output", [])
        if not fields:
            return value
        if len(fields) == 1 and fields[0]["name"] == "result":
            if not typed(value, fields[0].get("type")):
                raise StudioError(f"Output result: expected {fields[0].get('type')}, got {type(value).__name__}")
            return value
        if not isinstance(value, dict):
            raise StudioError("Named output fields require dict returned by operation/pre_output")
        for f in fields:
            if f["name"] not in value or not typed(value[f["name"]], f.get("type")):
                raise StudioError(f"Output field '{f['name']}' missing or incompatible with {f.get('type')}")
        return {f["name"]: value[f["name"]] for f in fields}

    def condition(self, n, params):
        if n.get("conditionMode") == "python":
            return bool(self.code(n, "conditionCode", "condition", inputs=params))
        if n.get("conditionMode") == "input":
            return bool(params.get("condition"))
        if n.get("conditionMode") == "pages":
            return self.context.page_available
        return self.context.exists(params.get("xpath", n.get("xpath")), n.get("conditionMode") == "xpath_enabled")

    def iterable(self, n, params):
        mode = n.get("sourceMode", "input")
        if mode == "python":
            value = self.code(n, "iterableCode", "iterable", inputs=params)
        elif mode == "xpath":
            value = self.context.xpath(params.get("xpath", n.get("xpath")))
        elif mode == "range":
            value = range(int(params.get("times", n.get("times", 0))))
        else:
            value = params.get("items")
        try:
            return iter(value)
        except TypeError as exc:
            raise StudioError("For Each source must be iterable") from exc

    def _record(self, n, inputs, raw, value, branch, raw_snapshot=None):
        ctx = self.context
        ctx.outputs[n["id"]] = value
        ctx.node_inputs[n["id"]] = inputs
        ctx.node_raw[n["id"]] = raw
        ctx.names[n.get("name", n["id"])] = n["id"]
        ctx.node_loops[n["id"]] = list(ctx.loops)
        record = {"node": n["id"], "name": n.get("name", n["id"]), "branch": branch,
                  "input": preview(inputs), "raw": raw_snapshot if raw_snapshot is not None else preview(raw), "result": preview(value),
                  "loop": preview({"id": ctx.loop.id, "index": ctx.loop.index, "item": ctx.loop.item}) if ctx.loop else None,
                  "url": self.adapter.url, "time": time.strftime("%H:%M:%S")}
        ctx.history[n["id"]].append((record, value))
        self.emit({"kind": "finished", **record})
        return value

    def _operation(self, n, params):
        kind = n["type"]
        if kind == "wait_enter":
            if self.pause is None:
                raise StudioError("Wait for Enter requires a manual-resume handler")
            self.pause(n)
            if self.cancel.is_set():
                raise Cancelled("Execution stopped")
            return None
        if kind == "python":
            return self.code(n, "python", "run", inputs=params)
        if kind == "procedure":
            if not n.get("subgraph", {}).get("nodes"):
                raise StudioError("Procedure subgraph is empty")
            parent = self.context
            child = Context(parent.adapter, variables=parent.variables, inputs=params, loops=list(parent.loops))
            self.context = child
            try:
                result, executed_end = self._graph(n["subgraph"], None)
                if executed_end:
                    return result
                return {x.get("name", x["id"]): child.outputs[x["id"]]
                        for x in n["subgraph"]["nodes"] if x["id"] in child.outputs}
            finally:
                self.context = parent
        if kind == "end":
            source = params.get("collectFrom", n.get("collectFrom"))
            if source:
                history = self.context.history.get(source, [])
                result = []
                for _, value in history:
                    result.extend(value if isinstance(value, list) else [value])
                return result
            return list(self.context.outputs.values())
        return self.adapter.execute(kind, {**n, **params}, self.context)

    @staticmethod
    def _graph_key(nodes, edges):
        # Code edits are allowed between Run until and Run from; rewiring is not.
        return (tuple(sorted((key, node["type"]) for key, node in nodes.items())),
                tuple(sorted((a, port, b) for (a, port), b in edges.items())))

    def _save_checkpoint(self, nodes, edges, frames, scope_base):
        active = list(self.context.loops[scope_base:])
        self._checkpoint = (self._graph_key(nodes, edges), dict(frames), active)

    def _frames_for_start(self, nodes, edges, start):
        # A structured loop body is reachable from Body without crossing
        # its own header or Done destination. Starting there needs a live iterator.
        adjacency = defaultdict(list)
        for (src, _), dst in edges.items():
            adjacency[src].append(dst)
        required = set()
        for loop_id, n in nodes.items():
            if n["type"] not in {"foreach", "while", "iterated"}:
                continue
            body = edges.get((loop_id, "body"))
            if not body:
                continue
            visited = {loop_id, edges.get((loop_id, "done"))}
            stack = [body]
            while stack:
                current = stack.pop()
                if current in visited:
                    continue
                visited.add(current)
                if current == start:
                    required.add(loop_id)
                    break
                stack.extend(adjacency[current])
        if not required:
            return {}, []
        cp = self._checkpoint
        if not cp or cp[0] != self._graph_key(nodes, edges) or not required.issubset(cp[1]):
            raise StudioError("Run from inside a loop requires an active loop from Run until. Start from the loop header or use Run until first.")
        loops = [loop for loop in cp[2] if loop.id in required]
        if {loop.id for loop in loops} != required:
            raise StudioError("The selected node has no active loop iteration. Use Run until first.")
        return {key: cp[1][key] for key in required}, loops

    def _graph(self, graph, until, *, start=None, resume=None):
        nodes, edges, current = validate_graph(graph)
        if start is not None:
            current = start
        frames: dict[str, Frame] = {}
        scope_base = len(self.context.loops)
        if resume is not None:
            frames, loops = resume
            self.context.loops.extend(loops)
        last = None
        try:
            while current:
                self.check()
                self.steps += 1
                n = nodes[current]
                self.emit({"kind": "started", "node": current, "name": n.get("name", current), "time": time.strftime("%H:%M:%S")})
                try:
                    params = self.inputs(n)
                    kind = n["type"]
                    branch = "out"
                    if kind in {"break", "continue"}:
                        active = self.context.loops[scope_base:]
                        target = n.get("loopTarget") or (active[-1].id if active else None)
                        if target not in frames:
                            raise StudioError("Break/Continue requires an active loop in this graph")
                        target_index = next(i for i, loop in enumerate(self.context.loops) if loop.id == target)
                        for loop in self.context.loops[target_index+1:]:
                            frames.pop(loop.id, None)
                        del self.context.loops[target_index+1:]
                        self._record(n, params, None, self.output(n, None, params), kind)
                        if current == until:
                            self.context.debug_loops = list(self.context.loops)
                            self._save_checkpoint(nodes, edges, frames, scope_base)
                            return None, False
                        if kind == "break":
                            frames.pop(target)
                            del self.context.loops[target_index:]
                            current = edges.get((target, "done"))
                        else:
                            current = target
                        continue
                    if kind == "if":
                        raw = self.condition(n, params)
                        branch = "true" if raw else "false"
                    elif kind in {"while", "foreach", "iterated"}:
                        frame = frames.get(current)
                        if frame is None:
                            frame = Frame(current, self.iterable(n, params) if kind != "while" else None)
                            frames[current] = frame
                        try:
                            if kind == "while":
                                if not self.condition(n, params):
                                    raise StopIteration
                                item = None
                            else:
                                item = next(frame.iterator)
                        except StopIteration:
                            raw = {"iterations": frame.count}
                            branch = "done"
                            frames.pop(current, None)
                            self.context.loops[:] = [l for l in self.context.loops if l.id != current]
                        else:
                            cap = int(params.get("maxIterations", n.get("maxIterations", 100)))
                            if cap < 1 or frame.count >= cap:
                                raise StudioError(f"Maximum iterations reached ({cap})")
                            loop = Loop(current, frame.count, item, n.get("loopVariable", "item"))
                            frame.count += 1
                            self.context.loops[:] = [l for l in self.context.loops if l.id != current]
                            self.context.loops.append(loop)
                            raw = {"index": loop.index, "item": item}
                            branch = "body"
                    else:
                        raw = self._operation(n, params)
                        if kind == "end":
                            branch = "end"
                    raw_snapshot = preview(raw)
                    last = self.output(n, raw, params)
                    self._record(n, params, raw, last, branch, raw_snapshot)
                except Exception as exc:
                    self.emit({"kind": "error", "node": current, "name": n.get("name", current), "error": str(exc),
                               "traceback": traceback.format_exc(), "time": time.strftime("%H:%M:%S")})
                    raise
                if current == until or branch == "end":
                    if current == until:
                        self.context.debug_loops = list(self.context.loops)
                        self._save_checkpoint(nodes, edges, frames, scope_base)
                    return last, branch == "end"
                next_id = edges.get((current, branch))
                if branch in {"true", "false", "body", "done"} and next_id is None:
                    raise StudioError(f"{n.get('name', current)}: missing {branch} connection")
                current = next_id
            return last, False
        finally:
            del self.context.loops[scope_base:]

    def run(self, graph, *, mode="pipeline", node_id=None, initial_inputs=None):
        nodes, edges, _ = validate_graph(graph)
        self.steps = 0
        if mode == "node":
            if node_id not in nodes:
                raise StudioError("Select an existing node")
            n = nodes[node_id]
            if initial_inputs is not None:
                self.context.inputs = initial_inputs
            self.check()
            self.steps = 1
            self.emit({"kind": "started", "node": node_id, "name": n.get("name", node_id), "time": time.strftime("%H:%M:%S")})
            saved_loops = self.context.loops
            self.context.loops = list(self.context.node_loops.get(node_id, self.context.debug_loops))
            try:
                params = self.inputs(n)
                kind = n["type"]
                if kind in {"if", "while"}:
                    raw = self.condition(n, params)
                    if kind == "while":
                        raw = {"condition": raw}
                    branch = "true" if (raw if kind == "if" else raw["condition"]) else "false"
                elif kind in {"foreach", "iterated"}:
                    raw = {"items": [preview(x) for x in __import__("itertools").islice(self.iterable(n, params), 20)]}
                    branch = "preview"
                elif kind in {"break", "continue"}:
                    raise StudioError("Run Break/Continue inside a pipeline")
                else:
                    raw, branch = self._operation(n, params), "out"
                raw_snapshot = preview(raw)
                return self._record(n, params, raw, self.output(n, raw, params), branch, raw_snapshot)
            except Exception as exc:
                self.emit({"kind": "error", "node": node_id, "error": str(exc), "traceback": traceback.format_exc(), "time": time.strftime("%H:%M:%S")})
                raise
            finally:
                self.context.loops = saved_loops
        if mode == "from":
            if node_id not in nodes:
                raise StudioError("Run from requires a valid node")
            resume = self._frames_for_start(nodes, edges, node_id)
            self._checkpoint = None  # iterators can only be consumed once
            if initial_inputs is not None:
                self.context.inputs = initial_inputs
            self.context.debug_loops = []
            result, _ = self._graph(graph, None, start=node_id, resume=resume)
            return result
        self._checkpoint = None
        self.context = Context(self.adapter, inputs=initial_inputs or {})
        if mode not in {"pipeline", "until"}:
            raise StudioError("Unknown execution mode")
        if mode == "until" and node_id not in nodes:
            raise StudioError("Run until requires a valid node")
        result, _ = self._graph(graph, node_id if mode == "until" else None)
        if mode == "until" and node_id not in self.context.outputs:
            raise StudioError("The selected node was not reached on the executed control path")
        return result
