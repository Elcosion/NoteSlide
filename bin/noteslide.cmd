@echo off
setlocal DisableDelayedExpansion
"%~dp0..\NoteSlide.exe" --cli %*
exit /b %errorlevel%
