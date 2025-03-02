import types
from copy import deepcopy
from ..operations.scrape_op import ScrapeOp

class Action():

    name = None 
    start = None,
    target_xpath = None
    op = None
    args = None

    output = None
    out_op = None

    scraper = None

    def __init__(self, name, start, target_xpath, op, args=None, out_op=None):
        self.name = name
        self.start = start
        self.target_xpath = target_xpath
        self.op = op
        self.args = args
        self.out_op = out_op

    def __repr__(self):
        return self.__str__()
    def __str__(self):
        return f"""
            name: {self.name},
            start: {self.start},
            target: {self.target_xpath},
            op: {self.op}
        """
    
    def _log(self, message):
        if self.scraper.verbose:
            print(message)

    def run(self):
        self._log(f'run action: {self.name}')
        self._start_action()
        self._eval_target_path()
        self._exec_op()
        self._compute_output()

    def _start_action(self):
        if self.start != None:
            self._eval_start()
            self.scraper.open_page(self.start)

    def _eval_start(self):
        if isinstance(self.start, types.FunctionType):
            self.start = self.start(**self.args) if self.args != None else self.start()

    def _eval_target_path(self):
        if self.target_xpath != None:
            if isinstance(self.target_xpath, types.FunctionType):
                self.target_xpath = self.target_xpath(**self.args) if self.args != None else self.target_xpath()

    def _exec_op(self):
        if self.op != None:
            self._compute_args()
            self._build_op()
            self.output = self.op(**self.args) if self.args != None else self.op()
    
    def _compute_output(self):
        if self.out_op != None:
            self.output = self.out_op(self.output)

    def add_arg(self, kwargs):
        if self.args != None:
            personal_args = deepcopy(self.args)
            # self.args = lambda: [arg, personal_args() if isinstance(personal_args, types.FunctionType) else personal_args]
            self.args = lambda: {**kwargs, **(personal_args() if isinstance(personal_args, types.FunctionType) else personal_args)}
        else:
            self.args = kwargs

    def _compute_args(self):
        if isinstance(self.args, types.FunctionType):
            self.args = self.args()
        
    def _build_op(self):
        if isinstance(self.op, ScrapeOp):
            self.op.scraper = self.scraper
            self.op.xpath = self.target_xpath

    def clone(self):
        cloned = Action(self.name, self.start, self.target_xpath, self.op, self.args, self.out_op)
        cloned.scraper = self.scraper
        return cloned