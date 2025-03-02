import types
from .procedure import Procedure

class Iterated(Procedure):

    action = None
    current_iteration = 0
    current_action = None
    iter_args = None

    store_iter_actions = True

    out_op = None

    def __init__(self, action, times, iter_args=None, store_iter_actions=True, out_op=None):
        super().__init__(action.name, [])
        self.action = action
        self.times = times
        self.iter_args = iter_args
        self.store_iter_actions = store_iter_actions
        self.out_op = out_op

    def __getitem__(self, __key):
        return self.actions[__key]    
    def __setitem__(self, __key, __value):
        self.actions[__key] = __value

    def run(self):
        iter_cond_type = self._compute_times()
        self._compute_iter_args()
        if iter_cond_type is int:
            for it in range(self.times):
                self._run_iteration(it)
        elif iter_cond_type is bool:
            it = 0
            while(self.times()):
                self._run_iteration(it)
                it += 1
        self._compute_output()

    def _run_iteration(self, iteration_number):
        self.current_iteration = iteration_number
        self._evaluate_current_action()
        self.current_action.run()    

    def _evaluate_current_action(self):
        self.current_action = self.action.clone()
        self.current_action.name = f'{self.action.name}_{self.current_iteration}'
        self._set_current_iter_args()
        if self.store_iter_actions:
            self.actions[self.current_action.name] = self.current_action

    def _compute_times(self):
        times = self.times
        if isinstance(times, types.FunctionType):
            times = times()
        if type(times) is int:
            self.times = times
        return type(times)

    def _compute_iter_args(self):
        if isinstance(self.iter_args, types.FunctionType):
            self.iter_args = self.iter_args()

    def _set_current_iter_args(self):
        if self.iter_args != None:
           self.current_action.add_arg(self.iter_args[self.current_iteration])

    def _compute_output(self):
        output = []
        for action_name, action in self.actions.items():
            if isinstance(action, Iterated):
                action._compute_output()
            output.append(action.output)
        self.output = self.out_op(output) if self.out_op != None else output
        

    def clone(self):
        return Iterated(self.action.clone(), self.times)