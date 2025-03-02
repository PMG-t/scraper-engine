from selenium.webdriver.common.keys import Keys

from .scrape_op import ScrapeOp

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
 