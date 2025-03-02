from .scrape_op import ScrapeOp

class ClickOp(ScrapeOp):

    def __init__(self, is_safe=True):
        super().__init__(is_safe=is_safe)

    def execute(self):
        super().execute()
        if self.is_safe or (self.target != None and not self.is_safe):
            self.scraper.driver.execute_script("arguments[0].click();", self.target)
        return
