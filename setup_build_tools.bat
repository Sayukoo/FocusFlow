@echo off
title Instalacja narzedzi C++ dla FocusFlow
echo ========================================================
echo FocusFlow - Instalacja Visual Studio C++ Build Tools
echo ========================================================
echo.

net session >nul 2>&1
if %errorlevel% neq 0 (
    echo Wymagane uprawnienia administratora.
    echo Otwieram monit UAC... Kliknij "Tak".
    powershell -NoProfile -ExecutionPolicy Bypass -Command "Start-Process -FilePath '%~f0' -Verb RunAs"
    exit /b
)

echo Uruchomiono z uprawnieniami administratora.
echo Pobieranie i instalacja kompilatora MSVC oraz Windows SDK...
echo To moze potrwac kilka minut w zaleznosci od lacza.
echo.

if not exist "%TEMP%\vs_BuildTools.exe" (
    echo Pobieranie instalatora vs_BuildTools.exe...
    powershell -NoProfile -Command "Invoke-WebRequest -Uri 'https://aka.ms/vs/17/release/vs_BuildTools.exe' -OutFile '%TEMP%\vs_BuildTools.exe'"
)

"%TEMP%\vs_BuildTools.exe" --passive --norestart --wait --nocache --add Microsoft.VisualStudio.Workload.VCTools --includeRecommended

echo.
echo ========================================================
echo Instalacja zakonczona! Kod wyjscia: %errorlevel%
echo ========================================================
echo Mozesz zamknac to okno.
pause
