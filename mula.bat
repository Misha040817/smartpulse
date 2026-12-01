@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo ============================================
echo   SmartPulse - Generate. Predict. Audit.
echo ============================================
echo.
echo   Memulakan pelayan dan membuka pelayar...
echo.
start "SmartPulse server" cmd /k node server.js
timeout /t 3 >nul
start "" http://localhost:4173
echo.
echo   Untuk hentikan: tutup tetingkap "SmartPulse server".
timeout /t 5 >nul
