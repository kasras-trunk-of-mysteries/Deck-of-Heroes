@echo off
REM Character Builder launcher for Windows. Needs Git and Python 3 on PATH.
REM   run.bat            start (downloads 5etools data on first run)
REM   run.bat update     pull newest 5etools data, then start
setlocal
set HERE=%~dp0
set DATA=%HERE%5etools-src
set PORT=5050

where git >nul 2>nul || (echo Please install Git for Windows first. & exit /b 1)
where python >nul 2>nul || (echo Please install Python 3 first. & exit /b 1)

if not exist "%DATA%\.git" (
	echo First run: downloading the 5etools data, images and audio skipped...
	git clone --depth 1 --filter=blob:none --no-checkout https://github.com/5etools-mirror-3/5etools-src.git "%DATA%"
	git -C "%DATA%" sparse-checkout set --no-cone "/*" "!/audio/" "!/img/"
	git -C "%DATA%" checkout
) else if /i "%1"=="update" (
	git -C "%DATA%" fetch --depth 1 origin
	git -C "%DATA%" reset --hard FETCH_HEAD
)

REM Windows symlinks need admin rights, so copy the app into the data folder instead.
copy /y "%HERE%charbuilder.html" "%DATA%\charbuilder.html" >nul
robocopy "%HERE%charbuilder" "%DATA%\charbuilder" /mir /nfl /ndl /njh /njs >nul
if not exist "%DATA%\homebrew" mkdir "%DATA%\homebrew"
if not exist "%DATA%\homebrew\index.json" echo {}> "%DATA%\homebrew\index.json"
if not exist "%DATA%\prerelease" mkdir "%DATA%\prerelease"
if not exist "%DATA%\prerelease\index.json" echo {}> "%DATA%\prerelease\index.json"

echo Character Builder: http://127.0.0.1:%PORT%/charbuilder.html
start "" "http://127.0.0.1:%PORT%/charbuilder.html"
python -m http.server %PORT% --bind 127.0.0.1 --directory "%DATA%"
