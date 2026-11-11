@echo off
REM Empaqueta Genealogik.exe portable. Requiere antes: cd web ^&^& npm run build
cd /d "%~dp0"
..\.venv\Scripts\pyinstaller.exe --noconfirm --onefile --name Genealogik ^
  --add-data "..\web\dist;web_dist" ^
  --add-data "export_assets;export_assets" ^
  --hidden-import uvicorn.logging ^
  --hidden-import uvicorn.loops ^
  --hidden-import uvicorn.loops.auto ^
  --hidden-import uvicorn.protocols ^
  --hidden-import uvicorn.protocols.http ^
  --hidden-import uvicorn.protocols.http.auto ^
  --hidden-import uvicorn.protocols.http.h11_impl ^
  --hidden-import uvicorn.protocols.websockets ^
  --hidden-import uvicorn.protocols.websockets.auto ^
  --hidden-import uvicorn.lifespan ^
  --hidden-import uvicorn.lifespan.on ^
  main.py
echo.
echo Exe en: %~dp0dist\Genealogik.exe
pause
