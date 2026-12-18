@echo off
rem soundLAB Helix Link: lets soundLAB's Helix tab read and control the Helix Stadium.
rem Keep this window open while you use the Helix tab. Close it to stop.
title soundLAB Helix Link
cd /d "%~dp0"
set "NODE=%~dp0node\node.exe"
if not exist "%NODE%" set "NODE=%LOCALAPPDATA%\soundLAB\node\node.exe"
if not exist "%NODE%" set "NODE=node"
echo soundLAB Helix Link - looking for the Helix on its USB cable, then on Wi-Fi...
echo Keep this window open. Open soundLAB, Gear, Helix.
echo.
"%NODE%" "%~dp0helix-bridge.js" %*
echo.
echo Helix Link stopped.
pause
