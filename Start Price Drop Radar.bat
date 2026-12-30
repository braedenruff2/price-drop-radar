@echo off
title Price Drop Radar
cd /d "%~dp0"
start "" /B node "%~dp0pc\pdr_pc.mjs" serve
timeout /t 2 /nobreak >nul
start "" "http://127.0.0.1:3456"
