"""Interactive Python cells using the same interpreter and Context as nodes."""
from __future__ import annotations

import ast
import builtins
import contextlib
import io
import reprlib
import traceback

from .runtime import StudioError
from .notebook_intelligence import bounded_sources

MAX_SOURCE = 250_000
MAX_TEXT = 48_000
MAX_DISPLAYS = 30


class LimitedStream(io.TextIOBase):
    def __init__(self):
        self.parts = []
        self.remaining = MAX_TEXT
        self.truncated = False

    def write(self, text):
        count = len(text)
        if count > self.remaining:
            self.truncated = True
        if self.remaining:
            self.parts.append(text[:self.remaining])
            self.remaining -= min(count, self.remaining)
        return count

    def getvalue(self):
        return "".join(self.parts) + ("\n… output truncated" if self.truncated else "")


def short_repr(value):
    formatter = reprlib.Repr()
    formatter.maxstring = 2000
    formatter.maxother = 2000
    formatter.maxlist = 30
    formatter.maxtuple = 30
    formatter.maxdict = 30
    try:
        return formatter.repr(value)
    except BaseException:
        return f"<{type(value).__name__}>"


def display_value(value):
    """Only plain text and bounded tabular data cross the API."""
    result = {"kind": "result", "type": type(value).__name__, "text": short_repr(value)}
    try:
        if type(value).__name__ == "DataFrame":
            limited = value.iloc[:50, :20]
            result["table"] = {"columns": [str(c)[:300] for c in limited.columns],
                               "rows": [[short_repr(v) for v in row] for row in limited.itertuples(index=False, name=None)],
                               "total": len(value)}
        elif type(value) in (list, tuple) and value and all(type(v) is dict for v in value[:50]):
            rows = value[:50]
            columns = list(dict.fromkeys(k for row in rows for k in row if type(k) is str))[:20]
            if columns:
                result["table"] = {"columns": [c[:300] for c in columns],
                                   "rows": [[short_repr(row.get(c)) for c in columns] for row in rows],
                                   "total": len(value)}
    except Exception:
        pass
    return result


class Notebook:
    def __init__(self):
        self.context = None
        self.namespace = {}
        self.count = 0
        self.analysis_sources = []

    def reset(self):
        self.context = None
        self.namespace = {}
        self.count = 0
        self.analysis_sources = []

    def execute(self, runtime, source):
        if not isinstance(source, str) or len(source) > MAX_SOURCE:
            raise StudioError("Notebook cell must be text of at most 250,000 characters")
        # Route through Runtime.code: linked-module/environment setup for node
        # Python is reused, including installations in the Studio environment.
        return runtime.code({"id": "__notebook__", "name": "Notebook",
                             "python": "def run(inputs, ctx):\n    return inputs['execute'](ctx)"},
                            "python", "run", inputs={"execute": lambda ctx: self._execute(ctx, source)})

    def _execute(self, ctx, source):
        if self.context is not ctx:
            self.reset()
            self.context = ctx
        self.count += 1
        ns = self.namespace
        outputs = []
        stdout, stderr = LimitedStream(), LimitedStream()
        def display(*values):
            for value in values:
                if len(outputs) >= MAX_DISPLAYS:
                    break
                outputs.append(display_value(value))
        # Bind the actual live objects every cell; no JSON round-trip.
        ns.update({"__name__": "__studio_notebook__", "__builtins__": builtins.__dict__,
                   "ctx": ctx, "browser": ctx.adapter, "variables": ctx.variables,
                   "node_inputs": ctx.node_inputs, "node_outputs": ctx.outputs,
                   "node_raw": ctx.node_raw, "display": display})
        ns.pop("driver", None)
        ns.pop("scraper", None)
        error = None
        try:
            with contextlib.redirect_stdout(stdout), contextlib.redirect_stderr(stderr):
                if getattr(ctx.adapter, "connected", False):
                    ns.update(driver=ctx.driver, scraper=ctx.scraper)
                tree = ast.parse(source, filename=f"<notebook cell {self.count}>", mode="exec")
                last = tree.body.pop() if tree.body and isinstance(tree.body[-1], ast.Expr) else None
                filename = f"<notebook cell {self.count}>"
                if tree.body:
                    exec(compile(tree, filename, "exec"), ns, ns)
                if last is not None:
                    value = eval(compile(ast.Expression(last.value), filename, "eval"), ns, ns)
                    if value is not None:
                        ns["_"] = value
                        display(value)
        except BaseException as exc:
            error = {"kind": "error", "type": type(exc).__name__,
                     "text": traceback.format_exc()[-MAX_TEXT:]}
        if error is None:
            self.analysis_sources = bounded_sources(self.analysis_sources + [source])
        streams = [{"kind": "stdout", "text": stdout.getvalue()},
                   {"kind": "stderr", "text": stderr.getvalue()}]
        return {"executionCount": self.count, "ok": error is None,
                "outputs": [x for x in streams if x["text"]] + outputs + ([error] if error else [])}
