# From dict to object
import json

class Object():
    def __init__(self):
        pass
        
    def from_json(self, json_path):
        config = json.loads(open(json_path).read())
        self.from_dict(config)
        
    def from_dict(self, config_dict):
        self.config = config_dict
        self.setup()
        
    def setup(self):
        for k,v in self.config.items():
            if type(k) is str:
                k = k.replace('-', '_').replace(' ', '_')
                if type(v) is dict:
                    obj = Object()
                    obj.from_dict(v)
                    setattr(self, k, obj)
                else:
                    setattr(self, k, v)
            else:
                raise ValueError('Key must be a string')