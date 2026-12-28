"""Project-owned import roots for trusted node code and static analysis."""
from __future__ import annotations

import importlib
import os
import re
import sys
import tempfile
from contextlib import contextmanager
from pathlib import Path, PurePosixPath

from .runtime import StudioError
from .python_packages import MAX_PACKAGES, absolute_path

try:
    from dotenv import dotenv_values
except ImportError:
    dotenv_values = None

MAX_FILES = 400
MAX_BYTES = 1_500_000
MAX_ROOTS = 12


def validate_modules(value):
    if value is None:
        value = {}
    if not isinstance(value, dict):
        raise StudioError("Invalid Python modules configuration")
    files, roots = value.get("files", []), value.get("roots", [])
    packages, env = value.get("packages", []), value.get("env", [])
    if not isinstance(packages, list) or len(packages) > MAX_PACKAGES or not isinstance(env, list) or len(env) > MAX_FILES + MAX_ROOTS + MAX_PACKAGES:
        raise StudioError("Too many packages or environment associations")
    if not isinstance(files, list) or not isinstance(roots, list) or len(files) > MAX_FILES or len(roots) > MAX_ROOTS:
        raise StudioError("Too many Python files or linked folders")
    paths, normalized, size = set(), [], 0
    for f in files:
        if not isinstance(f, dict) or not isinstance(f.get("path"), str) or not isinstance(f.get("source"), str):
            raise StudioError("Invalid Python module file")
        path, source = f["path"], f["source"]
        pieces = path.split("/")
        if not path.endswith(".py") or len(path) > 400 or any(not re.fullmatch(r"[A-Za-z_][A-Za-z0-9_]*", x) for x in pieces[:-1]) or not re.fullmatch(r"[A-Za-z_][A-Za-z0-9_]*\.py", pieces[-1]):
            raise StudioError(f"Invalid Python module path: {path}")
        if path.casefold() in paths:
            raise StudioError(f"Duplicate Python module: {path}")
        paths.add(path.casefold())
        size += len(source.encode("utf-8"))
        if size > MAX_BYTES:
            raise StudioError("Embedded Python modules exceed 1.5 MB; link a local folder instead")
        normalized.append({"path": path, "source": source})
    clean_roots = []
    for value in roots:
        if not isinstance(value, str) or not value.strip() or len(value) > 4096 or not Path(value).expanduser().is_absolute():
            raise StudioError("Linked folders must use an absolute local path")
        root = str(Path(value).expanduser().resolve())
        if root not in clean_roots:
            clean_roots.append(root)
    clean_packages = list(dict.fromkeys(absolute_path(p, "Package directory") for p in packages))
    clean_env, seen = [], set()
    for entry in env:
        if not isinstance(entry, dict) or entry.get("kind") not in ("file", "root", "package"):
            raise StudioError("Invalid .env association")
        kind, target = entry["kind"], entry.get("target")
        if not isinstance(target, str):
            raise StudioError("Invalid .env association target")
        if kind == "file":
            if target not in {f["path"] for f in normalized}:
                raise StudioError("Unknown embedded file for .env association")
        else:
            target = absolute_path(target, "Module directory")
            if target not in (clean_roots if kind == "root" else clean_packages):
                raise StudioError("Unknown module directory for .env association")
        if (kind, target) in seen:
            raise StudioError("Duplicate .env association")
        seen.add((kind, target))
        clean_env.append({"kind": kind, "target": target, "path": absolute_path(entry.get("path"), ".env file")})
    return {"files": normalized, "roots": clean_roots, "packages": clean_packages, "env": clean_env}


def validate_env_paths(spec):
    for entry in spec["env"]:
        path = Path(entry["path"])
        if not path.is_file() or path.stat().st_size > 1_000_000:
            raise StudioError(f".env file not found or exceeds 1 MB: {path}")


@contextmanager
def runtime_environment(config):
    """Load project-associated dotenv files only during a trusted execution.

    All nodes share a single interpreter; conflicting values must be resolved
    explicitly. Nothing is written back to the file or returned to the frontend.
    """
    spec = validate_modules(config)
    validate_env_paths(spec)
    paths = list(dict.fromkeys(e["path"] for e in spec["env"]))
    if not paths:
        yield
        return
    if dotenv_values is None:
        raise StudioError("Install python-dotenv (requirements.txt)")
    values = {}
    for path in paths:
        try:
            parsed = dotenv_values(path, encoding="utf-8-sig", interpolate=True)
        except (OSError, UnicodeError):
            raise StudioError(f"Cannot read .env file: {path}") from None
        for key, value in parsed.items():
            if value is None:
                continue
            if not key or "=" in key or "\x00" in key or "\x00" in value:
                raise StudioError(f"Invalid environment entry in: {path}")
            if os.name == "nt":
                key = key.upper()
            if key in values and values[key] != value:
                raise StudioError(f"Conflicting .env value for variable {key}; resolve the conflict before running")
            values[key] = value
    previous = {key: os.environ.get(key) for key in values}
    try:
        os.environ.update(values)
        yield
    finally:
        for key, value in previous.items():
            if value is None:
                os.environ.pop(key, None)
            else:
                os.environ[key] = value


@contextmanager
def module_roots(config):
    """Materialize embedded source in an isolated temp folder; never write into linked folders."""
    spec = validate_modules(config)
    for value in spec["roots"]:
        if not Path(value).is_dir():
            raise StudioError(f"Linked Python folder not found: {value}")
    if not spec["files"]:
        yield [Path(p) for p in spec["roots"]]
        return
    with tempfile.TemporaryDirectory(prefix="studio-python-") as directory:
        root = Path(directory)
        for f in spec["files"]:
            path = root.joinpath(*PurePosixPath(f["path"]).parts)
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(f["source"], encoding="utf-8", newline="")
        yield [root, *map(Path, spec["roots"])]


def belongs_to(module, roots):
    filename = getattr(module, "__file__", None)
    if filename:
        try:
            if any(Path(filename).resolve().is_relative_to(root) for root in roots):
                return True
        except (OSError, ValueError, TypeError):
            pass
    for filename in (getattr(module, "__path__", ()) or ()):
        try:
            if any(Path(filename).resolve().is_relative_to(root) for root in roots):
                return True
        except (OSError, ValueError, TypeError):
            pass
    return False


def root_names(root):
    for path in root.iterdir():
        if path.is_file() and path.suffix == ".py" and path.stem.isidentifier():
            yield path.stem
        elif path.is_dir() and path.name.isidentifier() and not path.name.startswith("__"):
            yield path.name


@contextmanager
def runtime_imports(config):
    """Keep normal imports alive for the entire run (including pauses/loops).
    Do not let a project's imported modules shadow Studio or leak into another run.
    Ordinary site-packages and all cached runtime values stay untouched.
    """
    spec = validate_modules(config)
    package_roots = [Path(p) for p in spec["packages"]]
    with module_roots(spec) as roots:
        if not roots and not package_roots:
            yield
            return
        names = set()
        for root in roots:
            for name in root_names(root):
                if name in names:
                    raise StudioError(f"Duplicate Python import root: {name}")
                if name in sys.stdlib_module_names or name in sys.modules:
                    raise StudioError(f"Python module name conflicts with runtime: {name}")
                names.add(name)
        old_path = sys.path[:]
        old_bytecode = sys.dont_write_bytecode
        before = set(sys.modules)
        sys.path[:0] = [str(p) for p in roots]
        sys.dont_write_bytecode = True
        importlib.invalidate_caches()
        try:
            yield
        finally:
            # Remove only project-owned modules loaded during this command.
            for name, module in list(sys.modules.items()):
                if name not in before and (name.split(".")[0] in names or belongs_to(module, [*roots, *package_roots])):
                    sys.modules.pop(name, None)
            sys.path[:] = old_path
            sys.dont_write_bytecode = old_bytecode
            importlib.invalidate_caches()
