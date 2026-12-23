"""Drive only the native file-name control of the dedicated portable test PID."""
from ctypes import windll, WINFUNCTYPE, byref, create_unicode_buffer
from ctypes.wintypes import HWND, LPARAM, DWORD, BOOL
from pathlib import Path
import sys, time
pid, out = int(sys.argv[1]), Path(sys.argv[2]).resolve()
root = Path('output/v5.0').resolve()
assert root in out.parents and out.suffix in ('.noteslide', '.nstpl', '.pdf', '.pptx') and not out.exists()
user = windll.user32
EnumProc = WINFUNCTYPE(BOOL, HWND, LPARAM)

def descendants(w):
    result = []
    cb = EnumProc(lambda h, _: result.append(h) or True)
    if w:
        user.EnumChildWindows(w, cb, 0)
    else:
        user.EnumWindows(cb, 0)
    return result

def kind(w):
    buf = create_unicode_buffer(200)
    user.GetClassNameW(w, buf, 200)
    return buf.value

def owned(w):
    n = DWORD()
    user.GetWindowThreadProcessId(w, byref(n))
    return n.value == pid and user.IsWindowVisible(w)

for _ in range(250):
    time.sleep(.08)
    dialogs = [h for h in descendants(None) if owned(h) and kind(h) == '#32770']
    if len(dialogs) != 1:
        continue
    hwnd = dialogs[0]
    edits = [h for h in descendants(hwnd) if owned(h) and kind(h)=='Edit' and user.GetDlgCtrlID(h) in (1001, 1152)]
    if len(edits) != 1:
        continue
    time.sleep(.35)
    edit = edits[0]
    assert owned(edit) and owned(hwnd)
    assert user.SendMessageW(edit, 12, 0, str(out))
    buf = create_unicode_buffer(1024)
    user.SendMessageW(edit, 13, 1024, buf)
    assert buf.value == str(out)
    assert user.PostMessageW(hwnd, 273, 1, 0)
    break
else:
    raise RuntimeError('Native dialog not found for isolated PID '+str(pid))
