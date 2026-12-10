@echo off
setlocal
where.exe git.exe >nul 2>&1
if errorlevel 1 (
    echo Git for Windows is required: https://git-scm.com/download/win
    pause
    exit /b 1
)
if not exist "%~dp0.git" (
    echo Run this file inside the KOTO folder cloned from GitHub.
    pause
    exit /b 1
)
git.exe -C "%~dp0." pull --no-rebase --ff-only
if errorlevel 1 (
    echo KOTO update failed. See the Git message above.
    pause
    exit /b 1
)
echo KOTO is up to date. Reload the extension at chrome://extensions.
pause
exit /b 0
