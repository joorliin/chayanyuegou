@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"
where pwsh >nul 2>nul
if %errorlevel%==0 (
  pwsh -NoProfile -ExecutionPolicy Bypass -File "%~dp0tunnel.ps1" -SyncMiniProgram %*
) else (
  powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0tunnel.ps1" -SyncMiniProgram %*
)
echo.
pause
