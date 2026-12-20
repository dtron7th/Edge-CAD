@echo off
rem Edge CAD one-time setup: moves the build file into place and sets the GitHub secrets. See scripts\set-github-secrets.ps1
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\set-github-secrets.ps1"
echo.
pause
