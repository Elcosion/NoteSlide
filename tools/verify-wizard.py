"""Check visible controls in the launched wizard only. Cancel before installation."""
import ctypes as c, ctypes.wintypes as w, subprocess as sp, time, json, pathlib
import os, tempfile
root = pathlib.Path('output/v4.0')
root.mkdir(exist_ok=True, parents=True)
home = tempfile.mkdtemp(prefix='wizard-', dir=str(root.resolve()))
env = {**os.environ, **dict.fromkeys(['LOCALAPPDATA','APPDATA','TMP','TEMP','USERPROFILE'],home)}
u=c.windll.user32
proc=sp.Popen(['release/NoteSlide-Setup-4.0.0-x64.exe'],env=env, creationflags=sp.CREATE_NO_WINDOW)
cb=c.WINFUNCTYPE(w.BOOL,w.HWND,w.LPARAM)
def children(parent=None):
 out=[]
 func=cb(lambda h,_:out.append(h) or True)
 if parent:u.EnumChildWindows(parent,func,0)
 else:u.EnumWindows(func,0)
 return out
def owned(h):
 n=w.DWORD()
 u.GetWindowThreadProcessId(h,c.byref(n))
 return n.value==proc.pid and u.IsWindowVisible(h)
def text(h):
 buf=c.create_unicode_buffer(400)
 u.SendMessageW(h,13,400,buf)
 return buf.value
for i in range(240):
 time.sleep(.08)
 handles=[h for h in children() if owned(h)]
 for h in handles:
  labels=[text(ch) for ch in children(h) if owned(ch)]
  if not any('更改安装目录' in x for x in labels):continue
  check=next(ch for ch in children(h) if owned(ch) and 'PATH' in text(ch))
  enabled=u.SendMessageW(check,240,0,0)
  assert owned(h)
  u.PostMessageW(h,273,2,0)
  code=proc.wait(timeout=10)
  assert enabled==1
  assert any('创建桌面快捷方式' in x for x in labels)
  assert any('.noteslide' in x and '.nstpl' in x for x in labels)
  print('setup wizard controls verified; cancelled',code)
  pathlib.Path('output/v4.0/wizard.json').write_text(json.dumps(dict(options=True,pathDefault=enabled,exitCode=code)))
  raise SystemExit()
raise RuntimeError('installer wizard unavailable')
