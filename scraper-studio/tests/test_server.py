import time
import unittest

from fastapi.testclient import TestClient
from studio.server import create_app
from test_runtime import FakeBrowser, preset


class ServerTests(unittest.TestCase):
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


if __name__ == "__main__":
    unittest.main()
