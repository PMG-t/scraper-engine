import json
import unittest
from unittest.mock import patch
from types import SimpleNamespace

from fastapi.testclient import TestClient

from studio import python_intelligence as intelligence
from studio.notebook_intelligence import metadata
from studio.notebook import Notebook
from studio.runtime import Context
from studio.server import create_app
from test_runtime import FakeBrowser

HEADERS = {"x-studio-token": "test-token"}


def complete(code, info=None, previous=(), modules=None):
    return intelligence.analyze({
        "action": "complete", "notebook": True, "code": code,
        "line": code.count("\n") + 1, "column": len(code.split("\n")[-1]),
        "previousCells": list(previous), "modules": modules,
    }, notebook_info=info or {})["items"]


def labels(items):
    return {i["label"] for i in items}


class NotebookIntelligenceTests(unittest.TestCase):
    def test_runtime_keys_and_member_completion(self):
        ctx = Context(FakeBrowser())
        ctx.variables.update({"seen_urls": [], "my'key": 1})
        ctx.outputs["node_01"] = 42
        ctx.names["read_11"] = "node_01"
        ctx.node_inputs["node_01"] = {}
        notebook = Notebook()
        info = metadata(ctx, notebook)
        self.assertIn("xpath", labels(complete("ctx.", info)))
        self.assertIn("variables", labels(complete("ctx.va", info)))
        self.assertIn("seen_urls", labels(complete('ctx.variables["se', info)))
        self.assertIn("node_01", labels(complete('ctx.outputs["', info)))
        self.assertIn("node_01", labels(complete('node_inputs["', info)))
        self.assertIn("read_11", labels(complete('ctx.by_name("re', info)))
        escaped = complete("ctx.variables['my", info)[0]
        self.assertEqual(escaped["label"], "my'key")
        self.assertEqual(escaped["apply"], "my\\'key")
        self.assertEqual(escaped["prefixLength"], 2)

    @unittest.skipUnless(intelligence.jedi, "Jedi not installed")
    def test_jedi_uses_live_types_prior_cells_and_modules(self):
        ctx = Context(FakeBrowser())
        ctx.variables["links"] = ["https://example.test/"]
        notebook = Notebook()
        notebook.context = ctx
        notebook.namespace = {"my_local": "value"}
        notebook.analysis_sources = ["import math"]
        info = metadata(ctx, notebook)
        self.assertIn("append", labels(complete('ctx.variables["links"].app', info)))
        self.assertIn("upper", labels(complete('ctx.variables["links"][0].up', info)))
        self.assertIn("upper", labels(complete("my_local.up", info)))
        self.assertIn("sqrt", labels(complete("math.sq", info)))
        self.assertIn("append", labels(complete("items.app", info, ["items = [1, 2]"])))
        self.assertIn("prepare", labels(complete("helper.pre", info, ["import helper"],
            {"files":[{"path":"helper.py","source":"def prepare():\n    return 1\n"}],"roots":[]})))
        # The static preamble must never execute earlier cells.
        self.assertNotIn("not_executed", ctx.variables)
        complete("ctx.", info, ["ctx.variables['not_executed'] = True\nraise RuntimeError()"])
        self.assertNotIn("not_executed", ctx.variables)

    @unittest.skipUnless(intelligence.jedi, "Jedi not installed")
    def test_ctx_driver_scraper_and_xpath_types(self):
        names = ["selenium/__init__.py", "selenium/webdriver/__init__.py",
                 "selenium/webdriver/remote/__init__.py", "scraper_engine/__init__.py",
                 "scraper_engine/core/__init__.py"]
        files = [{"path": p,"source": ""} for p in names]
        files += [
            {"path":"selenium/webdriver/remote/webdriver.py","source":"class WebDriver:\n    def find_elements(self, by, value): ..."},
            {"path":"selenium/webdriver/remote/webelement.py","source":"class WebElement:\n    def get_attribute(self, name): ..."},
            {"path":"scraper_engine/core/engine.py","source":"class Scraper:\n    def open_page(self, url): ..."},
        ]
        modules = {"files":files,"roots":[]}
        self.assertIn("find_elements", labels(complete("ctx.driver.find_e",modules=modules)))
        self.assertIn("get_attribute", labels(complete("ctx.xpath('//a')[0].get_a",modules=modules)))
        self.assertIn("open_page", labels(complete("ctx.scraper.open_p",modules=modules)))

    def test_lint_ignores_only_known_global_names_and_keeps_real_errors(self):
        def issue(rule, message, row=1):
            return {"code":rule,"message":message,"location":{"row":row,"column":1},
                    "end_location":{"row":row,"column":2}}
        issues = [issue("F821","Undefined name `ctx`"),
                  issue("F821","Undefined name `earlier`"),
                  issue("F821","Undefined name `runtime_value`"),
                  issue("F821","Undefined name `missing`"),
                  issue("F823","Local variable `earlier` referenced before assignment"),
                  issue("F841","Local variable `unused` is assigned to but never used")]
        with patch.object(intelligence.subprocess, "run",return_value=SimpleNamespace(returncode=1,stdout=json.dumps(issues))) as proc:
            result = intelligence.analyze({"notebook":True,"action":"lint","code":"ctx\nearlier\nmissing",
                       "previousCells":["earlier = 42"]}, notebook_info={"names":{"runtime_value":"int"}})
            messages = [i["message"] for i in result["diagnostics"]]
            self.assertEqual(len(messages),3)
            self.assertIn("Undefined name `missing`",messages)
            self.assertFalse(any("F401" in arg for arg in proc.call_args.args[0]))
        syntax = intelligence.analyze({"notebook":True,"action":"lint","code":"x = 1\nif:"})
        self.assertEqual(syntax["diagnostics"][0]["line"],2)
        self.assertEqual(syntax["diagnostics"][0]["severity"],"error")

    def test_cached_live_namespace_api_and_linked_module_execution(self):
        with TestClient(create_app(FakeBrowser(),token="test-token")) as client:
            def post(path,payload):
                response=client.post("/api/"+path,headers=HEADERS,json=payload)
                self.assertEqual(response.status_code,200,response.text)
                return response.json()
            modules={"files":[{"path":"notebook_helper.py","source":"def prepare():\n    return 42\n"}],"roots":[]}
            cell=post("notebook/execute",{"trusted":True,"pythonModules":modules,
                   "source":"import notebook_helper\nctx.variables['seen'] = []\nlocal_value = notebook_helper.prepare()\nlocal_value"})
            self.assertTrue(cell["ok"],cell)
            self.assertEqual(cell["outputs"][-1]["text"],"42")
            result=post("python/analyze",{"notebook":True,"action":"complete","code":'ctx.variables["se',
                        "line":1,"column":17,"modules":modules})
            self.assertIn("seen",labels(result["items"]))
            if intelligence.jedi:
                code="notebook_helper.pre"
                result=post("python/analyze",{"notebook":True,"action":"complete","code":code,
                  "line":1,"column":len(code),"modules":modules})
                self.assertIn("prepare",labels(result["items"]))
            post("notebook/reset",{"trusted":True})
            manager=client.app.state.manager
            self.assertFalse(manager.notebook_data["names"])
            self.assertIn("seen", manager.notebook_data["maps"]["variables"])
            post("reset",{})
            self.assertNotIn("seen",manager.notebook_data["maps"]["variables"])
