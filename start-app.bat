@echo off
title AccessBridge AI - Local Server
cd /d "%~dp0"

echo ================================================
echo   AccessBridge AI - Starting Local Web App...
echo ================================================
echo.

if not exist "node_modules" (
  echo Installing dependencies first...
  call npm install
)

if not exist "dist" (
  echo Building production bundle first...
  call npm run build
)

echo Starting local server and opening your browser...
echo.
echo Keep this window open while using AccessBridge AI.
echo Close this window or press Ctrl+C to stop the server.
echo.
call npx vite preview --host 127.0.0.1 --open
pause
