import ctypes, os
from ctypes import POINTER, byref, c_void_p, c_wchar_p

def guid_bytes(s):
    s = s.strip("{}"); p = s.split("-")
    return bytes.fromhex(p[0][6:8]+p[0][4:6]+p[0][2:4]+p[0][0:2] + p[1][2:4]+p[1][0:2] + p[2][2:4]+p[2][0:2] + p[3] + p[4])

CLSID = (ctypes.c_ubyte*16).from_buffer_copy(guid_bytes("00021401-0000-0000-C000-000000000046"))
IIDSL = (ctypes.c_ubyte*16).from_buffer_copy(guid_bytes("000214F9-0000-0000-C000-000000000046"))
IIDPF = (ctypes.c_ubyte*16).from_buffer_copy(guid_bytes("0000010B-0000-0000-C000-000000000046"))

ole32 = ctypes.windll.ole32
ole32.CoInitialize(None)
pp = c_void_p()
assert ole32.CoCreateInstance(CLSID, None, 1, IIDSL, byref(pp)) == 0

vt = ctypes.cast(ctypes.cast(pp, POINTER(c_void_p)).contents.value, POINTER(c_void_p))
def fn(i, *args):
    return ctypes.WINFUNCTYPE(ctypes.c_long, c_void_p, *args)(vt[i])

SetPath         = fn(20, c_wchar_p)
SetArguments    = fn(11, c_wchar_p)
SetWorkingDir   = fn(9,  c_wchar_p)
SetIconLocation = fn(17, c_wchar_p, ctypes.c_int)
SetDescription  = fn(7,  c_wchar_p)
QueryInterface  = fn(0,  POINTER(ctypes.c_ubyte), POINTER(c_void_p))
Release         = fn(2)

PROJ = r"D:\workbuddy\storage\2026-09-28-21-21-55\study-guard-mobile"
BAT  = os.path.join(PROJ, "启动移动端.bat")
ICON = r"D:\workbuddy\storage\2026-09-28-21-21-55\study-guard\public\icon.ico"
LNK  = os.path.join(os.environ["USERPROFILE"], "Desktop", "督学移动端.lnk")

assert SetPath(pp, BAT) == 0
assert SetWorkingDir(pp, PROJ) == 0
assert SetIconLocation(pp, ICON, 0) == 0
SetDescription(pp, "督学 Study Guard 移动端开发服务器")

pf = c_void_p()
assert QueryInterface(pp, IIDPF, byref(pf)) == 0
vtpf = ctypes.cast(ctypes.cast(pf, POINTER(c_void_p)).contents.value, POINTER(c_void_p))
Save = ctypes.WINFUNCTYPE(ctypes.c_long, c_void_p, c_wchar_p, ctypes.c_int)(vtpf[6])
assert Save(pf, LNK, 1) == 0

ctypes.WINFUNCTYPE(ctypes.c_long, c_void_p)(vtpf[2])(pf)
Release(pp)
print("created:", os.path.exists(LNK))
