@echo off
cd /d "%~dp0.."
if not exist ".git\" exit /b 0
rem Never publish private details: stop here if the privacy check fails.
node --test tests\privacy.test.mjs > "%~dp0last-publish.txt" 2>&1
if errorlevel 1 exit /b 1
git add -A >nul 2>&1
git diff --cached --quiet
if errorlevel 1 git commit -q -m "Update %date% %time%" >nul 2>&1
git fetch -q origin > "%~dp0last-publish.txt" 2>&1
git merge -q --no-edit -X theirs origin/main >> "%~dp0last-publish.txt" 2>&1 || git merge --abort >nul 2>&1
git push -q origin main >> "%~dp0last-publish.txt" 2>&1
