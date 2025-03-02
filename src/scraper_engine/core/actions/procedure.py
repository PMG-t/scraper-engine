import types
from copy import deepcopy

class Procedure(dict):

    name = None
    actions = None
    args = None
    
    output = None
    out_op = None

    def __init__(self, name, action_list, args=None, out_op=None):
        self.name = name
        self.actions = {action.name: action for action in action_list}
        self.args = args
        self.out_op = out_op

    def __repr__(self):
        return self.__str__()
    def __str__(self):
        return f"""
            name: {self.name},
            actions: {self.actions}
        """

    def __getitem__(self, __key):
        return self.actions[__key]
    
    def __setitem__(self, __key, __value):
        self.actions[__key] = __value

    def add_action(self, action):
        self.actions[action.name] = action
        return self

    def action_list(self):
        return [action for action in self.actions.values()]
    
    def run(self):
        self._compute_args()
        for action_index, action in enumerate(self.action_list()):
            action.run()
        self._compute_output()

    def add_arg(self, kwargs):
        if self.args != None:
            personal_args = deepcopy(self.args)
            self.args = lambda: {**kwargs, **(personal_args() if isinstance(personal_args, types.FunctionType) else personal_args)}
        else:
            self.args = kwargs

    def _compute_args(self):
        if isinstance(self.args, types.FunctionType):
            self.args = self.args()        
        for action_index, action in enumerate(self.action_list()):
            action.add_arg(self.args)

    def _compute_output(self):
        output = {}
        for action_name, action in self.actions.items():
            if isinstance(action, Procedure):
                action._compute_output()
            output[action_name] = action.output
        self.output = self.out_op(output) if self.out_op != None else output

    def clone(self):
        cloned = Procedure(self.name, [subprocedure.clone() for subprocedure in self.action_list()], self.args, self.out_op)
        cloned.output = self.output
        return cloned