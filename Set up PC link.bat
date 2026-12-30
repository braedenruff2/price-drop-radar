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

rem Add Windows Firewall rules for home Wi-Fi + Tailscale (ports 8790 TCP / 8791 UDP)
powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$have = Get-NetFirewallRule -DisplayName 'Price Drop Radar PC link' -ErrorAction SilentlyContinue; " ^
  "if (-not $have) { " ^
  "  Write-Host '  Allowing phone through Windows Firewall (Private + Tailscale, ports 8790/8791)...'; " ^
  "  $cmd = \"New-NetFirewallRule -DisplayName 'Price Drop Radar PC link' -Direction Inbound -Protocol TCP -LocalPort 8790 -Profile Private -Action Allow | Out-Null; New-NetFirewallRule -DisplayName 'Price Drop Radar PC link (Tailscale)' -Direction Inbound -Protocol TCP -LocalPort 8790 -Profile Any -RemoteAddress 100.64.0.0/10 -Action Allow | Out-Null; New-NetFirewallRule -DisplayName 'Price Drop Radar PC link (discovery)' -Direction Inbound -Protocol UDP -LocalPort 8791 -Profile Private -Action Allow | Out-Null\"; " ^
  "  try { Start-Process powershell -Verb RunAs -Wait -WindowStyle Hidden -ArgumentList ('-NoProfile -Command \"' + $cmd + '\"') } catch { Write-Host '  Firewall skipped (run as admin once if your phone cannot connect).' } " ^
  "} else { Write-Host '  Firewall is already set.' }"

rem Add background Startup launcher so PC Link starts automatically on homelab sign-in
powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$startup = [Environment]::GetFolderPath('Startup'); " ^
  "$vbs = Join-Path $startup 'Price Drop Radar PC link.vbs'; " ^
  "$target = Join-Path '%~dp0' 'pc\run-pc.vbs'; " ^
  "$line = 'CreateObject(\"WScript.Shell\").Run \"wscript.exe //B \"\"' + $target + '\"\"\", 0, False'; " ^
  "Set-Content -Encoding ASCII $vbs $line; " ^
  "Write-Host '  Added Price Drop Radar PC link to Windows Startup.'"

rem Start PC Link detached so it keeps running after this window closes
wscript.exe //B "%~dp0pc\run-pc.vbs"
timeout /t 2 /nobreak >nul
echo.
node "%~dp0pc\pdr_pc.mjs" pair
pause
