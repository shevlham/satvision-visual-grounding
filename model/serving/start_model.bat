@echo off
setlocal
title SatVision - start model

set "LLAMA_DIR=C:\llama\models"
set "PORT=9931"
set "ALIAS=dior"

echo ==============================================
echo  SatVision - jalankan model + Tailscale Funnel
echo ==============================================
echo.

rem --- API key: dari variabel LLAMA_API_KEY kalau sudah ada, kalau tidak ditanya sekali.
rem --- Key TIDAK ditulis ke file ini dan TIDAK muncul di command line.
if "%LLAMA_API_KEY%"=="" (
  set /p "LLAMA_API_KEY=Masukkan API key model (harus sama dengan yang dipakai di server Azure): "
)
if "%LLAMA_API_KEY%"=="" (
  echo API key kosong. Dibatalkan.
  pause
  exit /b 1
)

rem --- cek file model
if not exist "%LLAMA_DIR%\gemma-4-12b-it-Q4_K_M.gguf" (
  echo File model tidak ditemukan di %LLAMA_DIR%
  pause
  exit /b 1
)

rem --- 1) llama-server di jendela terpisah (key diteruskan lewat environment LLAMA_API_KEY)
echo [1/2] Menjalankan llama-server di port %PORT% ...
start "llama-server (jangan ditutup)" cmd /k llama-server ^
  -m "%LLAMA_DIR%\gemma-4-12b-it-Q4_K_M.gguf" ^
  --mmproj "%LLAMA_DIR%\mmproj-gemma-4-12b-it-bf16.gguf" ^
  --lora "%LLAMA_DIR%\adapter-gemma4-dior.gguf" ^
  --alias %ALIAS% --host 127.0.0.1 --port %PORT% ^
  -ngl 99 -c 8192 --jinja

rem --- 2) Tailscale Funnel
echo [2/2] Mengaktifkan Tailscale Funnel ...
tailscale funnel --bg %PORT%
echo.
tailscale funnel status
echo.

echo ----------------------------------------------
echo  Tunggu sampai jendela llama-server menulis:
echo     "server is listening on http://127.0.0.1:%PORT%"
echo  Model baru siap setelah itu (loading bisa 1-2 menit).
echo  Jangan tutup jendela llama-server selama web dipakai.
echo  Matikan Funnel: tailscale funnel --https=443 off
echo ----------------------------------------------
pause
