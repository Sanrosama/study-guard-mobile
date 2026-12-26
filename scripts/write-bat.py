# -*- coding: utf-8 -*-
# 重写启动 bat：GBK 编码 + CRLF 换行（Windows cmd 原生格式，杜绝乱码）
CONTENT = """@echo off
title 督学移动端 - 开发服务器
cd /d "%~dp0"

rem 确保 node 可用（用系统安装的 Node.js）
set "PATH=%PATH%;C:\\Program Files\\nodejs"
where node >nul 2>nul || (echo [错误] 没找到 Node.js，请先安装 Node.js & pause & exit /b 1)

rem 电脑开热点时自动用热点网卡 IP，手机必须连这个热点
set HOSTIP=
for /f "usebackq delims=" %%i in (`powershell -NoProfile -Command "(Get-NetIPAddress -AddressFamily IPv4 -IPAddress 192.168.137.* -ErrorAction SilentlyContinue | Select-Object -First 1).IPAddress"`) do set HOSTIP=%%i
if defined HOSTIP (
  echo [信息] 检测到电脑热点 IP: %HOSTIP% ，手机请连接本机热点
  set "REACT_NATIVE_PACKAGER_HOSTNAME=%HOSTIP%"
) else (
  echo [信息] 未检测到热点网卡，使用自动探测的局域网 IP
)

echo.
echo ============================================
echo   开发服务器启动中，这个窗口保持开着别关
echo   然后用手机 Expo Go 扫描下方二维码
echo ============================================
echo.
call npx.cmd expo start
pause
"""

content = CONTENT.replace("\n", "\r\n")
path = r"D:\workbuddy\storage\2026-09-28-21-21-55\study-guard-mobile\启动移动端.bat"
with open(path, "w", encoding="gbk", newline="") as f:
    f.write(content)

# 校验
raw = open(path, "rb").read()
assert b"\xef\xbb\xbf" not in raw, "BOM 不应存在"
assert b"\n" not in raw.replace(b"\r\n", b""), "必须全部是 CRLF"
print("written OK:", len(raw), "bytes, no BOM, all CRLF")
