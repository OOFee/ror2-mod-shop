@echo off
title Risk of Rain 2 mods
if not exist "%~dp0files\install.ps1" (
  echo.
  echo Unzip the folder first: right-click the zip, choose Extract All, then run this again.
  echo.
  pause
  exit /b 1
)
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0files\install.ps1"
echo.
pause
