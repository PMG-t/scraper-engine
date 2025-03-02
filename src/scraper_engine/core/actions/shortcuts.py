import time
import types
import uuid

from selenium.webdriver.common.keys import Keys

from .action import Action

from ..operations.read_op import ReadOp
from ..operations.write_op import WriteOp
from ..operations.click_op import ClickOp
from ..operations.scroll_op import ScrollOp
from ..operations.key_op import KeyOp
from ..operations.move_on_op import MoveOn



guid = lambda: uuid.uuid4().hex



def open_page(url, name=None):
    url = url() if isinstance(url, types.FunctionType) else url
    name = name if name != None else f'open_url_{url}'
    return Action(
        name = name,
        start = url, 
        target_xpath = None,
        op = None
    )
    
    
def read(xpath, name=None, attribute=None, is_multiple=False, is_safe=True, default_value=None):
    name = name if name != None else f'read_{guid()}'
    return Action(
        name = name,
        start = None,
        target_xpath = xpath,
        op = ReadOp(attribute=attribute, is_multiple=is_multiple, is_safe=is_safe, default_value=default_value)
    )    


def write(xpath, content, name=None, enter=False):
    name = name if name != None else f'write_{guid()}'
    return Action(
        name = name,
        start = None,
        target_xpath = xpath,
        op = WriteOp(content=content, enter=enter)
    )


def click(xpath, name=None, is_safe=True):
    name = name if name != None else f'click_{guid()}'
    return Action(
        name = name,
        start = None,
        target_xpath = xpath,
        op = ClickOp(is_safe)
    )
    
    
def scroll(xpath=None, name=None, is_safe=True, scroll_times=1):
    name = name if name != None else f'scroll_{guid()}'
    return Action(
        name = name,
        start = None,
        target_xpath = xpath,
        op = ScrollOp(is_safe, scroll_times)
    )


def wait(sleeptime, name=None):
    name = name if name != None else f'wait_{guid()}'
    return Action(
        name = name,
        start = None,
        target_xpath = None,
        op = lambda: time.sleep(sleeptime)
    )


def key(key, name=None, xpath=None):
    name = name if name != None else f'key_{guid()}'
    return Action(
        name = name,
        start = None,
        target_xpath = None,
        op = KeyOp(key=key)
    )
    

def move_on(xpath, name=None, is_multiple=False, is_safe=True):
    name = name if name != None else f'move_on_{guid()}'
    return Action(
        name = name,
        start = None,
        target_xpath = xpath,
        op = MoveOn(is_multiple=is_multiple, is_safe=is_safe)
    )