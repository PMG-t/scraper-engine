import types
from selenium.webdriver.common.keys import Keys

from .scrape_op import ScrapeOp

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
