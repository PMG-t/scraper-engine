from selenium.webdriver import ActionChains
from selenium.webdriver.support.ui import WebDriverWait
from selenium.webdriver.support import expected_conditions as EC

from .scrape_op import ScrapeOp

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
