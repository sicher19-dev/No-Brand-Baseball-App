@echo off
title No Brand Live Pen
cd /d "%~dp0"
set "PY="
where py >nul 2>nul && set "PY=py -3"
if not defined PY where python >nul 2>nul && set "PY=python"
if not defined PY (
  echo Python was not found on this computer.
  echo Install Python 3 from the Microsoft Store or python.org, then run this again.
  pause
  exit /b 1
)
%PY% -m nb_live
if not errorlevel 1 exit /b 0
echo.
echo Live Pen stopped. If there is an error above, send Brian a screenshot of this window.
pause
