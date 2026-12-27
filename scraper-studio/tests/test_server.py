import time
import unittest

from fastapi.testclient import TestClient
from studio.server import create_app, Manager
from studio.runtime import StudioError
from test_runtime import FakeBrowser, preset, node, link, graph, inp


class ServerTests(unittest.TestCase):
    def test_background_sync_preserves_errors_and_runtime_exclusivity(self):
        manager = Manager(FakeBrowser())
        try:
            manager.update(error="Pipeline failure", traceback="example traceback")
            for family, action in [("browser", "snapshot"), ("picker", "state")]:
                manager.command(family, action, {}).result(timeout=3)
                state = manager.snapshot()
                self.assertFalse(state["busy"])
                self.assertEqual(state["error"], "Pipeline failure")
                self.assertEqual(state["traceback"], "example traceback")
            manager.begin("run")
            with self.assertRaisesRegex(StudioError, "browser/runtime is busy"):
                manager.command("browser", "snapshot", {})
            with self.assertRaisesRegex(StudioError, "browser/runtime is busy"):
                manager.command("picker", "start", {})
            manager.finish()
            self.assertIsNone(manager.snapshot()["error"])
        finally:
            manager.close()


    def test_local_api_and_async_run(self):
        app = create_app(FakeBrowser(), token="test-token")
        with TestClient(app) as c:
            headers = {"x-studio-token":"test-token"}
            self.assertEqual(c.get("/api/state").status_code,403)
            index = c.get("/")
            self.assertEqual(index.status_code,200)
            self.assertIn('content="test-token"',index.text)
            self.assertEqual(c.get("/static/studio.js").status_code,200)
            self.assertEqual(c.get("/fixtures/catalog.html").status_code,200)
            self.assertEqual(c.post("/api/run",json={"graph":preset("pagination")},headers=headers).status_code,400)
            response = c.post("/api/run",json={"graph":preset("pagination"),"trusted":True},headers=headers)
            self.assertEqual(response.status_code,200)
            for _ in range(100):
                state=c.get("/api/state",headers=headers).json()
                if not state["busy"]:
                    break
                time.sleep(.015)
            self.assertFalse(state["busy"])
            self.assertIsNone(state["error"])
            self.assertEqual(len(state["results"]["node_05"]),4)
            self.assertEqual(len(state["history"]["node_02"]),2)
            result=c.post("/api/picker/start",headers=headers,json={})
            self.assertTrue(result.json()["active"])
            self.assertTrue(c.post("/api/reset",headers=headers,json={}).json()["ok"])

    def test_wait_for_enter_resumes_same_loop_and_stops(self):
        app = create_app(FakeBrowser(), token="test-token")
        with TestClient(app) as c:
            headers = {"x-studio-token": "test-token"}
            def post(path, payload=None):
                return c.post("/api/" + path, headers=headers, json=payload or {})
            def await_state(predicate):
                for _ in range(250):
                    state = c.get("/api/state", headers=headers).json()
                    if predicate(state):
                        return state
                    time.sleep(.015)
                self.fail("Runtime did not reach expected state: " + str(state))
            flow = graph([
                node("loop", "foreach", sourceMode="range", times=2),
                node("pause", "wait_enter"),
                {**node("record"), "input": [inp("i", source="loop.index")]},
                node("end", "end", collectFrom="record"),
            ], [link("loop", "pause", "body"), link("pause", "record"), link("record", "loop"), link("loop", "end", "done")])
            self.assertEqual(post("resume").status_code, 409)
            self.assertEqual(post("run", {"graph": flow, "trusted": True}).status_code, 200)
            state = await_state(lambda s: s["paused"])
            self.assertTrue(state["busy"])
            self.assertEqual(state["pausedNode"], "pause")
            self.assertEqual(state["statuses"]["pause"], "paused")
            self.assertNotIn("record", state["results"])
            self.assertEqual(post("run", {"graph": flow, "trusted": True}).status_code, 409)
            self.assertEqual(post("resume").status_code, 200)
            state = await_state(lambda s: s["paused"] and len(s["history"].get("record", [])) == 1)
            self.assertEqual(state["results"]["record"], {"i": 0})
            self.assertEqual(post("resume").status_code, 200)
            state = await_state(lambda s: not s["busy"])
            self.assertFalse(state["paused"])
            self.assertIsNone(state["error"])
            self.assertEqual(state["results"]["end"], [{"i": 0}, {"i": 1}])
            self.assertEqual(len(state["history"]["pause"]), 2)
            self.assertEqual(post("run", {"graph": flow, "trusted": True}).status_code, 200)
            await_state(lambda s: s["paused"])
            self.assertEqual(post("stop").status_code, 200)
            state = await_state(lambda s: not s["busy"])
            self.assertFalse(state["paused"])
            self.assertNotIn("record", state["results"])

    def test_run_from_keeps_server_history(self):
        app = create_app(FakeBrowser(), token="test-token")
        with TestClient(app) as c:
            headers = {"x-studio-token": "test-token"}
            flow = preset("pagination")
            def run(mode, node_id):
                response = c.post("/api/run", json={"graph": flow, "trusted": True,
                                  "mode": mode, "nodeId": node_id}, headers=headers)
                self.assertEqual(response.status_code, 200)
                for _ in range(120):
                    state = c.get("/api/state", headers=headers).json()
                    if not state["busy"]:
                        return state
                    time.sleep(.015)
                self.fail("Runtime did not finish")
            initial = run("until", "node_02")
            self.assertIsNone(initial["error"])
            state = run("from", "node_03")
            self.assertIsNone(state["error"])
            self.assertEqual(len(state["history"]["node_01"]), 1)
            self.assertEqual(len(state["history"]["node_02"]), 2)
            self.assertEqual(len(state["result"]), 4)


if __name__ == "__main__":
    unittest.main()
