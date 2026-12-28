"""Explicit editable installation into the Python environment running Studio."""
from __future__ import annotations

import importlib.metadata
import json
import re
import subprocess
import sys
from pathlib import Path
from urllib.parse import urlparse
from urllib.request import url2pathname

from .runtime import StudioError

MAX_PACKAGES = 30


def absolute_path(value, description):
    if not isinstance(value, str) or not value.strip() or len(value) > 4096 or not Path(value).expanduser().is_absolute():
        raise StudioError(f"{description} must use an absolute local path")
    return str(Path(value).expanduser().resolve())


def package_path(value):
    path = Path(absolute_path(value, "Package directory"))
    if not path.is_dir() or not ((path / "pyproject.toml").is_file() or (path / "setup.py").is_file()):
        raise StudioError(f"Package directory needs pyproject.toml or setup.py: {path}")
    return path


def installed_packages(paths):
    """Match the exact editable source directory, not just a distribution name."""
    wanted = {absolute_path(p, "Package directory") for p in paths}
    found = {}
    if not wanted:
        return found
    for dist in importlib.metadata.distributions():
        try:
            direct = json.loads(dist.read_text("direct_url.json") or "{}")
            url = urlparse(direct.get("url", ""))
            if url.scheme != "file" or not direct.get("dir_info", {}).get("editable"):
                continue
            if url.netloc not in ("", "localhost"):
                raw = "//" + url.netloc + url2pathname(url.path)
            else:
                raw = url2pathname(url.path)
            source = str(Path(raw).resolve())
            if source in wanted:
                found[source] = {"installed": True, "name": dist.metadata["Name"], "version": dist.version}
        except (ValueError, TypeError, OSError, AttributeError):
            continue
    # Older setuptools editable installs use .egg-link instead of PEP 610 metadata.
    if wanted - found.keys():
        for entry in sys.path:
            if not entry or not Path(entry).is_dir():
                continue
            try:
                links = list(Path(entry).glob("*.egg-link"))
            except OSError:
                continue
            for link in links:
                try:
                    lines = link.read_text(encoding="utf-8").splitlines()
                    if not lines:
                        continue
                    source = (link.parent / lines[0]).resolve()
                    candidates = {str(source)}
                    if len(lines) > 1 and lines[1]:
                        candidates.add(str((source / lines[1]).resolve()))
                    for match in wanted.intersection(candidates):
                        if match not in found:
                            try:
                                version = importlib.metadata.version(link.stem)
                            except importlib.metadata.PackageNotFoundError:
                                version = None
                            found[match] = {"installed": True, "name": link.stem, "version": version}
                except (OSError, UnicodeError, ValueError):
                    continue
    return {p: found.get(p, {"installed": False}) for p in wanted}


def ensure_packages_installed(paths):
    missing = [p for p, status in installed_packages(paths).items() if not status["installed"]]
    if missing:
        raise StudioError("Install the referenced package(s) explicitly in Modules before running: " + ", ".join(missing))


def safe_pip_output(text):
    # Avoid displaying URL credentials that could be printed by package indexes.
    text = re.sub(r"(https?://)[^\s/@]+@","\\1***@", text or "")
    return text[-12000:]


def install_editable(path):
    path = package_path(path)
    try:
        proc = subprocess.run([sys.executable, "-I", "-m", "pip", "--disable-pip-version-check",
                               "install", "--no-input", "-e", str(path)],
                              text=True, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                              timeout=600, cwd=str(path))
    except subprocess.TimeoutExpired as exc:
        raise StudioError("Package installation timed out (10 minutes). Check the environment before restarting.") from exc
    except OSError as exc:
        raise StudioError("Unable to start pip in the Studio environment") from exc
    output = safe_pip_output(proc.stdout)
    if proc.returncode:
        raise StudioError("pip installation failed:\n" + output)
    return {"path": str(path), "output": output, "status": installed_packages([str(path)])[str(path)],
            "restartRequired": True}
