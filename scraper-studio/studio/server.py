"""Local FastAPI server. No network service other than loopback is intended."""
from __future__ import annotations

import asyncio
import copy
import os
import secrets
import threading
import time
from concurrent.futures import Future, ThreadPoolExecutor
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import HTMLResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from .browser import Browser
from .context_inspector import context_snapshot, mutate_variables
from .notebook import Notebook, MAX_SOURCE
from .runtime import Cancelled, Runtime, StudioError, preview, validate_graph
from .python_workspace import validate_modules, runtime_imports, runtime_environment, validate_env_paths
from .python_intelligence import analyze, EDITOR_LOCK
from .notebook_intelligence import metadata as notebook_metadata
from .python_packages import package_path, installed_packages, ensure_packages_installed, install_editable, MAX_PACKAGES

STATIC = Path(__file__).with_name("static")
BACKGROUND_JOBS = {"browser:snapshot", "picker:state"}


class RuntimeBusy(StudioError):
    """The worker was already reserved; the rejected command never started."""


class Manager:
    def __init__(self, browser):
        self.browser = browser
        self.lock = threading.RLock()
        self.pool = ThreadPoolExecutor(max_workers=1, thread_name_prefix="selenium")
        self.cancel = threading.Event()
        self.resume_event = threading.Event()
        self.runtime = Runtime(browser, self.event, self.cancel, pause=self.pause)
        self.notebook = Notebook()
        self.notebook_task = None
        self.context_revision = 0
        self.context_data = context_snapshot(self.runtime.context)
        self.notebook_data = notebook_metadata(self.runtime.context, self.notebook)
        self.state = {"busy": False, "job": None, "paused": False, "pausedNode": None, "revision": 0, "browser": browser.screenshot(),
                      "picker": {"active": False, "selected": [], "candidates": [], "validation": None},
                      "logs": [], "results": {}, "raw": {}, "inputs": {}, "history": {}, "statuses": {},
                      "error": None, "traceback": None, "result": None, "packageRestartRequired": False}

    def update(self, **kwargs):
        with self.lock:
            self.state.update(kwargs)
            self.state["revision"] += 1

    def snapshot(self):
        with self.lock:
            return copy.deepcopy(self.state)

    def capture_context(self):
        """Called only by the runtime worker at safe boundaries or under the manager lock."""
        with self.lock:
            try:
                data = context_snapshot(self.runtime.context)
            except Exception:
                # A hostile/dynamic Python object must never interrupt the scraper.
                data = {"variables": [], "outputs": [], "inputs": [], "nodeInputs": [], "loop": [], "history": [],
                        "notice": "Context snapshot unavailable"}
            self.context_data = data
            try:
                self.notebook_data = notebook_metadata(self.runtime.context, self.notebook)
            except Exception:
                self.notebook_data = {}
            self.context_revision += 1
            self.update(contextRevision=self.context_revision)

    def context_editable(self):
        if self.state.get("notebookBusy"):
            return False
        if not self.state["busy"] or self.state["job"] in BACKGROUND_JOBS:
            return True
        return (self.state["job"] == "run" and self.state["paused"]
                and not self.resume_event.is_set() and not self.cancel.is_set())

    def inspect_context(self):
        with self.lock:
            return {"revision": self.context_revision, "sections": copy.deepcopy(self.context_data),
                    "editable": self.context_editable(), "paused": self.state["paused"],
                    "busy": self.state["busy"], "job": self.state["job"],
                    "pausedNode": self.state["pausedNode"]}

    def change_context(self, payload):
        with self.lock:
            if not self.context_editable():
                raise RuntimeBusy("Context is read-only while the runtime is executing")
            if payload.get("revision") != self.context_revision:
                raise RuntimeBusy("Context changed; refresh the inspector and try again")
            mutate_variables(self.runtime.context, payload)
            self.capture_context()
            return self.inspect_context()

    def log(self, message, level="info"):
        with self.lock:
            self.state["logs"].append({"time": time.strftime("%H:%M:%S"), "level": level, "text": message})
            self.state["logs"] = self.state["logs"][-1000:]
            self.state["revision"] += 1

    def event(self, event):
        node = event["node"]
        kind = event["kind"]
        with self.lock:
            self.state["statuses"][node] = {"started": "running", "finished": "done", "error": "error"}[kind]
            if kind == "finished":
                self.state["results"][node] = event["result"]
                self.state["raw"][node] = event["raw"]
                self.state["inputs"][node] = event["input"]
                history = self.state["history"].setdefault(node, [])
                history.append(event)
                del history[:-500]
            if kind == "error":
                self.state["traceback"] = event.get("traceback")
            self.state["revision"] += 1
        self.log(f"{event.get('name', node)} · {event.get('branch', kind)}" + (f" — {event['error']}" if "error" in event else ""),
                 "error" if kind == "error" else "success" if kind == "finished" else "info")
        self.capture_context()
        if kind in {"finished", "error"}:
            self.update(browser=self.browser.screenshot())

    def pause(self, node):
        self.resume_event.clear()
        with self.lock:
            self.state["statuses"][node["id"]] = "paused"
            self.capture_context()
            self.update(paused=True, pausedNode=node["id"], browser=self.browser.screenshot())
        self.log(f"{node.get('name', node['id'])} · Waiting for manual resume")
        try:
            while not self.resume_event.is_set():
                if self.cancel.is_set():
                    raise Cancelled("Execution stopped")
                # The paused pipeline still owns the single worker. Run cells
                # here, not in a second thread and not behind the blocked run.
                with self.lock:
                    task, self.notebook_task = self.notebook_task, None
                if task:
                    action, source, future = task
                    try:
                        result = self._notebook_work(action, source, paused=True)
                    except BaseException as exc:
                        if not future.cancelled():
                            future.set_exception(exc)
                    else:
                        if not future.cancelled():
                            future.set_result(result)
                else:
                    self.resume_event.wait(.05)
            if self.cancel.is_set():
                raise Cancelled("Execution stopped")
            with self.lock:
                self.state["statuses"][node["id"]] = "running"
                self.update(paused=False, pausedNode=None)
            self.log("Execution resumed")
        finally:
            with self.lock:
                task, self.notebook_task = self.notebook_task, None
                if task:
                    if not task[2].cancelled():
                        task[2].set_exception(StudioError("Pipeline pause ended"))
                    self.update(notebookBusy=False)
                self.update(paused=False, pausedNode=None)

    def resume(self):
        with self.lock:
            if not self.state["paused"] or self.resume_event.is_set() or self.cancel.is_set():
                raise StudioError("No pipeline waiting for resume")
            if self.state.get("notebookBusy"):
                raise RuntimeBusy("Wait for the notebook cell to finish before resuming")
            self.resume_event.set()

    def notebook_request(self, action, payload):
        if payload.get("trusted") is not True:
            raise StudioError("Confirm that notebook Python code is trusted")
        source = payload.get("source", "")
        if action == "execute" and (not isinstance(source, str) or len(source) > MAX_SOURCE):
            raise StudioError("Invalid notebook cell source")
        if action not in {"execute", "reset"}:
            raise StudioError("Unknown notebook action")
        with self.lock:
            if self.state.get("notebookBusy"):
                raise RuntimeBusy("A notebook cell is already executing")
            paused = (self.state["busy"] and self.state["job"] == "run"
                      and self.state["paused"] and not self.resume_event.is_set()
                      and not self.cancel.is_set())
            if paused:
                future = Future()
                # Mark running so disconnect/cancellation cannot interrupt
                # the worker's ownership of the live browser.
                future.set_running_or_notify_cancel()
                self.notebook_task = (action, source, future)
                self.update(notebookBusy=True)
                return future
            modules = validate_modules(payload.get("pythonModules")) if action == "execute" else None
            if action == "execute":
                if self.state["packageRestartRequired"]:
                    raise StudioError("Restart Scraper Studio after changing installed packages, then retry.")
                ensure_packages_installed(modules["packages"])
            self.begin("notebook")
            self.update(notebookBusy=True)
            return self.pool.submit(self._notebook_work, action, source, modules=modules)

    def _notebook_work(self, action, source, paused=False, modules=None):
        try:
            if action == "reset":
                self.notebook.reset()
                return {"ok": True}
            if paused:
                # The pipeline already holds its module roots and dotenv scope.
                return self.notebook.execute(self.runtime, source)
            with runtime_environment(modules), runtime_imports(modules):
                return self.notebook.execute(self.runtime, source)
        finally:
            try:
                self.capture_context()
                self.update(browser=self.browser.screenshot())
            finally:
                with self.lock:
                    self.update(notebookBusy=False)
                    if not paused:
                        self.finish()

    def begin(self, name):
        with self.lock:
            if self.state["busy"]:
                raise RuntimeBusy("The browser/runtime is busy")
            self.state.update(busy=True, job=name)
            if name not in BACKGROUND_JOBS and name != "package:install":
                self.state.update(error=None, traceback=None)
            self.state["revision"] += 1
            self.cancel.clear()

    def finish(self):
        self.update(busy=False, job=None, paused=False, pausedNode=None)

    def run(self, payload):
        graph = payload["graph"]
        validate_graph(graph)
        if payload.get("trusted") is not True:
            raise StudioError("Confirm that the pipeline and its Python code are trusted")
        mode = payload.get("mode", "pipeline")
        modules = validate_modules(payload.get("pythonModules"))
        ensure_packages_installed(modules["packages"])
        with self.lock:
            if self.state["packageRestartRequired"]:
                raise StudioError("Restart Scraper Studio after changing installed packages, then retry.")
            self.begin("run")
        if mode not in {"node", "from"}:
            self.update(results={}, raw={}, inputs={}, history={}, statuses={}, result=None)
        elif mode == "from":
            self.update(result=None)
        self.log(f"Run {mode}")
        def work():
            try:
                self.browser.picker_stop()
                self.update(picker={"active": False, "selected": [], "candidates": [], "validation": None})
                with runtime_environment(modules), runtime_imports(modules):
                    value = self.runtime.run(graph, mode=mode, node_id=payload.get("nodeId"), initial_inputs=payload.get("inputs"))
                self.update(result=preview(value))
                self.log("Execution complete", "success")
            except Cancelled as exc:
                self.update(error=str(exc))
                self.log(str(exc), "info")
            except Exception as exc:
                self.update(error=str(exc))
                self.log(str(exc), "error")
            finally:
                self.capture_context()
                self.update(browser=self.browser.screenshot())
                self.finish()
        self.pool.submit(work)

    def install_package(self, payload):
        if payload.get("trusted") is not True:
            raise StudioError("Confirm that the local package and its build code are trusted")
        path = str(package_path(payload.get("path")))
        self.begin("package:install")

        def work():
            try:
                # Pip changes the shared environment; do not analyze code until it finishes.
                with EDITOR_LOCK:
                    return install_editable(path)
            finally:
                # Editable loaders and already-imported dependencies may require reinitializing
                # Python even when pip failed after partially updating the environment.
                self.update(packageRestartRequired=True)
                self.finish()

        return self.pool.submit(work)

    def command(self, family, action, payload):
        job = f"{family}:{action}"
        self.begin(job)
        def work():
            try:
                if family == "browser":
                    data = self.browser.action(action, payload)
                    self.update(browser=data)
                    if action in {"navigate", "close", "back", "refresh"}:
                        self.update(picker={"active": False, "selected": [], "candidates": [], "validation": None})
                else:
                    data = self.browser.picker_action(action, payload)
                    self.update(picker=data, browser=self.browser.screenshot())
                return data
            except Exception as exc:
                if job not in BACKGROUND_JOBS:
                    self.update(error=str(exc))
                raise
            finally:
                self.finish()
        return self.pool.submit(work)

    def close(self):
        self.cancel.set()
        try:
            self.pool.submit(self.browser.close)
        finally:
            self.pool.shutdown(wait=False)


def create_app(browser=None, token=None):
    token = token or secrets.token_urlsafe(32)
    port = int(os.environ.get("STUDIO_PORT", "8765"))
    manager = Manager(browser or Browser(f"http://127.0.0.1:{port}"))

    @asynccontextmanager
    async def lifespan(app):
        yield
        manager.close()

    app = FastAPI(title="Scraper Studio", docs_url=None, redoc_url=None, lifespan=lifespan)
    app.state.manager = manager

    @app.middleware("http")
    async def authenticate(request: Request, call_next):
        allowed_hosts = {"127.0.0.1", "localhost", "::1"}
        if browser is not None:  # in-process TestClient
            allowed_hosts.add("testserver")
        if request.url.hostname not in allowed_hosts:
            return JSONResponse({"detail": "Loopback Host required"}, status_code=403)
        if request.url.path.startswith("/api/"):
            if not secrets.compare_digest(request.headers.get("x-studio-token", ""), token):
                return JSONResponse({"detail": "Unauthorized local studio request"}, status_code=403)
        response = await call_next(request)
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["Referrer-Policy"] = "no-referrer"
        if request.url.path == "/":
            response.headers["Content-Security-Policy"] = (
                "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; "
                "img-src 'self' data:; connect-src 'self'; object-src 'none'; "
                "frame-ancestors 'none'; base-uri 'none'"
            )
        if request.url.path.startswith("/api/") or request.url.path == "/":
            response.headers["Cache-Control"] = "no-store"
        return response

    @app.get("/", response_class=HTMLResponse)
    def index():
        return (STATIC / "index.html").read_text(encoding="utf-8").replace("__STUDIO_TOKEN__", token)

    @app.get("/api/state")
    def state():
        return manager.snapshot()

    @app.post("/api/run")
    def run(payload: dict):
        try:
            if not isinstance(payload.get("graph"), dict):
                raise StudioError("Graph required")
            manager.run(payload)
            return {"accepted": True}
        except RuntimeBusy as exc:
            raise HTTPException(409, str(exc)) from exc
        except StudioError as exc:
            raise HTTPException(400, str(exc)) from exc

    @app.post("/api/python/analyze")
    def python_analyze(payload: dict):
        try:
            if manager.snapshot()["job"] == "package:install":
                raise HTTPException(409, "Package installation in progress")
            with manager.lock:
                info = copy.deepcopy(manager.notebook_data) if payload.get("notebook") is True else None
            return analyze(payload, notebook_info=info)
        except (StudioError, ValueError, OSError) as exc:
            raise HTTPException(400, str(exc)) from exc

    @app.post("/api/python/modules/validate")
    def python_modules_validate(payload: dict):
        try:
            spec = validate_modules(payload)
            from .python_workspace import module_roots
            with module_roots(spec):
                pass
            validate_env_paths(spec)
            return spec
        except (StudioError, ValueError, OSError) as exc:
            raise HTTPException(400, str(exc)) from exc

    @app.post("/api/python/packages/status")
    def python_packages_status(payload: dict):
        try:
            paths = payload.get("paths", [])
            if not isinstance(paths, list) or len(paths) > MAX_PACKAGES:
                raise StudioError("Invalid package list")
            return {"packages": installed_packages(paths),
                    "restartRequired": manager.snapshot()["packageRestartRequired"]}
        except (StudioError, ValueError, OSError) as exc:
            raise HTTPException(400, str(exc)) from exc

    @app.post("/api/python/packages/install")
    async def python_package_install(payload: dict):
        try:
            return await asyncio.wrap_future(manager.install_package(payload))
        except RuntimeBusy as exc:
            raise HTTPException(409, str(exc)) from exc
        except (StudioError, ValueError, OSError) as exc:
            raise HTTPException(400, str(exc)) from exc

    @app.post("/api/resume")
    def resume():
        try:
            manager.resume()
            return {"ok": True}
        except StudioError as exc:
            raise HTTPException(409, str(exc)) from exc

    @app.post("/api/stop")
    def stop():
        manager.cancel.set()
        return {"requested": True}

    @app.post("/api/clear-logs")
    def clear_logs():
        manager.update(logs=[])
        return {"ok": True}

    @app.post("/api/reset")
    def reset():
        try:
            manager.begin("reset")
            manager.runtime = Runtime(manager.browser, manager.event, manager.cancel, pause=manager.pause)
            manager.notebook.reset()
            manager.capture_context()
            manager.update(logs=[], history={}, results={}, raw={}, inputs={}, statuses={}, error=None, traceback=None, result=None)
            manager.finish()
            return {"ok": True}
        except StudioError as exc:
            raise HTTPException(409, str(exc)) from exc

    @app.get("/api/context")
    def inspect_context():
        return manager.inspect_context()

    @app.post("/api/context/variables")
    def change_context(payload: dict):
        try:
            return manager.change_context(payload)
        except RuntimeBusy as exc:
            raise HTTPException(409, str(exc)) from exc
        except (StudioError, ValueError, TypeError) as exc:
            raise HTTPException(400, str(exc)) from exc

    @app.post("/api/notebook/{action}")
    async def notebook(action: str, payload: dict):
        try:
            future = manager.notebook_request(action, payload)
            return await asyncio.shield(asyncio.wrap_future(future))
        except RuntimeBusy as exc:
            raise HTTPException(409, str(exc)) from exc
        except (StudioError, ValueError, TypeError) as exc:
            raise HTTPException(400, str(exc)) from exc

    @app.post("/api/{family}/{action}")
    async def command(family: str, action: str, payload: dict):
        if family not in {"browser", "picker"}:
            raise HTTPException(404)
        try:
            future = manager.command(family, action, payload)
            return await asyncio.wrap_future(future)
        except RuntimeBusy as exc:
            raise HTTPException(409, str(exc)) from exc
        except Exception as exc:
            raise HTTPException(400, str(exc)) from exc

    app.mount("/static", StaticFiles(directory=STATIC), name="static")
    app.mount("/fixtures", StaticFiles(directory=STATIC / "fixtures"), name="fixtures")
    return app
