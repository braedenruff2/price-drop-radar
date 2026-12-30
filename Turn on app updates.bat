@echo off
setlocal EnableExtensions
title Price Drop Radar - app updates
cd /d "%~dp0"
echo.
echo   Price Drop Radar: phone app updates
echo   ===================================
echo   Puts this folder in a public GitHub repository (braedenruff2/price-drop-radar).
echo   GitHub Actions builds PriceDropRadar.apk automatically on every push, and the
echo   app on your phone updates itself (just like Loudbook and Wellness).
echo   Nothing personal goes to GitHub (.env, data/, reports/, keystores stay local).
echo.

where git >nul 2>nul
if errorlevel 1 (
  echo   Git isn't installed on this PC.
  pause
  exit /b 1
)

set "REPO="
if exist ".git\" for /f "usebackq delims=" %%u in (`git config --get remote.origin.url`) do set "REPO=%%u"
if defined REPO goto have_repo

echo   Step 1. On GitHub, make a new repository:
echo             name: price-drop-radar      visibility: Public
echo           Leave everything else as it is (no README), then click "Create repository".
start "" "https://github.com/new?name=price-drop-radar&visibility=public"
echo.
set /p "REPO=  Paste repository URL: "
if not defined REPO ( echo   No address given. & pause & exit /b 1 )
set "REPO=%REPO:"=%"
set "REPO=%REPO: =%"
if /i "%REPO:~-4%"==".git" set "REPO=%REPO:~0,-4%"
if /i "%REPO:~-1%"=="/" set "REPO=%REPO:~0,-1%"

if not exist ".git\" (
  git init -q
  git checkout -q -B main
)
git remote remove origin >nul 2>nul
git remote add origin "%REPO%.git"

:have_repo
echo   Uploading to %REPO% ...
git add -A
git commit -q -m "Price Drop Radar" >nul 2>nul
git push -u origin main
if errorlevel 1 (
  echo   Push failed. Check GitHub sign-in and repository URL, then retry.
  pause
  exit /b 1
)

schtasks /create /f /tn "PriceDropRadar publish" /sc minute /mo 15 /tr "wscript.exe //B \"%~dp0tools\publish.vbs\"" >nul
echo.
echo   Done! GitHub Actions is building PriceDropRadar.apk now:
echo   %REPO%/actions
echo   Install the first APK on your phone from:
echo   %REPO%/releases/latest
echo.
start "" "%REPO%/actions"
pause
