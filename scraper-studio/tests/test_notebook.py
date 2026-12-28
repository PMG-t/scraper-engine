import threading
import time
import unittest
from concurrent.futures import ThreadPoolExecutor

from fastapi.testclient import TestClient
from studio.server import create_app
from test_runtime import FakeBrowser, graph, node, inp, link

HEADERS = {"x-studio-token": "test-token"}


def wait_for(client, predicate):
    for _ in range(250):
        state = client.get("/api/state", headers=HEADERS).json()
        if predicate(state):
            return state
        time.sleep(.01)
    raise AssertionError("Runtime did not reach expected state")


def post(client, route, payload):
    return client.post("/api/" + route, headers=HEADERS, json=payload)


def execute(client, source):
    response = post(client, "notebook/execute", {"trusted": True, "source": source})
    assert response.status_code == 200, response.text
    return response.json()


class NotebookTests(unittest.TestCase):
    def test_idle_cells_have_same_context_objects_and_persistent_namespace(self):
        browser = FakeBrowser()
        flow = graph([
            node("read", "read", xpath="//product-title", attribute="element", multiple=True),
            node("python", python="def run(inputs, ctx):\n    return inputs['element']",
                 input=[inp("element", source="read.output.0")]),
        ], [link("read", "python")])
        with TestClient(create_app(browser, token="test-token")) as client:
            response = post(client, "run", {"graph": flow, "trusted": True})
            self.assertEqual(response.status_code, 200, response.text)
            state = wait_for(client, lambda s: not s["busy"])
            self.assertIsNone(state["error"])
            first = execute(client, "import math\nlocal = 10\nctx.variables['c'] = 1\nprint('hello')\nnode_inputs['python']['element'] is ctx.outputs['read'][0]")
            self.assertTrue(first["ok"], first)
            self.assertEqual(first["outputs"][0]["text"], "hello\n")
            self.assertEqual(first["outputs"][-1]["text"], "True")
            second = execute(client, "assert driver is ctx.driver and scraper is ctx.scraper\nassert node_raw['python'] is node_outputs['python']\nlocal + math.isqrt(16)")
            self.assertTrue(second["ok"], second)
            self.assertEqual(second["executionCount"], 2)
            self.assertEqual(second["outputs"][-1]["text"], "14")
            data = client.get("/api/context", headers=HEADERS).json()["sections"]
            self.assertEqual(data["variables"][0]["name"], "c")
            self.assertEqual(data["nodeInputs"][1]["name"], "python")
            table = execute(client, "display([{'x': 1}, {'x': 2}])\nraise ValueError('test')")
            self.assertFalse(table["ok"])
            self.assertEqual(table["outputs"][0]["table"]["columns"], ["x"])
            self.assertEqual(table["outputs"][-1]["type"], "ValueError")
            self.assertEqual(post(client, "notebook/reset", {"trusted": True}).status_code, 200)
            reset = execute(client, "'local' in globals(), ctx.variables['c']")
            self.assertEqual(reset["executionCount"], 1)
            self.assertEqual(reset["outputs"][-1]["text"], "(False, 1)")

    def test_pause_queue_executes_on_pipeline_worker_and_can_resume(self):
        flow = graph([
            node("init", python="def run(inputs, ctx):\n    import threading\n    ctx.variables['worker'] = threading.get_ident()"),
            node("pause", "wait_enter"),
            node("after", python="def run(inputs, ctx): return ctx.variables['c']"),
        ], [link("init", "pause"), link("pause", "after")])
        with TestClient(create_app(FakeBrowser(), token="test-token")) as client:
            self.assertEqual(post(client, "run", {"graph": flow, "trusted": True}).status_code, 200)
            wait_for(client, lambda s: s["paused"])
            result = execute(client, "import threading\nassert threading.get_ident() == ctx.variables['worker']\nctx.variables['c'] = 42\nctx.variables['c']")
            self.assertTrue(result["ok"], result)
            self.assertEqual(result["outputs"][-1]["text"], "42")
            paused = client.get("/api/state", headers=HEADERS).json()
            self.assertTrue(paused["paused"])
            self.assertFalse(paused["notebookBusy"])
            # Resume must not race with notebook execution.
            with ThreadPoolExecutor(max_workers=1) as pool:
                future = pool.submit(execute, client, "import time\ntime.sleep(.25)\nctx.variables['c'] = 43")
                wait_for(client, lambda s: s.get("notebookBusy"))
                self.assertEqual(post(client, "resume", {}).status_code, 409)
                self.assertEqual(post(client, "notebook/execute", {"trusted": True, "source": "1"}).status_code, 409)
                self.assertTrue(future.result(timeout=3)["ok"])
            self.assertEqual(post(client, "resume", {}).status_code, 200)
            state = wait_for(client, lambda s: not s["busy"])
            self.assertEqual(state["results"]["after"], 43)

    def test_requires_trust_and_rejects_running_pipeline(self):
        browser = FakeBrowser()
        orig = browser.execute
        entered, release = threading.Event(), threading.Event()
        def execute_slow(kind, n, ctx):
            if kind == "open":
                entered.set()
                release.wait(3)
            return orig(kind, n, ctx)
        browser.execute = execute_slow
        with TestClient(create_app(browser, token="test-token")) as client:
            self.assertEqual(post(client, "notebook/execute", {"source": "1"}).status_code, 400)
            self.assertEqual(client.post("/api/notebook/execute", json={"trusted": True,"source":"1"}).status_code,403)
            try:
                self.assertEqual(post(client, "run", {"graph": graph([node("open","open")], []), "trusted": True}).status_code, 200)
                self.assertTrue(entered.wait(2))
                self.assertEqual(post(client, "notebook/execute", {"trusted": True,"source":"1"}).status_code,409)
            finally:
                release.set()
            wait_for(client, lambda s: not s["busy"])


if __name__ == "__main__":
    unittest.main()
