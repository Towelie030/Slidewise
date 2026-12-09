@echo off
chcp 65001 >nul
setlocal
set "H=%LOCALAPPDATA%\Referenz-Helfer"
if not exist "%H%" mkdir "%H%"
where py >nul 2>nul || (echo Python fehlt, installiere... & winget install -e --id Python.Python.3.12 --accept-source-agreements --accept-package-agreements & echo Bitte dieses Fenster schliessen und die Datei neu starten. & pause & exit /b)
if not exist "%H%\venv\Scripts\python.exe" (
  echo Erste Einrichtung, das dauert etwa eine Minute...
  py -3 -m venv "%H%\venv" || (pause & exit /b)
  "%H%\venv\Scripts\python.exe" -m pip install -q -U pip yt-dlp playwright imageio-ffmpeg || (pause & exit /b)
)
"%H%\venv\Scripts\python.exe" -m pip install -q -U "yt-dlp[default]" >nul 2>nul
where deno >nul 2>nul || (echo Installiere Deno ^(YouTube braucht es zum Entschluesseln^)... & winget install -e --id DenoLand.Deno --accept-source-agreements --accept-package-agreements & echo Bitte dieses Fenster schliessen und die Datei neu starten. & pause & exit /b)
if not exist "%~dp0referenz-helfer.py" (echo referenz-helfer.py muss im selben Ordner liegen. & pause & exit /b)
"%H%\venv\Scripts\python.exe" "%~dp0referenz-helfer.py" %*
pause
