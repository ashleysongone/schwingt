@echo off
rem Start Schwingt and open it in the default browser.
cd /d "%~dp0"
if not exist node_modules (
  echo Installing dependencies, first run only...
  call npm install
)
rem Vite opens the browser itself once the server is listening, so the page never loads too early.
call npm run dev -- --open
