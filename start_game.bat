@echo off
echo ===========================================
echo   NEON RACER 3D - LAUNCHER
echo ===========================================
echo.
echo Attempting to start a local web server...
echo.
echo If successful, open your browser to: http://localhost:8000
echo.
echo [Trying Python 3]
python -m http.server 8000
if %ERRORLEVEL% EQU 0 goto end

echo.
echo [Trying Python 2]
python -m SimpleHTTPServer 8000
if %ERRORLEVEL% EQU 0 goto end

echo.
echo [Trying Node http-server]
call npx http-server . -p 8000
if %ERRORLEVEL% EQU 0 goto end

echo.
echo ERROR: Could not start a server.
echo Please install Python or Node.js.
echo.
pause
:end
