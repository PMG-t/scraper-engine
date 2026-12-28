"""Bounded, typed snapshots of the runtime context. No Python evaluation or repr of user objects."""
from __future__ import annotations

import itertools
import json
import math
from dataclasses import dataclass

from .runtime import StudioError

MAX_DEPTH = 6
MAX_CHILDREN = 60
MAX_ROOTS = 120
MAX_HISTORY = 15
MAX_TEXT = 2500
MAX_SAFE_INT = (1 << 53) - 1
MAX_EDIT_BYTES = 100_000


@dataclass
class Budget:
    remaining: int = 1800

    def take(self):
        if self.remaining <= 0:
            return False
        self.remaining -= 1
        return True


def literal(value):
    """Only genuine built-in scalar keys get a Python reference."""
    if type(value) in (str, int, float, bool, type(None)):
        if type(value) is str and len(value) > MAX_TEXT:
            return None
        if type(value) is float and not math.isfinite(value):
            return None
        try:
            return repr(value)
        except ValueError:
            return None
    return None


def key_label(value):
    if type(value) is str:
        return value[:MAX_TEXT]
    return (literal(value) or f"<{type(value).__name__} key>")[:MAX_TEXT]


def describe(value, budget, depth=0, ancestors=frozenset()):
    kind = type(value)
    out = {"type": kind.__name__, "editable": False, "jsonSafe": False}
    if not budget.take():
        return {**out, "text": "<preview limit>", "truncated": True}
    if kind is type(None):
        return {**out, "value": None, "text": "None", "editable": True, "jsonSafe": True}
    if kind is bool:
        return {**out, "value": value, "text": str(value), "editable": True, "jsonSafe": True}
    if kind is str:
        truncated = len(value) > MAX_TEXT
        return {**out, "value": value[:MAX_TEXT], "size": len(value), "truncated": truncated,
                "editable": not truncated, "jsonSafe": not truncated}
    if kind is int:
        try:
            display = str(value)
        except ValueError:
            display = "<very large integer>"
        safe = abs(value) <= MAX_SAFE_INT
        return {**out, "text": display[:MAX_TEXT], "value": value if safe else display[:MAX_TEXT], "editable": safe, "jsonSafe": safe}
    if kind is float:
        safe = math.isfinite(value)
        return {**out, "text": repr(value), "value": value if safe else repr(value), "editable": safe, "jsonSafe": safe}
    if kind not in (dict, list, tuple, set, frozenset):
        # Never call arbitrary __repr__, properties or Selenium methods while inspecting.
        if kind.__name__ == "WebElement":
            try:
                data = object.__getattribute__(value, "__dict__")
                element_id = data.get("_id", data.get("id"))
                if type(element_id) is str:
                    return {**out, "text": "WebElement", "value": {"$type": "WebElement", "id": element_id[:500]}}
            except (AttributeError, TypeError):
                pass
        return {**out, "text": f"<{kind.__name__} object>"}
    size = len(value)
    out["size"] = size
    if id(value) in ancestors:
        return {**out, "text": "<cycle>", "truncated": True}
    if depth >= MAX_DEPTH:
        return {**out, "text": "<depth limit>", "truncated": True}
    ancestors = ancestors | {id(value)}
    items = value.items() if kind is dict else enumerate(value)
    children = []
    for index, (key, item) in enumerate(itertools.islice(items, MAX_CHILDREN)):
        if budget.remaining <= 0:
            break
        ref = None if kind in (set, frozenset) else literal(key)
        children.append({"key": str(index), "label": key_label(key) if kind is dict else f"[{key}]",
                         "dictKey": key if kind is dict and type(key) is str and len(key) <= MAX_TEXT else None,
                         "suffix": f"[{ref}]" if ref is not None else None,
                         "value": describe(item, budget, depth + 1, ancestors)})
    complete = size == len(children) and all(not c["value"].get("truncated") for c in children)
    all_json = complete and all(c["value"]["jsonSafe"] for c in children)
    if kind is dict:
        all_json = all_json and all(c["dictKey"] is not None for c in children)
    # Nested tuples/sets cannot be round-tripped through plain JSON without losing type.
    json_safe = all_json and kind in (dict, list)
    editable = all_json and (kind in (dict, list, tuple) or
                            all(c["value"]["type"] in ("str", "int", "float", "bool", "NoneType") for c in children))
    return {**out, "children": children, "truncated": not complete, "editable": editable, "jsonSafe": json_safe}


def entries(mapping, prefix, names=None, mutable=False):
    budget = Budget()
    if not isinstance(mapping, dict):
        return []
    result = []
    for index, (key, value) in enumerate(itertools.islice(mapping.items(), MAX_ROOTS)):
        if budget.remaining <= 0:
            break
        ref = literal(key)
        label = names.get(key, key_label(key)) if names and type(key) is str else key_label(key)
        result.append({"key": str(index), "name": label, "id": key_label(key),
                       "nameKey": key if type(key) is str and len(key) <= MAX_TEXT else None,
                       "ref": f"{prefix}[{ref}]" if ref is not None else None,
                       "mutable": mutable and type(key) is str and len(key) <= MAX_TEXT,
                       "value": describe(value, budget)})
    return result


def loop_entries(ctx):
    budget = Budget()
    result = []
    loops = list(ctx.loops)
    if not loops and ctx.debug_loops:
        loops = list(ctx.debug_loops)
        source = "ctx.debug_loops"
    else:
        source = "ctx.loops"
    for index, loop in enumerate(loops[:MAX_ROOTS]):
        data = {"id": loop.id, "index": loop.index, "item": loop.item, "name": loop.name}
        node = describe(data, budget)
        # Actual Loop is a dataclass, not a dict. Its fields use attribute syntax.
        for child in node.get("children", []):
            child["suffix"] = "." + child["label"]
        result.append({"key": str(index), "name": loop.id, "id": loop.id,
                       "ref": f"{source}[{index}]", "mutable": False, "value": node,
                       "label": "checkpoint" if source == "ctx.debug_loops" else "active"})
    return result


def history_entries(ctx, names):
    budget = Budget()
    result = []
    for index, (node_id, history) in enumerate(itertools.islice(ctx.history.items(), MAX_ROOTS)):
        if budget.remaining <= 0:
            break
        count = len(history)
        start = max(0, count - MAX_HISTORY)
        children = []
        for i in range(start, count):
            if budget.remaining <= 0:
                break
            value = describe(history[i], budget)
            children.append({"key": str(i), "label": f"#{i + 1}", "suffix": f"[{i}]", "value": value})
        result.append({"key": str(index), "name": names.get(node_id, node_id), "id": node_id,
                       "ref": f"ctx.history[{node_id!r}]", "mutable": False,
                       "value": {"type": "list", "size": count, "children": children,
                                 "truncated": count != len(children), "editable": False, "jsonSafe": False}})
    return result


def context_snapshot(ctx):
    names = {node_id: name for name, node_id in ctx.names.items()}
    return {"variables": entries(ctx.variables, "ctx.variables", mutable=True),
            "outputs": entries(ctx.outputs, "ctx.outputs", names),
            "inputs": entries(ctx.inputs, "ctx.inputs"),
            "nodeInputs": entries(ctx.node_inputs, "ctx.node_inputs", names),
            "loop": loop_entries(ctx),
            "history": history_entries(ctx, names),
            "counts": {"variables": len(ctx.variables), "outputs": len(ctx.outputs), "inputs": len(ctx.inputs),
                       "nodeInputs": len(ctx.node_inputs), "loop": len(ctx.loops or ctx.debug_loops), "history": len(ctx.history)}}


def checked_json(value, depth=0, counter=None):
    if counter is None:
        counter = [0]
    counter[0] += 1
    if depth > 12 or counter[0] > 5000:
        raise StudioError("Variable value is too complex")
    if type(value) is int and abs(value) > MAX_SAFE_INT:
        raise StudioError("Integer exceeds browser precision")
    if type(value) is float and not math.isfinite(value):
        raise StudioError("Non-finite numbers are not supported")
    if type(value) is list:
        for item in value:
            checked_json(item, depth + 1, counter)
    elif type(value) is dict:
        for key, item in value.items():
            if type(key) is not str:
                raise StudioError("Dictionary keys must be strings")
            checked_json(item, depth + 1, counter)
    elif type(value) not in (str, int, float, bool, type(None)):
        raise StudioError("Unsupported variable value")


def decode_value(kind, value):
    checked_json(value)
    if len(json.dumps(value, ensure_ascii=True)) > MAX_EDIT_BYTES:
        raise StudioError("Variable value exceeds 100 KB")
    expected = {"str": str, "int": int, "float": float, "bool": bool, "list": list, "dict": dict,
                "NoneType": type(None), "tuple": list, "set": list, "frozenset": list}
    if kind not in expected:
        raise StudioError("Unsupported Python type")
    if kind == "float" and type(value) in (float, int):
        return float(value)
    if type(value) is not expected[kind]:
        raise StudioError(f"Value does not match type {kind}")
    if kind in ("set", "frozenset"):
        try:
            return (set if kind == "set" else frozenset)(value)
        except TypeError as exc:
            raise StudioError("Set items must be hashable scalars") from exc
    return tuple(value) if kind == "tuple" else value


def mutate_variables(ctx, payload):
    name, op = payload.get("name"), payload.get("op")
    if type(name) is not str or not name.strip() or len(name) > 200:
        raise StudioError("Variable name must be a non-empty string (max 200 characters)")
    variables = ctx.variables
    if op == "delete":
        if name not in variables:
            raise StudioError("Variable does not exist")
        del variables[name]
    elif op in ("add", "edit"):
        if op == "add" and name in variables:
            raise StudioError("Variable already exists")
        if op == "edit":
            if name not in variables:
                raise StudioError("Variable does not exist")
            old = describe(variables[name], Budget())
            if not old["editable"] or old["type"] != payload.get("type"):
                raise StudioError("This value cannot be safely edited without losing its Python type or truncated data")
        kind = payload.get("type")
        if "text" in payload:
            text = payload["text"]
            if type(text) is not str or len(text) > MAX_EDIT_BYTES:
                raise StudioError("Variable value exceeds 100 KB")
            if kind == "str":
                value = text
            else:
                try:
                    value = json.loads(text)
                except (ValueError, RecursionError) as exc:
                    raise StudioError("Invalid JSON variable value") from exc
        else:
            value = payload.get("value")
        variables[name] = decode_value(kind, value)
    else:
        raise StudioError("Unknown context operation")
