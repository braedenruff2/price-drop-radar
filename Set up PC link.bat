@echo off
setlocal
title Price Drop Radar - PC Link Setup
cd /d "%~dp0"
echo.
echo   Price Drop Radar PC Link
echo   ========================
echo   Links your phone app directly to Claude Code and Antigravity Gemini on this PC,
echo   syncs your 5-year price history and "Note for autopilot" notes to Google Drive,
echo   and serves phone updates over your home network or Tailscale.
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo   Node.js was not found. Install Node.js 20+ and try again.
  pause
  exit /b 1
)

rem Add Windows Firewall rules for home/Tailscale private networks (ports 8790 TCP / 8791 UDP)
powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$have = Get-NetFirewallRule -DisplayName 'Price Drop Radar PC link' -ErrorAction SilentlyContinue; " ^
  "if (-not $have) { " ^
  "  Write-Host '  Allowing phone through Windows Firewall (Private networks, ports 8790/8791)...'; " ^
  "  $cmd = \"New-NetFirewallRule -DisplayName 'Price Drop Radar PC link' -Direction Inbound -Protocol TCP -LocalPort 8790 -Profile Private -Action Allow | Out-Null; New-NetFirewallRule -DisplayName 'Price Drop Radar PC link (discovery)' -Direction Inbound -Protocol UDP -LocalPort 8791 -Profile Private -Action Allow | Out-Null\"; " ^
  "  try { Start-Process powershell -Verb RunAs -Wait -WindowStyle Hidden -ArgumentList ('-NoProfile -Command \"' + $cmd + '\"') } catch { Write-Host '  Firewall skipped (allow Private networks if prompted).' } " ^
  "} else { Write-Host '  Firewall is already set.' }"

rem Add background Startup launcher so PC Link starts automatically on homelab sign-in
powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$startup = [Environment]::GetFolderPath('Startup'); " ^
  "$vbs = Join-Path $startup 'Price Drop Radar PC link.vbs'; " ^
  "$target = Join-Path '%~dp0' 'pc\pdr_pc.mjs'; " ^
  "$line = 'CreateObject(\"WScript.Shell\").Run \"node \"\"' + $target + '\"\" serve\", 0, False'; " ^
  "Set-Content -Encoding ASCII $vbs $line; " ^
  "Write-Host '  Added Price Drop Radar PC link to Windows Startup.'"

rem Start PC Link in background now
start "" /B node "%~dp0pc\pdr_pc.mjs" serve
timeout /t 2 /nobreak >nul
echo.
node "%~dp0pc\pdr_pc.mjs" pair
pause
