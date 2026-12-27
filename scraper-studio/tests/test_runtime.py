import json
import threading
import unittest
from pathlib import Path

from studio.runtime import Runtime, StudioError, Cancelled, preview, validate_graph, typed

EXAMPLES = Path(__file__).resolve().parents[1] / "examples"
TITLES = ["Field Notes", "Atlas desk lamp", "Studio chair", "Mono shelf"]


class WebElement:
    def __init__(self, value, enabled=True):
        self.text = value
        self.id = value
        self.enabled = enabled

    def is_enabled(self):
        return self.enabled

    def get_attribute(self, name):
        return None


class FakeBrowser:
    """A deterministic test double. No Selenium/browser needed for runtime tests."""
    connected = True

    def __init__(self):
        self.page = 1
        self.url = "about:blank"
        self.driver = self
        self.scraper = self

    def elements(self, xpath):
        if "Next page" in xpath:
            return [WebElement("Next page", self.page == 1)]
        if "product-title" in xpath:
            return [WebElement(v) for v in (TITLES[:3] if self.page == 1 else TITLES[3:])]
        return []

    def execute(self, kind, n, ctx):
        if kind == "open":
            self.page = 1
            self.url = "http://local/catalog"
            ctx.variables["_pagination_finished"] = False
            return self.url
        if kind == "read":
            matches = self.elements(n["xpath"])
            values = matches if n.get("attribute") == "element" else [x.text for x in matches]
            return values if n.get("multiple") else values[0] if values else None
        if kind == "click":
            if self.page == 1:
                self.page = 2
                self.url += "?page=2"
            else:
                ctx.variables["_pagination_finished"] = True
            return None
        return None

    def screenshot(self):
        return {"connected": True, "url": self.url, "image": None, "width": 100, "height": 100}

    def picker_stop(self):
        pass

    def close(self):
        pass

    def action(self, kind, payload):
        return self.screenshot()

    def picker_action(self, kind, payload):
        return {"active": kind == "start", "selected": [], "candidates": [], "validation": None}


def preset(name):
    return json.loads((EXAMPLES / (name + ".studio.json")).read_text())


def node(id, kind="python", **kwargs):
    return {"id": id, "name": id, "type": kind, "input": [], "output": [],
            "python": "def run(inputs): return inputs", **kwargs}


def link(a, b, port="out"):
    return {"from": a, "to": b, "fromPort": port, "kind": "control"}


def graph(nodes, links, entry=None):
    return {"nodes": nodes, "links": links, "entry": entry or nodes[0]["id"]}


def inp(name, value=None, type="any", source="manual"):
    return {"name": name, "value": value, "type": type, "source": source}


class RuntimeTests(unittest.TestCase):
    def setUp(self):
        self.browser = FakeBrowser()
        self.events = []
        self.rt = Runtime(self.browser, self.events.append, max_steps=1000)

    def test_paginated_if_and_while(self):
        for mode, branches in [("pagination", ["true", "false"]), ("while", ["body", "body", "done"])]:
            result = self.rt.run(preset(mode))
            self.assertEqual(result, TITLES)
            self.assertEqual([r[0]["branch"] for r in self.rt.context.history["node_03"]], branches)
            self.assertEqual(len(self.rt.context.history["node_02"]), 2)

    def test_foreach_input(self):
        result = self.rt.run(preset("foreach"))
        self.assertEqual(result, [{"title": t, "index": i} for i, t in enumerate(TITLES[:3])])
        self.assertEqual(len(self.rt.context.history["node_04"]), 3)
        self.assertEqual(self.rt.run(preset("foreach"), mode="node", node_id="node_04"), {"title":"Studio chair","index":2})

    def test_python_condition_and_iteration(self):
        g = preset("foreach")
        loop = next(n for n in g["nodes"] if n["type"] == "foreach")
        loop["sourceMode"] = "python"
        loop["iterableCode"] = "def iterable(ctx, inputs): return (x.upper() for x in inputs['items'])"
        result = self.rt.run(g)
        self.assertEqual(result[0]["title"], "FIELD NOTES")
        g = preset("pagination")
        condition = next(n for n in g["nodes"] if n["type"] == "if")
        condition["conditionMode"] = "python"
        condition["conditionCode"] = "def condition(ctx, inputs): return ctx.exists(inputs['xpath'], enabled=True)"
        self.assertEqual(self.rt.run(g), TITLES)

    def test_foreach_live_elements(self):
        g = preset("foreach")
        loop = next(n for n in g["nodes"] if n["type"] == "foreach")
        loop.update(sourceMode="xpath", xpath="//h2[@class='product-title']")
        body = next(n for n in g["nodes"] if n["type"] == "python")
        body["input"][0]["type"] = "WebElement"
        body["python"] = "def run(inputs): return {'title': inputs['product'].text, 'index': inputs['index']}"
        result = self.rt.run(g)
        self.assertEqual(result[0]["title"], "Field Notes")
        self.assertEqual(self.rt.context.history[body["id"]][0][0]["input"]["product"]["$type"], "WebElement")

    def test_hooks_contracts_and_paths(self):
        n1 = node("one", python="def run(inputs): return {'records': [2,3]}")
        n2 = node("two", input=[inp("x", type="int", source="one.output.records.1")],
                  preInput="def pre_input(inputs, ctx): return {'x': inputs['x']*2}",
                  python="def run(inputs): return inputs['x']+1",
                  preOutput="def pre_output(result): return {'value': result, 'label': 'done'}",
                  output=[{"name":"value","type":"int"},{"name":"label","type":"str"}])
        g = graph([n1,n2],[link("one","two")])
        self.assertEqual(self.rt.run(g), {"value":7,"label":"done"})
        self.assertEqual(self.rt.run(g, mode="node", node_id="two"), {"value":7,"label":"done"})
        n2["output"][0]["type"]="str"
        with self.assertRaisesRegex(StudioError, "Output field"):
            self.rt.run(g)

    def test_nested_procedure_and_inputs(self):
        inner = node("inner", input=[inp("x", type="int", source="input.value")], python="def run(inputs): return inputs['x']*5")
        p = node("proc","procedure",input=[inp("value",2,"int")],subgraph=graph([inner],[]))
        self.assertEqual(self.rt.run(graph([p],[])), {"inner":10})

    def test_break_and_continue(self):
        for kind, expected in [("break",1),("continue",3)]:
            l = node("loop","foreach",sourceMode="range",times=3,maxIterations=5)
            b = node("body",kind)
            e = node("end","end")
            g = graph([l,b,e],[link("loop","body","body"),link("loop","end","done")])
            self.rt.run(g)
            self.assertEqual(len(self.rt.context.history["body"]), expected)

    def test_missing_port_cap_and_cancel(self):
        l = node("loop","while",conditionMode="input",maxIterations=2,input=[inp("condition",True,"bool")])
        b = node("body")
        e = node("end","end")
        g = graph([l,b,e],[link("loop","body","body"),link("body","loop"),link("loop","end","done")])
        with self.assertRaisesRegex(StudioError,"Maximum iterations"):
            self.rt.run(g)
        self.rt.cancel.set()
        with self.assertRaises(Cancelled):
            self.rt.run(g)
        self.rt.cancel.clear()
        with self.assertRaisesRegex(StudioError,"missing true"):
            self.rt.run(graph([node("if","if",conditionMode="input",input=[inp("condition",True,"bool")])],[]))

    def test_raw_before_mutating_pre_output_and_root_input(self):
        n = node("n", input=[inp("x",type="int",source="input.x")],
                 python="def run(inputs): return [inputs['x']]",
                 preOutput="def pre_output(result): result.append(10); return result")
        self.assertEqual(self.rt.run(graph([n],[]),mode="node",node_id="n",initial_inputs={"x":3}), [3,10])
        self.assertEqual(self.rt.context.history["n"][-1][0]["raw"], [3])

    def test_graph_validation(self):
        with self.assertRaisesRegex(StudioError,"Only one"):
            validate_graph(graph([node("a"),node("b"),node("c")],[link("a","b"),link("a","c")]))
        self.assertTrue(typed([WebElement("x")],"list[WebElement]"))
        self.assertFalse(typed(True,"int"))
        self.assertEqual(preview(WebElement("x")),{"$type":"WebElement","id":"x"})

    def test_run_until(self):
        self.rt.run(preset("pagination"),mode="until",node_id="node_03")
        self.assertEqual(self.browser.page,1)
        self.assertEqual(self.rt.context.outputs["node_03"],True)

    def test_visual_groups_do_not_change_execution(self):
        original = preset("pagination")
        grouped = preset("pagination")
        grouped["groups"] = [{"id": "macro_1", "name": "Read pages", "collapsed": True,
                              "members": ["node_02", "node_03", "node_04"]}]
        expected = Runtime(FakeBrowser()).run(original)
        self.assertEqual(Runtime(FakeBrowser()).run(grouped), expected)
        grouped["groups"][0]["collapsed"] = False
        self.assertEqual(Runtime(FakeBrowser()).run(grouped), expected)

    def test_run_from_preserves_previous_data_and_browser(self):
        g = preset("pagination")
        self.rt.run(g, mode="until", node_id="node_02")
        self.assertEqual(self.browser.page, 1)
        self.assertEqual(self.rt.run(g, mode="from", node_id="node_03"), TITLES)
        self.assertEqual(self.browser.page, 2)
        self.assertEqual(len(self.rt.context.history["node_01"]), 1)
        self.assertEqual(len(self.rt.context.history["node_02"]), 2)

    def test_run_from_with_cached_values_and_missing_dependencies(self):
        g = graph([
            node("first", python="def run(ctx): ctx.variables['a'] = 7; return 3"),
            node("second", input=[inp("x", type="int", source="first.output")],
                 python="def run(inputs, ctx): return inputs['x'] + ctx.variables['a']"),
            node("third", input=[inp("x", type="int", source="second.output")],
                 python="def run(inputs): return inputs['x'] * 2"),
        ], [link("first", "second"), link("second", "third")])
        with self.assertRaisesRegex(StudioError, "Source node has not been executed"):
            self.rt.run(g, mode="from", node_id="second")
        self.rt.run(g, mode="until", node_id="first")
        self.assertEqual(self.rt.run(g, mode="from", node_id="second"), 20)
        self.assertEqual(len(self.rt.context.history["first"]), 1)
        self.assertEqual(len(self.rt.context.history["second"]), 1)

    def test_run_from_inside_loop_keeps_iterator(self):
        g = preset("foreach")
        with self.assertRaisesRegex(StudioError, "active loop"):
            self.rt.run(g, mode="from", node_id="node_04")
        self.rt.run(g, mode="until", node_id="node_03")
        self.assertEqual(self.rt.run(g, mode="from", node_id="node_04"),
                         [{"title": t, "index": i} for i, t in enumerate(TITLES[:3])])
        self.assertEqual(len(self.rt.context.history["node_01"]), 1)
        self.assertEqual(len(self.rt.context.history["node_04"]), 3)
        with self.assertRaisesRegex(StudioError, "active loop"):
            self.rt.run(g, mode="from", node_id="node_04")


if __name__ == "__main__":
    unittest.main()
