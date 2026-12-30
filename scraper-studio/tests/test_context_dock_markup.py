"""Regression guard: the inspector is inside the dock, never a grid item."""
from html.parser import HTMLParser
from pathlib import Path
import unittest


class Markup(HTMLParser):
    void = {"area", "base", "br", "col", "embed", "hr", "img", "input",
            "link", "meta", "param", "source", "track", "wbr"}

    def __init__(self, source):
        super().__init__()
        self.stack = []
        self.parents = {}
        self.children = {}
        self.tabs = []
        self.scripts = []
        self.hidden = set()
        self.feed(source)

    def handle_starttag(self, tag, raw):
        attrs = dict(raw)
        id_ = attrs.get("id")
        if id_:
            if id_ in self.parents:
                raise AssertionError(f"Duplicate HTML ID: {id_}")
            parent = self.stack[-1][1] if self.stack else None
            self.parents[id_] = parent
            self.children.setdefault(parent, []).append(id_)
            if "hidden" in attrs:
                self.hidden.add(id_)
        if "data-result" in attrs:
            self.tabs.append(attrs["data-result"])
        if tag == "script" and "src" in attrs:
            self.scripts.append(attrs["src"].split("?", 1)[0])
        if tag not in self.void:
            self.stack.append((tag, id_))

    def handle_startendtag(self, tag, attrs):
        self.handle_starttag(tag, attrs)
        if tag not in self.void:
            self.handle_endtag(tag)

    def handle_endtag(self, tag):
        if tag in self.void:
            return
        for i in range(len(self.stack) - 1, -1, -1):
            if self.stack[i][0] == tag:
                del self.stack[i:]
                return


class ContextDockMarkupTests(unittest.TestCase):
    def test_context_uses_existing_dock(self):
        path = Path(__file__).resolve().parents[1] / "studio/static/index.html"
        dom = Markup(path.read_text(encoding="utf-8"))
        self.assertEqual(dom.children["workbench"], [
            "panelLibrary", "splitLibrary", "panelCanvas", "splitCanvas",
            "panelBrowser", "splitBrowser", "panelInspector"])
        self.assertEqual(dom.parents["panelContext"], "panelOutput")
        self.assertEqual(dom.parents["resultBody"], "panelOutput")
        self.assertIn("panelContext", dom.hidden)
        self.assertNotIn("toggleContext", dom.parents)
        self.assertNotIn("splitInspector", dom.parents)
        self.assertEqual(dom.tabs, ["table", "raw", "input", "history", "context"])
        self.assertLess(dom.scripts.index("/static/context-panel.js"),
                        dom.scripts.index("/static/studio.js"))

    def test_expanded_python_editor_has_context_sidebar(self):
        path = Path(__file__).resolve().parents[1] / "studio/static/index.html"
        dom = Markup(path.read_text(encoding="utf-8"))
        self.assertEqual(dom.parents["pythonDialogEditor"], "pythonDialogLayout")
        self.assertEqual(dom.parents["pythonContextSidebar"], "pythonDialogLayout")
        self.assertEqual(dom.parents["pythonContextSplitter"], "pythonDialogLayout")
        self.assertEqual(dom.parents["pythonContextHost"], "pythonContextSidebar")
        self.assertEqual(dom.parents["panelContext"], "panelOutput")
