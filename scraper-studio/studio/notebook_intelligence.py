"""Static notebook editor context. Never evaluate expressions or inspect live properties."""
from __future__ import annotations

import itertools
from collections import defaultdict
import keyword
import re
import symtable
import sys
from types import ModuleType

MAX_CONTEXT_SOURCE = 80_000
MAX_CONTEXT_CELLS = 32
MAX_KEYS = 1000
SAFE_TYPES = {str: "str", int: "int", float: "float", bool: "bool", list: "list",
              dict: "dict", set: "set", tuple: "tuple", bytes: "bytes", frozenset: "frozenset",
              complex: "complex", type(None): "None"}
ALIASES = {"ctx", "browser", "variables", "node_inputs", "node_outputs", "node_raw",
           "display", "driver", "scraper", "_"}


def safe_name(name):
    return type(name) is str and len(name) <= 200 and name.isidentifier() and not keyword.iskeyword(name)


def scalar_kind(value):
    # Identity comparisons avoid custom metaclass hashing/equality and getters.
    cls = type(value)
    basic = next((name for t, name in SAFE_TYPES.items() if cls is t), None)
    if basic:
        return basic
    # Use already loaded, exact module dictionaries. Do not import modules or
    # ask arbitrary runtime objects for attributes just to suggest completion.
    for module_name, class_name in (
        ("selenium.webdriver.remote.webelement", "WebElement"),
        ("selenium.webdriver.remote.webdriver", "WebDriver"),
        ("pandas.core.frame", "DataFrame"), ("pandas.core.series", "Series"),
    ):
        module = sys.modules.get(module_name)
        if type(module) is ModuleType and vars(module).get(class_name) is cls:
            return class_name
    return None


def kind(value):
    basic = scalar_kind(value)
    if basic in ("list", "tuple") and value:
        sample = value[:5]
        item = scalar_kind(sample[0])
        if item and all(scalar_kind(v) == item for v in sample):
            return basic + "[" + item + "]"
    return basic


def dict_keys(mapping):
    if type(mapping) is not dict:
        return {}
    return {key: kind(value) for key, value in itertools.islice(dict.items(mapping), MAX_KEYS)
            if type(key) is str and len(key) <= 500}


def metadata(ctx, notebook):
    """Call on the worker at safe boundaries; return strings only, not live objects."""
    maps = {name: dict_keys(getattr(ctx, name, {})) for name in
            ("variables", "outputs", "node_inputs", "node_raw", "inputs", "names")}
    history = getattr(ctx, "history", {})
    maps["history"] = {key: None for key in itertools.islice(history, MAX_KEYS)
                       if type(key) is str and len(key) <= 500} if type(history) in (dict, defaultdict) else {}
    names, sources = {}, []
    if notebook.context is ctx and type(notebook.namespace) is dict:
        names = {name: kind(value) for name, value in itertools.islice(notebook.namespace.items(), MAX_KEYS)
                 if safe_name(name) and not name.startswith("__")}
        sources = list(notebook.analysis_sources)
    return {"maps": maps, "names": names, "sources": sources}


def bounded_sources(sources):
    """Take recent complete cells, preserving order and a strict size budget."""
    if not isinstance(sources, (list, tuple)):
        return []
    selected, remaining = [], MAX_CONTEXT_SOURCE
    for source in reversed(sources[-MAX_CONTEXT_CELLS:]):
        if not isinstance(source, str) or not source.strip() or len(source) > remaining:
            continue
        selected.append(source)
        remaining -= len(source)
    return list(reversed(selected))


def static_cells(previous, executed):
    # Document order first; execution history last (actual kernel bindings win).
    previous = bounded_sources(previous)
    sources = bounded_sources(previous + bounded_sources(executed))
    valid, names = [], set()
    for source in sources:
        try:
            table = symtable.symtable(source, "<notebook previous cell>", "exec")
        except (SyntaxError, ValueError, RecursionError):
            continue
        if source in previous:
            names.update(symbol.get_name() for symbol in table.get_symbols()
                         if symbol.is_assigned() or symbol.is_imported() or symbol.is_namespace())
        valid.append(source)
    return valid, names


def literal_for_type(name):
    if name == "None":
        return "None"
    if name in SAFE_TYPES.values():
        return name + "()"
    external = {"WebElement": "_StudioElement", "WebDriver": "_StudioDriver",
                "DataFrame": "_StudioDataFrame", "Series": "_StudioSeries"}
    if name in external:
        return external[name] + "()"
    if isinstance(name, str) and name.endswith("]") and "[" in name:
        container, item = name[:-1].split("[", 1)
        if container == "list":
            return "[" + literal_for_type(item) + "]"
        if container == "tuple":
            return "(" + literal_for_type(item) + ",)"
    return "_studio_unknown"


def typed_dict(values):
    # A bounded subset permits Jedi to infer ctx.variables["name"].append etc.
    return "{" + ", ".join(repr(k) + ": " + literal_for_type(v)
                           for k, v in itertools.islice(values.items(), 80) if len(k) <= 120) + "}"


def preamble(info, sources):
    maps = info.get("maps", {})
    lines = [
        "from typing import Any as _StudioAny",
        "from selenium.webdriver.remote.webdriver import WebDriver as _StudioDriver",
        "from selenium.webdriver.remote.webelement import WebElement as _StudioElement",
        "from scraper_engine.core.engine import Scraper as _StudioScraper",
        "from pandas import DataFrame as _StudioDataFrame, Series as _StudioSeries",
        "_studio_unknown: _StudioAny",
        "class _StudioLoop:",
        "    id: str",
        "    index: int",
        "    item: _StudioAny",
        "    name: str",
        "class _StudioContext:",
        "    adapter: _StudioAny",
        "    driver: _StudioDriver",
        "    scraper: _StudioScraper",
        "    loop: _StudioLoop",
        "    loops: list[_StudioLoop]",
        "    debug_loops: list[_StudioLoop]",
        "    node_loops: dict",
        "    page_available: bool",
        "    def xpath(self, expression: str) -> list[_StudioElement]: ...",
        "    def exists(self, xpath: str, enabled: bool = False) -> bool: ...",
        "    def by_name(self, name: str) -> _StudioAny: ...",
    ]
    for name in ("variables", "outputs", "node_inputs", "node_raw", "inputs", "names", "history"):
        lines.append("    " + name + " = " + typed_dict(maps.get(name, {})))
    lines.extend(["ctx = _StudioContext()", "variables = ctx.variables", "node_outputs = ctx.outputs",
                  "node_inputs = ctx.node_inputs", "node_raw = ctx.node_raw",
                  "browser = ctx.adapter", "driver = ctx.driver", "scraper = ctx.scraper",
                  "def display(*values): ..."])
    for name, typ in info.get("names", {}).items():
        if safe_name(name) and name not in ALIASES:
            lines.append(name + " = " + literal_for_type(typ))
    # No execution: Jedi parses this synthetic document. Keep complete cells
    # separated by blank lines so declarations retain their scopes.
    return "\n".join(lines) + "\n\n" + "\n\n".join(sources) + "\n\n"


KEY_TARGETS = {"ctx.variables": "variables", "variables": "variables",
               "ctx.outputs": "outputs", "node_outputs": "outputs",
               "ctx.node_inputs": "node_inputs", "node_inputs": "node_inputs",
               "ctx.node_raw": "node_raw", "node_raw": "node_raw",
               "ctx.inputs": "inputs", "ctx.history": "history", "ctx.names": "names",
               "ctx.by_name": "names"}
KEY_PATTERN = re.compile(
    r"(?<![\w.])(" + "|".join(re.escape(x) for x in KEY_TARGETS) +
    r")\s*([\[(])\s*(['\"])((?:\\.|(?!\3)[^\\\r\n])*)$"
)
CTX_MEMBERS = {
    "variables": "dict · global variables", "outputs": "dict · node outputs",
    "node_inputs": "dict · resolved node inputs", "node_raw": "dict · raw node results",
    "inputs": "dict · project inputs", "history": "dict · execution history",
    "names": "dict · node name to ID", "node_loops": "dict · node loop state",
    "loop": "Loop · current iteration", "loops": "list · active loops",
    "debug_loops": "list · checkpoint loops", "driver": "Selenium WebDriver",
    "scraper": "Scraper Engine", "adapter": "Browser adapter",
    "page_available": "bool", "xpath": "xpath(expression: str) -> list[WebElement]",
    "exists": "exists(xpath: str, enabled: bool = False) -> bool",
    "by_name": "by_name(name: str) -> node output",
}


def escaped_key(key, quote):
    return (key.replace("\\", "\\\\").replace("\n", "\\n").replace("\r", "\\r")
            .replace("\t", "\\t").replace(quote, "\\" + quote))


def key_completion(code, line, col, info):
    before = code.split("\n")[line - 1][:col]
    match = KEY_PATTERN.search(before)
    if not match:
        return None
    target, opener, quote, prefix = match.groups()
    if (target == "ctx.by_name") != (opener == "("):
        return None
    values = info.get("maps", {}).get(KEY_TARGETS[target], {})
    items = []
    for key in sorted(values):
        escaped = escaped_key(key, quote)
        if escaped.startswith(prefix):
            items.append({"label": key, "apply": escaped, "type": "property",
                          "detail": "node name" if target == "ctx.by_name" else values[key] or "runtime key", "prefixLength": len(prefix)})
            if len(items) >= 100:
                break
    return {"items": items, "filter": False}


def context_members(code, line, col):
    before = code.split("\n")[line - 1][:col]
    match = re.search(r"(?<![\w.])ctx\.([\w]*)$", before)
    if not match:
        return []
    prefix = match.group(1)
    return [{"label": name, "type": "function" if name in ("xpath", "exists", "by_name") else "property",
             "detail": desc, "prefixLength": len(prefix)}
            for name, desc in CTX_MEMBERS.items() if name.startswith(prefix)]
