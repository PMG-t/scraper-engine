import os
import json
import subprocess
import sys
import tempfile
import time
import unittest
from pathlib import Path
from unittest.mock import patch, Mock

from fastapi.testclient import TestClient
from studio.python_packages import install_editable, installed_packages
from studio.python_workspace import validate_modules, runtime_environment, runtime_imports
from studio.runtime import StudioError
from studio.server import create_app
from test_runtime import FakeBrowser, graph, node


class PackageTests(unittest.TestCase):
    def test_editable_metadata_and_explicit_command(self):
        with tempfile.TemporaryDirectory() as d:
            root = Path(d) / "local project"
            root.mkdir()
            (root / "pyproject.toml").write_text('[build-system]\nrequires=[]\nbuild-backend="test"')
            dist = Mock()
            dist.read_text.return_value = json.dumps({"url": root.as_uri(), "dir_info": {"editable": True}})
            dist.metadata = {"Name": "local-project"}
            dist.version = "1.2"
            with patch("studio.python_packages.importlib.metadata.distributions", return_value=[dist]):
                self.assertEqual(installed_packages([str(root)])[str(root)]["version"], "1.2")
                output = subprocess.CompletedProcess([], 0, "Looking in indexes: https://secret:token@private.test\nSuccessfully installed", "")
                with patch("studio.python_packages.subprocess.run", return_value=output) as run:
                    result = install_editable(str(root))
                    self.assertTrue(result["restartRequired"])
                    self.assertTrue(result["status"]["installed"])
                    args = run.call_args.args[0]
                    self.assertEqual(args[:4], [sys.executable, "-I", "-m", "pip"])
                    self.assertEqual(args[-2:], ["-e", str(root)])
                    self.assertNotIn("secret:token", result["output"])
            with self.assertRaises(StudioError):
                install_editable(d)

    def test_dotenv_scope_and_conflict(self):
        key = "STUDIO_TEST_ENV_TEST_ONLY"
        with tempfile.TemporaryDirectory() as d:
            root = Path(d)
            env1 = root / ".env"
            env2 = root / "second.env"
            env1.write_text(f'{key}="test-value"\nSTUDIO_NEW_VALUE=temporary\n')
            env2.write_text(f"{key}=different\n")
            spec = {"files": [{"path":"test.py","source":""}], "roots":[d], "packages":[d], "env":[
                {"kind":"file","target":"test.py","path":str(env1)},
                {"kind":"root","target":d,"path":str(env1)},
                {"kind":"package","target":d,"path":str(env1)}
            ]}
            os.environ[key] = "original"
            try:
                self.assertNotIn("test-value", json.dumps(validate_modules(spec)))
                with self.assertRaises(RuntimeError):
                    with runtime_environment(spec):
                        self.assertEqual(os.environ[key], "test-value")
                        self.assertEqual(os.getenv("STUDIO_NEW_VALUE"), "temporary")
                        raise RuntimeError("fail")
                self.assertEqual(os.environ[key], "original")
                self.assertNotIn("STUDIO_NEW_VALUE", os.environ)
                spec["env"][-1]["path"] = str(env2)
                with self.assertRaisesRegex(StudioError, "Conflicting .env value"):
                    with runtime_environment(spec):
                        pass
                self.assertEqual(os.environ[key], "original")
            finally:
                os.environ.pop(key, None)

    def test_config_loaded_before_editable_import_and_reloaded_next_run(self):
        with tempfile.TemporaryDirectory() as d:
            root = Path(d)
            (root / "studio_editable_test.py").write_text("import os\nVALUE = os.getenv('STUDIO_EDITABLE_TEST')\n")
            env = root / ".env"
            spec = {"packages":[d], "env":[{"kind":"package","target":d,"path":str(env)}]}
            sys.path.insert(0,d)  # Simulate the already installed editable import path.
            try:
                for value in ("one","two"):
                    env.write_text("STUDIO_EDITABLE_TEST="+value)
                    with runtime_environment(spec), runtime_imports(spec):
                        import studio_editable_test
                        self.assertEqual(studio_editable_test.VALUE,value)
                    self.assertNotIn("studio_editable_test",sys.modules)
                    self.assertNotIn("STUDIO_EDITABLE_TEST",os.environ)
            finally:
                sys.path.remove(d)

    def test_install_api_and_restart_guard(self):
        with tempfile.TemporaryDirectory() as d:
            root = Path(d)
            (root / "setup.py").write_text("# test only")
            with TestClient(create_app(FakeBrowser(), token="test-token")) as c:
                h = {"x-studio-token": "test-token"}
                post = lambda path,payload: c.post("/api/"+path, headers=h, json=payload)
                outcome = {"path":d,"status":{"installed":True,"version":"1"},"output":"installed","restartRequired":True}
                with patch("studio.server.install_editable", return_value=outcome) as install:
                    self.assertEqual(post("python/packages/install", {"path":d}).status_code, 400)
                    install.assert_not_called()
                    response = post("python/packages/install", {"path":d,"trusted":True})
                    self.assertEqual(response.status_code, 200, response.text)
                    install.assert_called_once_with(d)
                    state = c.get("/api/state", headers=h).json()
                    self.assertTrue(state["packageRestartRequired"])
                    self.assertFalse(state["busy"])
                    flow = graph([node("n")], [])
                    blocked = post("run", {"graph":flow,"trusted":True})
                    self.assertEqual(blocked.status_code, 400)
                    self.assertIn("Restart", blocked.json()["detail"])
            # New Studio process: package references do not install anything on load/run.
            with TestClient(create_app(FakeBrowser(), token="test-token")) as c:
                with patch("studio.python_packages.installed_packages", return_value={d:{"installed":False}}):
                    response = c.post("/api/run", headers=h, json={"graph":flow,"trusted":True,"pythonModules":{"packages":[d]}})
                    self.assertEqual(response.status_code, 400)
                    self.assertIn("explicitly", response.json()["detail"])

    def test_env_execution_available_to_node_and_restored(self):
        with tempfile.TemporaryDirectory() as d:
            env = Path(d) / ".env"
            env.write_text("STUDIO_EXEC_TEST=local-config")
            spec = {"files":[{"path":"helpers.py","source":"import os\ndef configured(): return bool(os.getenv('STUDIO_EXEC_TEST'))"}], "env":[{"kind":"file","target":"helpers.py","path":str(env)}]}
            flow = graph([node("n", python="from helpers import configured\ndef run(inputs): return configured()")], [])
            with TestClient(create_app(FakeBrowser(), token="test-token")) as c:
                headers={"x-studio-token":"test-token"}
                resp = c.post("/api/run", headers=headers,json={"graph":flow,"trusted":True,"pythonModules":spec})
                self.assertEqual(resp.status_code,200,resp.text)
                for _ in range(100):
                    state=c.get("/api/state",headers=headers).json()
                    if not state["busy"]:
                        break
                    time.sleep(.015)
                self.assertIsNone(state["error"])
                self.assertTrue(state["results"]["n"])
                self.assertNotIn("local-config",json.dumps(state))
                self.assertNotIn("STUDIO_EXEC_TEST",os.environ)


if __name__ == "__main__":
    unittest.main()
