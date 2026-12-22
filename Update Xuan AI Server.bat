@echo off
title Update Xuan AI Server
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is needed first. Get the LTS version from https://nodejs.org, install it, then run this again.
  pause
  exit /b 1
)
node "server\setup.js" update
echo.
pause
