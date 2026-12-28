import os
import time
import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient
from studio.context_inspector import Budget, describe, context_snapshot, mutate_variables
from studio.runtime import Context, StudioError
from studio.server import create_app
from test_runtime import FakeBrowser, graph, node, link, inp


class ContextInspectorTests(unittest.TestCase):
    def test_typed_preview_limits_and_no_user_repr(self):
        class Opaque:
            def __repr__(self):
                raise AssertionError("Don't call user code")
        self.assertEqual(describe(Opaque(), Budget())["type"], "Opaque")
        self.assertFalse(describe(Opaque(), Budget())["editable"])
        self.assertTrue(describe(set(range(5)), Budget())["editable"])
        big = describe(set(range(1000)), Budget())
        self.assertEqual(big["size"], 1000)
        self.assertTrue(big["truncated"])
        self.assertFalse(big["editable"])
        self.assertFalse(describe({"nested": {1, 2}}, Budget())["editable"])
        self.assertTrue(describe({"nested": [1.0, False]}, Budget())["editable"])
        cycle = []
        cycle.append(cycle)
        self.assertTrue(describe(cycle, Budget())["truncated"])
        self.assertFalse(describe(1 << 60, Budget())["editable"])

    def test_json_mutation_preserves_root_and_nested_types(self):
        ctx = Context(FakeBrowser())
        mutate_variables(ctx, {"op":"add","name":"unique","type":"set","text":"[1,2,2]"})
        self.assertEqual(ctx.variables["unique"], {1,2})
        mutate_variables(ctx, {"op":"add","name":"data","type":"dict","text":'{"n":1.0}'})
        self.assertIs(type(ctx.variables["data"]["n"]), float)
        mutate_variables(ctx, {"op":"edit","name":"data","type":"dict","text":'{"n":2.0}'})
        self.assertIs(type(ctx.variables["data"]["n"]), float)
        with self.assertRaises(StudioError):
            mutate_variables(ctx, {"op":"edit","name":"unique","type":"list","text":"[]"})
        ctx.variables["large"] = list(range(1000))
        with self.assertRaises(StudioError):
            mutate_variables(ctx, {"op":"edit","name":"large","type":"list","text":"[]"})
        mutate_variables(ctx, {"op":"delete","name":"large"})
        self.assertNotIn("large", ctx.variables)

    def test_pause_edit_real_context_and_reset(self):
        flow = graph([
            node("init", python="def run(inputs, ctx):\n    ctx.variables['links'] = {'a', 'b'}\n    return 2"),
            node("wait", "wait_enter"),
            node("after", python="def run(inputs, ctx):\n    return sorted(ctx.variables['links'])"),
        ], [link("init","wait"), link("wait","after")])
        with TestClient(create_app(FakeBrowser(), token="test-token")) as c:
            headers={"x-studio-token":"test-token"}
            def post(path,payload):
                return c.post("/api/"+path, headers=headers,json=payload)
            def snapshot():
                return c.get("/api/context",headers=headers).json()
            self.assertEqual(c.get("/api/context").status_code,403)
            initial=snapshot()
            self.assertTrue(initial["editable"])
            self.assertEqual(initial["sections"]["variables"],[])
            self.assertEqual(post("run",{"graph":flow,"trusted":True}).status_code,200)
            for _ in range(150):
                paused=snapshot()
                if paused["paused"]:
                    break
                time.sleep(.015)
            self.assertTrue(paused["paused"])
            self.assertTrue(paused["editable"])
            row=paused["sections"]["variables"][0]
            self.assertEqual(row["value"]["type"],"set")
            self.assertEqual(row["value"]["size"],2)
            self.assertEqual(row["ref"],"ctx.variables['links']")
            response=post("context/variables",{"op":"edit","name":"links","type":"set","text":'["c","d","d"]',"revision":paused["revision"]})
            self.assertEqual(response.status_code,200,response.text)
            self.assertEqual(post("context/variables",{"op":"delete","name":"links","revision":paused["revision"]}).status_code,409)
            self.assertEqual(post("resume",{}).status_code,200)
            for _ in range(150):
                state=c.get("/api/state",headers=headers).json()
                if not state["busy"]:
                    break
                time.sleep(.015)
            self.assertEqual(state["results"]["after"],["c","d"])
            final=snapshot()
            self.assertTrue(final["editable"])
            self.assertTrue(final["sections"]["outputs"])
            self.assertTrue(final["sections"]["history"])
            self.assertEqual(post("reset",{}).status_code,200)
            self.assertFalse(snapshot()["sections"]["variables"])

    def test_busy_edit_rejected_and_cached_snapshot_during_node(self):
        import threading
        started = threading.Event()
        release = threading.Event()
        browser = FakeBrowser()
        original = browser.execute
        def delayed(kind,n,ctx):
            if kind == "open":
                started.set()
                release.wait(5)
            return original(kind,n,ctx)
        browser.execute = delayed
        flow=graph([node("open","open")],[])
        with TestClient(create_app(browser, token="test-token")) as c:
            headers={"x-studio-token":"test-token"}
            try:
                self.assertEqual(c.post("/api/run",headers=headers,json={"graph":flow,"trusted":True}).status_code,200)
                self.assertTrue(started.wait(2))
                snap=c.get("/api/context",headers=headers).json()
                self.assertFalse(snap["editable"])
                result=c.post("/api/context/variables",headers=headers,json={"op":"add","name":"x","type":"int","text":"1","revision":snap["revision"]})
                self.assertEqual(result.status_code,409)
            finally:
                release.set()


if __name__ == "__main__":
    unittest.main()
