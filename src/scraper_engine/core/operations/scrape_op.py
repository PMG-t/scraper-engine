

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
