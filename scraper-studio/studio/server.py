"""Local FastAPI server. No network service other than loopback is intended."""
from __future__ import annotations

import asyncio
import copy
import os
import secrets
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import HTMLResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from .browser import Browser
from .runtime import Cancelled, Runtime, StudioError, preview, validate_graph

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
        self.state = {"busy": False, "job": None, "paused": False, "pausedNode": None, "revision": 0, "browser": browser.screenshot(),
                      "picker": {"active": False, "selected": [], "candidates": [], "validation": None},
                      "logs": [], "results": {}, "raw": {}, "inputs": {}, "history": {}, "statuses": {},
                      "error": None, "traceback": None, "result": None}

    def update(self, **kwargs):
        with self.lock:
            self.state.update(kwargs)
            self.state["revision"] += 1

    def snapshot(self):
        with self.lock:
            return copy.deepcopy(self.state)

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
        if kind in {"finished", "error"}:
            self.update(browser=self.browser.screenshot())

    def pause(self, node):
        self.resume_event.clear()
        with self.lock:
            self.state["statuses"][node["id"]] = "paused"
            self.update(paused=True, pausedNode=node["id"], browser=self.browser.screenshot())
        self.log(f"{node.get('name', node['id'])} · Waiting for manual resume")
        try:
            while not self.resume_event.wait(.1):
                if self.cancel.is_set():
                    raise Cancelled("Execution stopped")
            if self.cancel.is_set():
                raise Cancelled("Execution stopped")
            with self.lock:
                self.state["statuses"][node["id"]] = "running"
                self.update(paused=False, pausedNode=None)
            self.log("Execution resumed")
        finally:
            self.update(paused=False, pausedNode=None)

    def resume(self):
        with self.lock:
            if not self.state["paused"] or self.resume_event.is_set() or self.cancel.is_set():
                raise StudioError("No pipeline waiting for resume")
            self.resume_event.set()

    def begin(self, name):
        with self.lock:
            if self.state["busy"]:
                raise RuntimeBusy("The browser/runtime is busy")
            self.state.update(busy=True, job=name)
            if name not in BACKGROUND_JOBS:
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
                self.update(browser=self.browser.screenshot())
                self.finish()
        self.pool.submit(work)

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
            manager.update(logs=[], history={}, results={}, raw={}, inputs={}, statuses={}, error=None, traceback=None, result=None)
            manager.finish()
            return {"ok": True}
        except StudioError as exc:
            raise HTTPException(409, str(exc)) from exc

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
