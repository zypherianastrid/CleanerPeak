@echo off
setlocal enabledelayedexpansion
cd /d "%~dp0"

echo ========================================================
echo   CleanerPeak 64-bit Windows Setup Installer Builder
echo ========================================================
echo.

where node >nul 2>nul
if errorlevel 1 (
    echo [ERROR] Node.js is not installed or not in PATH.
    goto :fail
)

where cargo >nul 2>nul
if errorlevel 1 (
    echo [ERROR] Rust / Cargo is not installed or not in PATH.
    goto :fail
)

where pnpm >nul 2>nul
if errorlevel 1 (
    echo [INFO] Enabling pnpm via corepack...
    corepack enable >nul 2>nul
)

echo [1/4] Ensuring 64-bit Windows Rust target (x86_64-pc-windows-msvc)...
rustup target add x86_64-pc-windows-msvc
if errorlevel 1 (
    echo [ERROR] Failed to verify Rust target x86_64-pc-windows-msvc.
    goto :fail
)

echo.
echo [2/4] Installing frontend dependencies...
if not exist "node_modules" (
    call pnpm install
    if errorlevel 1 goto :fail
) else (
    call pnpm install --offline >nul 2>nul
    if errorlevel 1 call pnpm install
    if errorlevel 1 goto :fail
)

echo.
echo [3/4] Building CleanerPeak frontend bundle...
call pnpm build
if errorlevel 1 (
    echo [ERROR] Frontend build failed.
    goto :fail
)

echo.
echo [4/4] Packaging 64-bit NSIS Setup (.exe) with CleanerPeak branding...
call pnpm tauri build --target x86_64-pc-windows-msvc --bundles nsis
if errorlevel 1 (
    echo [ERROR] Tauri NSIS installer build failed.
    goto :fail
)

set "OUT_DIR=%~dp0dist-installer"
if not exist "%OUT_DIR%" mkdir "%OUT_DIR%"

set "FOUND_EXE="
for %%F in ("%~dp0src-tauri\target\x86_64-pc-windows-msvc\release\bundle\nsis\*_x64-setup.exe" "%~dp0src-tauri\target\x86_64-pc-windows-msvc\release\bundle\nsis\*-setup.exe") do (
    if exist "%%~fF" set "FOUND_EXE=%%~fF"
)

if "%FOUND_EXE%"=="" (
    echo [WARN] Build completed, but setup EXE path was not found in expected nsis directory.
    goto :done
)

copy /Y "%FOUND_EXE%" "%OUT_DIR%\CleanerPeak-Setup-x64.exe" >nul
echo.
echo ========================================================
echo   SUCCESS! 64-bit CleanerPeak Installer Ready:
echo   - Original : %FOUND_EXE%
echo   - Copied to: %OUT_DIR%\CleanerPeak-Setup-x64.exe
echo ========================================================

:done
if /I not "%~1"=="--nopause" pause
exit /b 0

:fail
echo.
echo [FAILED] Build aborted with exit code 1.
if /I not "%~1"=="--nopause" pause
exit /b 1
