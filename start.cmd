@echo off
cd /d "%~dp0"
if not exist "release\NoteSlide-win32-x64-3.2.0\NoteSlide.exe" (
  node package.mjs
  if errorlevel 1 exit /b 1
)
start "" "release\NoteSlide-win32-x64-3.2.0\NoteSlide.exe" %*
