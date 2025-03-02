from .scrape_op import ScrapeOp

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
  