"""Local static editor features. Never executes node or project source."""
from __future__ import annotations

import json
import os
import subprocess
import sys
import threading
from pathlib import Path

from .python_workspace import module_roots, validate_modules
from .runtime import StudioError
from .notebook_intelligence import ALIASES, static_cells, preamble, key_completion, context_members

# Jedi's parser cache is shared: serialize static requests, not Selenium commands.
EDITOR_LOCK = threading.RLock()
MAX_CODE = 150_000
BASE_SYS_PATH = list(sys.path)
BASE_ENV = dict(os.environ)
try:
    import jedi
except ImportError:
    jedi = None
JEDI_ENV = None


def position(code, line, column):
    lines = code.split("\n")
    line = max(1, min(int(line or 1), len(lines)))
    return line, max(0, min(int(column or 0), len(lines[line - 1])))


def diagnostic(code, line, column, end_line, end_column, message, severity, rule):
    line, column = position(code, line, column)
    end_line, end_column = position(code, end_line, end_column)
    if (end_line, end_column) <= (line, column):
        end_line, end_column = position(code, line, column + 1)
    return dict(line=line, column=column, endLine=end_line, endColumn=end_column,
                message=message, severity=severity, source=rule)


def lint(code, *, is_module=False, path="node.py", known_names=None):
    try:
        # Compiler catches syntax and scope errors that ast.parse alone can miss.
        compile(code, "<studio-editor>", "exec")
    except SyntaxError as exc:
        return {"diagnostics": [diagnostic(code, exc.lineno, (exc.offset or 1)-1,
                exc.end_lineno or exc.lineno, (exc.end_offset or exc.offset or 1)-1,
                exc.msg, "error", "Python")], "provider": "Python"}
    rules = "F821,F823,F841,F811" if known_names is not None else "F821,F823,F841,F401,F811"
    try:
        proc = subprocess.run([sys.executable, "-m", "ruff", "check", "--isolated",
                               "--no-cache", "--output-format=json", "--select=" + rules,
                               "--stdin-filename", path, "-"], input=code,
                              capture_output=True, text=True, timeout=5, env=BASE_ENV)
        if proc.returncode not in (0, 1):
            return {"diagnostics": [], "provider": "Python", "notice": "Ruff non disponibile; installa requirements.txt per i warning."}
        issues = json.loads(proc.stdout)
    except (OSError, subprocess.TimeoutExpired, ValueError):
        return {"diagnostics": [], "provider": "Python", "notice": "Diagnostica Ruff non disponibile."}
    items = []
    known_messages = {"Undefined name `" + name + "`" for name in (known_names or ())}
    for issue in issues:
        start, end = issue["location"], issue["end_location"]
        # ctx is injected by Runtime.code; modules, however, use ordinary Python scope.
        if not is_module and issue.get("code") == "F821" and issue.get("message") == "Undefined name `ctx`":
            continue
        if issue.get("code") == "F821" and issue.get("message") in known_messages:
            continue
        items.append(diagnostic(code, start["row"], start["column"]-1, end["row"], end["column"]-1,
                                issue["message"], "error" if issue.get("code") in ("F821", "F823") else "warning",
                                issue.get("code") or "Ruff"))
    return {"diagnostics": items[:200], "provider": "Ruff"}


def analyze(payload, *, notebook_info=None):
    with EDITOR_LOCK:
        return _analyze(payload, notebook_info=notebook_info)


def _analyze(payload, *, notebook_info=None):
    code = payload.get("code")
    if not isinstance(code, str) or len(code) > MAX_CODE:
        raise StudioError("Python editor source is too large")
    action = payload.get("action")
    spec = validate_modules(payload.get("modules"))
    module_path = payload.get("modulePath")
    if module_path is not None and not any(f["path"] == module_path for f in spec["files"]):
        raise StudioError("Unknown embedded Python module")
    notebook = payload.get("notebook") is True and module_path is None
    info = notebook_info or {}
    sources, known = static_cells(payload.get("previousCells", []), info.get("sources", [])) if notebook else ([], set())
    if notebook:
        known.update(info.get("names", {}))
        known.update(ALIASES)
    if action == "lint":
        return lint(code, is_module=module_path is not None, path=module_path or ("notebook.py" if notebook else "node.py"),
                    known_names=known if notebook else None)
    if action not in ("complete", "hover"):
        raise StudioError("Unknown editor operation")
    line, col = position(code, payload.get("line"), payload.get("column"))
    members = []
    if notebook and action == "complete":
        keys = key_completion(code, line, col, info)
        if keys is not None:
            return keys
        members = context_members(code, line, col)
        if members:
            return {"items": members}
    if jedi is None:
        return {"items": members, "notice": "Installa Jedi (requirements.txt)."}
    # Prefix is analysis-only. Cursor coordinates and diagnostics remain cell-local.
    prefix = preamble(info, sources) if notebook else ""
    script_code = prefix + code
    script_line = line + prefix.count("\n")
    global JEDI_ENV
    with EDITOR_LOCK, module_roots(spec) as roots:
        if JEDI_ENV is None:
            JEDI_ENV = jedi.create_environment(sys.executable, safe=False, env_vars=BASE_ENV)
        # Explicit search paths; no sys.path mutation or unsafe extension loading.
        package_hints = []
        for value in spec["packages"]:
            root = Path(value)
            package_hints.extend(str(p) for p in (root / "src", root) if p.is_dir())
        engine_source = Path(__file__).resolve().parents[2] / "src"
        if engine_source.is_dir():
            package_hints.append(str(engine_source))
        project = jedi.Project(str(roots[0] if roots else Path.cwd()),
                               sys_path=[str(p) for p in roots] + package_hints + BASE_SYS_PATH,
                               load_unsafe_extensions=False, smart_sys_path=False)
        path = (roots[0] / module_path) if module_path is not None else (roots[0] if roots else Path.cwd()) / "_studio_node.py"
        script = jedi.Script(code=script_code, path=str(path), project=project, environment=JEDI_ENV)
        if action == "complete":
            items = [
                {"label": c.name, "type": c.type, "detail": c.description[:180],
                 "prefixLength": len(c.name) - len(c.complete)}
                for c in script.complete(script_line, col)[:100]
            ]
            return {"items": items}
        results = script.infer(script_line, col)
        if not results:
            return {"items": []}
        return {"items": [{"label": item.full_name or item.name, "detail": item.description,
                           "documentation": item.docstring(raw=True)[:2200]} for item in results[:3]]}
