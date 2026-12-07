@echo off
title MiroFish
cd /d "%~dp0MiroFish"
start "" cmd /c "timeout /t 20 >nul && start http://localhost:3000"
npm run dev
pause
