"""Identify a stalled native DLL import without modifying the shared environment."""
import faulthandler
import sys

def trace(frame, event, arg):
    if event == 'line' and frame.f_code.co_filename.replace('\\','/').endswith('/torch/__init__.py') and frame.f_lineno == 257:
        print('Loading DLL:', frame.f_locals.get('dll'), flush=True)
    return trace

faulthandler.dump_traceback_later(25)
sys.settrace(trace)
import torch
sys.settrace(None)
faulthandler.cancel_dump_traceback_later()
print('Torch imported:', torch.__version__, flush=True)
