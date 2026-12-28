import json
import sys
import tempfile
import time
import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient
from studio.runtime import StudioError
from studio.server import create_app
from studio.python_workspace import runtime_imports, validate_modules
from studio.python_intelligence import analyze, lint
from test_runtime import FakeBrowser, graph, node


def modules(value="first"):
    return {"files": [
        {"path": "studio_testtools/__init__.py", "source": "from .nested.helpers import label"},
        {"path": "studio_testtools/nested/__init__.py", "source": ""},
        {"path": "studio_testtools/nested/helpers.py", "source": f"def label():\n    return {value!r}\n"},
    ], "roots": []}


class PythonWorkspaceTests(unittest.TestCase):
    def test_import_packages_reload_and_isolation(self):
        before = sys.path[:]
        for value in ("first", "second"):
            with runtime_imports(modules(value)):
                from studio_testtools import label
                self.assertEqual(label(), value)
                self.assertIn("studio_testtools.nested.helpers", sys.modules)
            self.assertNotIn("studio_testtools", sys.modules)
            self.assertNotIn("studio_testtools.nested.helpers", sys.modules)
            self.assertEqual(sys.path, before)
        with self.assertRaises(RuntimeError):
            with runtime_imports(modules()):
                import studio_testtools
                raise RuntimeError("fail")
        self.assertNotIn("studio_testtools", sys.modules)
        self.assertEqual(sys.path, before)

    def test_validate_rejects_traversal_and_conflicting_stdlib(self):
        for path in ["../bad.py", "/bad.py", "x/../bad.py", "bad\\bad.py", "a.txt"]:
            with self.assertRaises(StudioError):
                validate_modules({"files": [{"path": path, "source": ""}]})
        with self.assertRaises(StudioError):
            with runtime_imports({"files": [{"path": "json.py", "source": ""}]}):
                pass

    def test_linked_folder_and_jedi_completion(self):
        with tempfile.TemporaryDirectory() as d:
            root = Path(d)
            (root / "studio_linked.py").write_text("def load_title():\n    return 'linked'\n", encoding="utf-8")
            spec = {"files": [], "roots": [d]}
            with runtime_imports(spec):
                import studio_linked
                self.assertEqual(studio_linked.load_title(), "linked")
            self.assertFalse((root / "__pycache__").exists())
            code = "from studio_linked import load_t"
            answer = analyze({"action": "complete", "code": code, "line": 1, "column": len(code), "modules": spec})
            self.assertIn("load_title", [x["label"] for x in answer["items"]])
            self.assertNotIn("studio_linked", sys.modules)

    def test_syntax_and_ruff_diagnostic_mapping(self):
        invalid = lint('def run(:')
        self.assertEqual(invalid["diagnostics"][0]["severity"], "error")
        issues = [
            {"code": "F821", "message": "Undefined name `ctx`", "location":{"row":1,"column":1},"end_location":{"row":1,"column":4}},
            {"code": "F821", "message": "Undefined name `oops`", "location":{"row":1,"column":5},"end_location":{"row":1,"column":9}},
            {"code": "F401", "message": "Unused import", "location":{"row":2,"column":8},"end_location":{"row":2,"column":10}},
        ]
        import subprocess
        fake = subprocess.CompletedProcess([], 1, json.dumps(issues), "")
        with patch("studio.python_intelligence.subprocess.run", return_value=fake):
            result = lint("ctx.oops\nimport os")
            self.assertEqual([x["severity"] for x in result["diagnostics"]], ["error", "warning"])
            self.assertEqual(len(lint("ctx.oops\nimport os", is_module=True)["diagnostics"]), 3)

    def test_server_run_and_static_editor_during_pause(self):
        with TestClient(create_app(FakeBrowser(), token="test-token")) as c:
            headers = {"x-studio-token": "test-token"}
            code = "from studio_testtools import lab"
            ans = c.post("/api/python/analyze", headers=headers, json={"action": "complete", "code": code, "line": 1, "column": len(code), "modules": modules()})
            self.assertEqual(ans.status_code, 200, ans.text)
            self.assertIn("label", [x["label"] for x in ans.json()["items"]])
            self.assertEqual(c.post("/api/python/modules/validate", headers=headers, json=modules()).status_code, 200)
            self.assertEqual(c.post("/api/python/modules/validate", headers=headers, json={"roots":["relative"]}).status_code, 400)
            flow = graph([node("n", python="from studio_testtools import label\ndef run(inputs): return label()")], [])
            for value in ("first", "second"):
                response = c.post("/api/run", headers=headers, json={"graph": flow, "trusted": True, "pythonModules": modules(value)})
                self.assertEqual(response.status_code, 200, response.text)
                for _ in range(100):
                    state = c.get("/api/state", headers=headers).json()
                    if not state["busy"]:
                        break
                    time.sleep(.02)
                self.assertEqual(state["results"]["n"], value)
                self.assertIsNone(state["error"])
            paused = graph([node("wait", "wait_enter")], [])
            response = c.post("/api/run", headers=headers, json={"graph": paused, "trusted": True})
            self.assertEqual(response.status_code, 200)
            for _ in range(100):
                state = c.get("/api/state", headers=headers).json()
                if state["paused"]:
                    break
                time.sleep(.01)
            self.assertTrue(state["paused"])
            result = c.post("/api/python/analyze", headers=headers, json={"action":"lint","code":"def f(:"})
            self.assertEqual(result.status_code, 200)
            self.assertEqual(result.json()["diagnostics"][0]["severity"], "error")
            c.post("/api/stop", headers=headers, json={})


if __name__ == "__main__":
    unittest.main()
