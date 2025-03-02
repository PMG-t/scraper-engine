import types
import time
from copy import deepcopy

import pandas as pd

from selenium.webdriver import ActionChains
from selenium.webdriver.common.keys import Keys
from selenium.webdriver.common.by import By
from selenium.webdriver.support.ui import WebDriverWait
from selenium.webdriver.support import expected_conditions as EC

class ScrapeOp():

    scraper = None
    xpath = None
    target = None

    is_multiple = False
    is_safe = True

    def __init__(self, is_multiple=False, is_safe=True):
        self.is_multiple = is_multiple
        self.is_safe = is_safe
    
    def __call__(self, **kwds):
        if self.xpath != None:
            if not self._evaluate_xpath():
                self._log(f'opsss, {self.xpath}')
                return None
        return self.execute()
    
    def _log(self, message):
        if self.scraper.verbose:
            print(message)
    
    def _evaluate_xpath(self):
        if type(self.xpath) is str:
            return True
        elif type(self.xpath) is list: # select first existing
            return self._evaluate_xpath_list()       
        elif type(self.xpath) is set: # select first existing but optional
            return self._evaluate_xpath_set()
        
    def _evaluate_xpath_list(self):
        timeout = 10 if type(self.xpath[0]) is str else self.xpath[0]
        for xp in self.xpath:
            try:
                _ = self.scraper.safe_find_element(xp, timeout=timeout)
                self.xpath = xp
                return True
            except:
                pass
        if not (type(self.xpath) is str):
            raise Exception(f'Failed xpath_list evaluation on: {self.xpath}')
        return False

    def _evaluate_xpath_set(self):
        self.xpath = list(self.xpath)
        timeout = 10 if type(self.xpath[0]) is str else self.xpath[0]
        for xp in self.xpath:
            try:
                _ = self.scraper.safe_find_element(xp, timeout=timeout)
                self.xpath = xp
                return True
            except:
                pass
        return False
    
    def execute(self):
        if self.is_safe:
            self.target = self.scraper.safe_find_elements(self.xpath) if self.is_multiple else self.scraper.safe_find_element(self.xpath)
        else:
            try:
                self.target = self.scraper.find_elements(self.xpath) if self.is_multiple else self.scraper.find_element(self.xpath)
            except:
                self.target = None

class ClickOp(ScrapeOp):

    def __init__(self, is_safe=True):
        super().__init__(is_safe=is_safe)

    def execute(self):
        super().execute()
        if self.is_safe or (self.target != None and not self.is_safe):
            self.scraper.driver.execute_script("arguments[0].click();", self.target)
        return

class ReadOp(ScrapeOp):
    
    attribute = None

    def __init__(self, attribute=None, is_multiple=False, is_safe=True, default_value=None):
        super().__init__(is_multiple, is_safe)
        self.attribute = attribute
        self.default_value = default_value

    def execute(self):      
        super().execute()
        if self.is_safe or (self.target != None and not self.is_safe):
            if self.is_multiple:
                output = [el.get_attribute(self.attribute) if self.attribute != None else el.text for el in self.target]
            else:
                output = self.target.get_attribute(self.attribute) if self.attribute != None else self.target.text
            return output
        return self.default_value
    
    def execute_on_element(self, parent):
        if self.is_safe:
            self.target = self.scraper.safe_find_sub_elements(parent, self.xpath) if self.is_multiple else self.scraper.safe_find_sub_element(parent, self.xpath)
        else:
            try:
                self.target = self.scraper.find_sub_elements(parent, self.xpath) if self.is_multiple else self.scraper.find_sub_element(parent, self.xpath)
            except Exception as e:
                self.target = None      
        if self.is_safe or (self.target != None and not self.is_safe):
            if self.is_multiple:
                output = [el.get_attribute(self.attribute) if self.attribute != None else el.text for el in self.target]
            else:
                output = self.target.get_attribute(self.attribute) if self.attribute != None else self.target.text

            return output
        return
    
class PickOp(ScrapeOp):

    read_ops = []
    read_ops_names = []

    def __init__(self, read_ops, is_multiple=False):
        super().__init__(is_multiple)
        self.read_ops = []
        self.read_ops_names = []
        for rop_name, (rop, xpath) in read_ops.items():
            rop.xpath = xpath
            rop.is_safe = False
            self.read_ops_names.append(rop_name)
            self.read_ops.append(rop)

    def execute(self):      
        super().execute()
        output = [self._eval_on_element(element) for element in self.target] if self.is_multiple else self._eval_on_element(self.target)
        return output
    
    def _eval_on_element(self, element):
        output = {}
        for rop_name,original_rop in zip(self.read_ops_names, self.read_ops):
            rop = deepcopy(original_rop)
            rop.scraper = self.scraper
            rop.xpath = self._calc_relative_xpath(rop.xpath)
            rop_out = rop.execute_on_element(element) 
            output[rop_name] = rop_out 
        return output
    
    def _calc_relative_xpath(self, child_xpath):
        relative_xpath = f'./{child_xpath[len(self.xpath) : ]}'
        return relative_xpath

    
class WriteOp(ScrapeOp):
    
    content = None
    clear = True
    enter = False

    def __init__(self, content, clear=True, enter=False):
        super().__init__()
        self.content = content
        self.clear = clear
        self.enter = enter

    def execute(self):
        super().execute()
        self.content = self.content() if isinstance(self.content, types.FunctionType) else self.content
        if self.clear:
            self.target.clear()
        self.target.send_keys(self.content)
        if self.enter:
            self.target.send_keys(Keys.ENTER)
        return
    
class ScrollOp(ScrapeOp):

    scroll_times = 1

    def __init__(self, is_safe=True, scroll_times=1):
        super().__init__(is_multiple=False, is_safe=is_safe)
        self.scroll_times = scroll_times

    def execute(self):
        for scroll_iter in range(self.scroll_times): 
            if self.xpath != None:
                super().execute()
                if self.is_safe or (self.target != None and not self.is_safe):
                    self.scraper.scroll_element(self.target)
            else:
                self.scraper.scroll_window()
        return
    
class KeyOp(ScrapeOp):

    key = Keys.ENTER
    
    def __init__(self, key=None, is_safe=False):
        super().__init__(is_safe=is_safe)
        self.key = key if key != None else Keys.ENTER

    def execute(self):
        self.target = self.scraper.driver.switch_to.active_element
        if self.target == None:
            self.xpath = self.xpath if self.target!=None else '/html/body'
            super().execute()
        self.target.send_keys(self.key)
        return
    

class MoveOn(ScrapeOp):

    def __init__(self, is_multiple=False, is_safe=True, attempts=3):
        super().__init__(is_multiple, is_safe)
        self.attempts = attempts

    def execute(self):
        super().execute()
        if self.is_multiple:
            _ = [self.exec_move(t) for t in self.target]
        else:
            self.exec_move(self.target)

    def exec_move(self, target):
        for i in range(self.attempts):
            try:
                self.scraper.scroll_to_element(target)
                self.scraper.driver.execute_script(f'window.scrollBy(0,{-300})');
                WebDriverWait(self.scraper.driver, 5).until(EC.any_of(EC.element_to_be_clickable(target)))
                break
            except:
                pass
        action = ActionChains(self.scraper.driver)
        action.move_to_element(target)
        action.perform()


class ReadByAriaDescribedBy(ScrapeOp):

    def __init__(self, hover_xpath, pointer_xpath, is_multiple=False, is_safe=True):
        super().__init__(is_multiple, is_safe)
        self.hover_xpath = hover_xpath        
        self.pointer_xpath = pointer_xpath
        self.moveHoverOp = MoveOn(is_multiple=False, is_safe=is_safe)
        self.moveHoverOp.xpath = self.hover_xpath
        self.readPointerOp = ReadOp('aria-describedby', is_multiple=False, is_safe=is_safe)
        self.readPointerOp.xpath = self.pointer_xpath

    def execute(self):
        self.moveHoverOp.scraper = self.scraper
        self.readPointerOp.scraper = self.scraper
        if self.is_multiple:
            # WebDriverWait(self.scraper.driver, 5).until(EC.visibility_of_element_located((By.XPATH, self.hover_xpath)))
            
            hover_elements = self.scraper.safe_find_elements(self.hover_xpath) if self.is_safe else self.scraper.find_elements(self.hover_xpath)
            pointer_elements = self.scraper.safe_find_elements(self.pointer_xpath) if self.is_safe else self.scraper.find_elements(self.pointer_xpath)
            super()._log((len(hover_elements), len(pointer_elements)))
            contents = []
            for i,(h,p) in enumerate(zip(hover_elements, pointer_elements)):
                super()._log(i)
                self.moveHoverOp.exec_move(h)
                time.sleep(0.5)
                pointer = p.get_attribute('aria-describedby')
                contents.append(self.scraper.driver.find_element(By.ID, pointer).text)
            return contents
        else:
            self.moveHoverOp.execute()
            pointer = self.readPointerOp.execute()
            content = self.scraper.driver.find_element(By.ID, pointer).text
            return content   

    
class OutputOperations():
    
    make_df = lambda data, kwargs={}: pd.DataFrame(**{'data':data, **kwargs})
    write_df = lambda df, fn, kwargs={}: df.to_csv(**{'path_or_buf': fn, **kwargs}, index=False) if 'index' in kwargs else  df.to_csv(**{'path_or_buf': fn, **kwargs})
    make_write_df = lambda make_kwargs, write_kwargs: OutputOperations.write_df(OutputOperations.make_df(make_kwargs), write_kwargs)