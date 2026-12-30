import json
import time

from typing import Any

import pandas as pd

from selenium import webdriver
from selenium.webdriver.support.ui import WebDriverWait
from selenium.webdriver.support import expected_conditions as EC
from selenium.webdriver.common.by import By
from selenium.webdriver.common.keys import Keys
from selenium.webdriver.remote.webelement import WebElement

from selenium.common.exceptions import TimeoutException

from func_timeout import func_timeout, FunctionTimedOut

from .actions.action import Action
from .actions.procedure import Procedure
from .actions.iterated import Iterated

class Scraper():

    name = None
    driver = None
    procedure = None
    verbose = None
    
    def __init__(self, name, procedure=None, chromedriver_path='chromedriver.exe', verbose=True):
        self.name = name
        self.procedure = procedure
        self.verbose = verbose
        self.driver = webdriver.Chrome(options=self.get_chrome_options())
        self.driver.maximize_window()

    def get_chrome_options(self):
        chrome_options = webdriver.ChromeOptions()
        chrome_options.add_argument('disable-notifications')
        chrome_options.add_experimental_option('excludeSwitches', ['enable-logging'])
        chrome_options.set_capability("goog:loggingPrefs", {"performance": "ALL"})
    
        return chrome_options

    def set_procedure(self, procedure):
        self.procedure = procedure
        self.build()

    def build(self):
        self._inject_driver(self.procedure)

    def _inject_driver(self, procedure):
        if isinstance(procedure, Iterated):
            self._inject_driver(procedure.action)
        elif isinstance(procedure, Procedure):
            for subprocedure in procedure.actions.values():
                self._inject_driver(subprocedure)
        else:
            procedure.scraper = self

    def run_procedure(self):
        self.procedure.run()

    def exec_action(self, action, return_output=True):
        self._inject_driver(action)
        action.run()
        return action.output if return_output else action

    def open_page(self, url, timeout_sec=10, quit_on_failure=True):
        if url == self.driver.current_url:
            return
        self.driver.get_log("performance")
        self.driver.set_page_load_timeout(timeout_sec)
        error = None
        try:
            self.driver.get(url)
        except TimeoutException:
            error = TimeoutException(f"Page load timed out for URL: {url}")
        for log in self.driver.get_log("performance"):
            message = json.loads(log["message"])["message"]
            if message["method"] != "Network.responseReceived":
                continue
            params = message["params"]
            response = params["response"]
            if params.get("type") == "Document" and response["status"] == 429:
                error = Exception(f"Received 429 for URL: {response['url']}")
                break
        if error is not None:
            if quit_on_failure:
                self.driver.quit()
                raise error
            return

    def find_element(self, xpath):
        return self.driver.find_element(By.XPATH, xpath)

    def safe_find_element(self, xpath, timeout=10):
        WebDriverWait(self.driver, timeout).until(EC.presence_of_element_located((By.XPATH, xpath)))
        return self.find_element(xpath)
    
    def find_elements(self, xpath):
        return self.driver.find_elements(By.XPATH, xpath)
    
    def safe_find_elements(self, xpath, timeout=10):
        WebDriverWait(self.driver, timeout).until(EC.presence_of_element_located((By.XPATH, xpath)))
        return self.find_elements(xpath)
    
    def find_sub_element(self, parent, child_xpath):
        if type(parent) is str:
            parent = self.find_element(parent)
            child_xpath = child_xpath if child_xpath.startswith('//') else parent + child_xpath[1:]
        return parent.find_element(By.XPATH, child_xpath)
    
    def safe_find_sub_element(self, parent_xpath, child_xpath, timeout=10):
        absolute_path = child_xpath if not child_xpath.startswith('//') else parent_xpath + child_xpath[1:]
        WebDriverWait(self.driver, timeout).until(EC.presence_of_element_located((By.XPATH, absolute_path)))
        return self.find_sub_element(parent_xpath, absolute_path)
    
    def find_sub_elements(self, parent, child_xpath):
        if type(parent) is str:
            parent = self.find_elements(parent)
            child_xpath = child_xpath if child_xpath.startswith('//') else parent + child_xpath[1:]
        return parent.find_elements(By.XPATH, child_xpath)
    
    def safe_find_sub_elements(self, parent_xpath, child_xpath, timeout=10):
        absolute_path = child_xpath if not child_xpath.startswith('//') else parent_xpath + child_xpath[1:]
        WebDriverWait(self.driver, timeout).until(EC.presence_of_element_located((By.XPATH, absolute_path)))
        return self.find_sub_elements(parent_xpath, absolute_path)

    def scroll_window(self):
        self.driver.execute_script('window.scrollBy(0, window.innerHeight)')

    def scroll_element(self, element):
        self.driver.execute_script('arguments[0].scrollBy(0, arguments[0].scrollHeight)', element)

    def scroll_to_element(self, element):
        self.driver.execute_script('arguments[0].scrollIntoView(true);', element)