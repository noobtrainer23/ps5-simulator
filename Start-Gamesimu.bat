@echo off
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is required to run this local snapshot.
  echo Install Node.js, then double-click this file again.
  pause
  exit /b 1
)
curl.exe -fsS http://127.0.0.1:4173/ -o NUL >nul 2>nul
if not errorlevel 1 (
  echo Gamesimu is already running at http://127.0.0.1:4173/
  echo Opening the existing session instead of starting a second server.
  start "" "http://127.0.0.1:4173/"
  pause
  exit /b 0
)
node server.mjs
pause
