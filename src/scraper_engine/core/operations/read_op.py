from .scrape_op import ScrapeOp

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
  