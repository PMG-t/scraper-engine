"""Single-threaded Selenium adapter using the sibling scraper-engine package."""
from __future__ import annotations

import os
import sys
import time
from pathlib import Path
from urllib.parse import urljoin

from .runtime import StudioError

ROOT = Path(__file__).resolve().parents[2]
PICKER = ROOT / "xpath-picker" / "xpath.js"
BRIDGE = Path(__file__).with_name("picker_bridge.js")


class Browser:
    def __init__(self, base_url="http://127.0.0.1:8765"):
        self._scraper = None
        self.base_url = base_url.rstrip("/")
        # Repo layout: scraper-studio/ beside src/scraper_engine/ and xpath-picker/.
        source = ROOT / "src"
        if source.is_dir():
            sys.path.insert(0, str(source))

    @property
    def scraper(self):
        if self._scraper is None:
            try:
                from scraper_engine.core.engine import Scraper
            except ImportError as exc:
                raise StudioError("Install the requirements and place scraper-studio at the repository root (src/scraper_engine must exist).") from exc

            class StudioScraper(Scraper):
                def get_chrome_options(self):
                    options = super().get_chrome_options()
                    options.add_argument("--window-size=1280,900")
                    if os.environ.get("STUDIO_HEADLESS") == "1":
                        options.add_argument("--headless=new")
                    binary = os.environ.get("STUDIO_CHROME_BINARY")
                    if binary:
                        options.binary_location = binary
                    return options

                def open_page(self, url, timeout_sec=30):
                    self.driver.set_page_load_timeout(float(timeout_sec))
                    self.driver.get(url)

            try:
                self._scraper = StudioScraper("scraper-studio", verbose=False)
            except Exception as exc:
                raise StudioError(f"Unable to launch Chrome via Selenium: {exc}") from exc
        return self._scraper

    @property
    def driver(self):
        return self.scraper.driver

    @property
    def connected(self):
        return self._scraper is not None

    @property
    def url(self):
        if self._scraper is None:
            return ""
        try:
            return self._scraper.driver.current_url
        except Exception:
            return ""

    def normalize_url(self, url):
        url = str(url or "").strip()
        if url.startswith("/fixtures/"):
            return urljoin(self.base_url + "/", url.lstrip("/"))
        if url == "https://demo.local/catalog":
            return self.base_url + "/fixtures/catalog.html"
        if url.startswith("https://demo.local/product"):
            return self.base_url + "/fixtures/detail.html"
        if not url.startswith(("http://", "https://", "file://")):
            if "://" in url or not url:
                raise StudioError("Use an http(s) URL or a local file:// URL")
            url = "https://" + url
        return url

    def close(self):
        if self._scraper is not None:
            try:
                self._scraper.driver.quit()
            finally:
                self._scraper = None

    def navigate(self, url, timeout=30):
        self.picker_stop()
        self.scraper.open_page(self.normalize_url(url), timeout)
        return self.url

    def elements(self, xpath, safe=False, multiple=True):
        if not xpath:
            return []
        if not isinstance(xpath, str):
            raise StudioError("A Selenium XPath must be a string")
        from selenium.common.exceptions import NoSuchElementException
        s = self.scraper
        if safe:
            return s.safe_find_elements(xpath) if multiple else [s.safe_find_element(xpath)]
        if multiple:
            return s.find_elements(xpath)
        try:
            return [s.find_element(xpath)]
        except NoSuchElementException:
            return []

    def execute(self, kind, n, context):
        if kind == "wait":
            # Use motor shortcut, but no browser is needed for a pure delay.
            seconds = float(n.get("seconds", 1))
            if not 0 <= seconds <= 3600:
                raise StudioError("Wait must be between 0 and 3600 seconds")
            time.sleep(seconds)
            return None
        from scraper_engine.core.actions import shortcuts
        s = self.scraper
        xpath = n.get("xpath")
        safe = bool(n.get("safe", True))
        multiple = bool(n.get("multiple", False))
        name = n.get("name", kind)
        if kind == "open":
            context.variables["_pagination_finished"] = False
            # Reuse Scraper.exec_action/OpenPage and its driver, with explicit timeout.
            from scraper_engine.core.actions.action import Action
            url = self.normalize_url(n.get("url"))
            s.exec_action(Action(name, None, None, lambda: s.open_page(url, n.get("timeout", 30))))
            return self.url
        if kind == "read":
            attribute = n.get("attribute", "text")
            if attribute in {"element", "WebElement"}:
                elements = self.elements(xpath, safe, multiple)
                return elements if multiple else (elements[0] if elements else None)
            action = shortcuts.read(xpath, name=name, attribute=None if attribute in {"text", None, ""} else attribute,
                                    is_multiple=multiple, is_safe=safe, default_value=n.get("default_value"))
        elif kind == "click":
            # Skip a disabled target in optional mode and record pagination state.
            if not safe:
                matches = self.elements(xpath, False, False)
                if not matches or not matches[0].is_enabled() or matches[0].get_attribute("aria-disabled") == "true":
                    context.variables["_pagination_finished"] = True
                    return None
            action = shortcuts.click(xpath, name=name, is_safe=safe)
            before = self.url
            result = s.exec_action(action)
            if before.endswith("/fixtures/catalog.html") and xpath and "Next page" in xpath:
                from selenium.webdriver.support.ui import WebDriverWait
                WebDriverWait(self.driver, 10).until(lambda d: d.current_url != before)
            return result
        elif kind == "write":
            action = shortcuts.write(xpath, str(n.get("content", "")), name=name, enter=bool(n.get("enter", False)))
        elif kind == "scroll":
            action = shortcuts.scroll(xpath or None, name=name, is_safe=safe, scroll_times=int(n.get("times", 1)))
        elif kind == "hover":
            action = shortcuts.move_on(xpath, name=name, is_multiple=multiple, is_safe=safe)
        elif kind == "key":
            from selenium.webdriver.common.keys import Keys
            key = str(n.get("key", "ENTER"))
            if xpath:
                target = self.elements(xpath, safe, False)
                if not target:
                    raise StudioError("Key target not found")
                target[0].send_keys(getattr(Keys, key.upper(), key))
                return None
            action = shortcuts.key(getattr(Keys, key.upper(), key), name=name)
        else:
            raise StudioError(f"No Selenium adapter for {kind}")
        return s.exec_action(action)

    def screenshot(self):
        if not self.connected:
            return {"connected": False, "url": "", "image": None, "width": 0, "height": 0}
        try:
            driver = self.driver
            dims = driver.execute_script("return {width:window.innerWidth,height:window.innerHeight}")
            return {"connected": True, "url": driver.current_url, "title": driver.title,
                    "image": driver.get_screenshot_as_base64(), **dims}
        except Exception as exc:
            return {"connected": False, "url": "", "image": None, "error": str(exc)}

    def action(self, kind, payload):
        if kind == "navigate":
            self.navigate(payload.get("url"))
        elif kind == "start":
            self.driver  # initialize the engine session
        elif kind == "close":
            self.close()
        elif kind == "back":
            self.driver.back()
        elif kind == "refresh":
            self.driver.refresh()
        elif kind == "click":
            x, y = float(payload["x"]), float(payload["y"])
            self.driver.execute_script("const e=document.elementFromPoint(arguments[0],arguments[1]);if(e){e.focus?.();e.click();}", x, y)
        elif kind == "scroll":
            self.driver.execute_script("window.scrollBy(arguments[0],arguments[1])", float(payload.get("dx", 0)), float(payload.get("dy", 0)))
        elif kind == "keys":
            self.driver.switch_to.active_element.send_keys(str(payload.get("text", "")))
        elif kind != "snapshot":
            raise StudioError("Unknown browser action")
        return self.screenshot()

    def picker_start(self, xpath=None):
        if not PICKER.is_file():
            raise StudioError("xpath-picker/xpath.js not found beside scraper-studio; install the XPath Picker folder first")
        self.driver.execute_script(PICKER.read_text(encoding="utf-8"))
        self.driver.execute_script(BRIDGE.read_text(encoding="utf-8"))
        self.driver.execute_script("window.__studioPicker.active=true; window.__studioPicker.clear()")
        return self.picker_state(xpath)

    def picker_stop(self):
        if self.connected:
            try:
                self.driver.execute_script("window.__studioPicker?.stop()")
            except Exception:
                pass

    def picker_state(self, xpath=None):
        if not self.connected:
            return {"active": False, "selected": [], "candidates": [], "validation": None}
        return self.driver.execute_script("return window.__studioPicker?.state(arguments[0]) || {active:false,selected:[],candidates:[],validation:null}", xpath)

    def picker_action(self, kind, payload):
        if kind == "start":
            return self.picker_start(payload.get("xpath"))
        if kind == "stop":
            self.picker_stop()
            return self.picker_state()
        if kind == "validate":
            # Validation also works without entering pick mode.
            if not PICKER.is_file():
                raise StudioError("xpath-picker/xpath.js not found")
            self.driver.execute_script(PICKER.read_text(encoding="utf-8"))
            self.driver.execute_script(BRIDGE.read_text(encoding="utf-8"))
            return self.picker_state(payload.get("xpath", ""))
        if kind == "select":
            self.driver.execute_script("window.__studioPicker?.selectAt(arguments[0],arguments[1])", float(payload["x"]), float(payload["y"]))
        elif kind == "clear":
            self.driver.execute_script("window.__studioPicker?.clear()")
        elif kind != "state":
            raise StudioError("Unknown picker action")
        return self.picker_state(payload.get("xpath"))
