@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo ============================================
echo   SmartPulse - Kongsi pautan awam
echo ============================================
echo.
echo   [1/2] Memulakan pelayan (mod rangkaian)...
start "SmartPulse server" cmd /k node server.js --lan
timeout /t 3 >nul
echo   [2/2] Membuka terowong Cloudflare...
echo.
echo   Salin URL https://xxxx.trycloudflare.com yang muncul di bawah.
echo   URL ini hidup selagi tetingkap ini dibuka.
echo.
bin\cloudflared.exe tunnel --url http://localhost:4173
pause
