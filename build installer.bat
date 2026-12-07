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

echo [1/3] Checking 64-bit Windows Rust target (x86_64-pc-windows-msvc)...
rustup target list --installed | findstr /I /C:"x86_64-pc-windows-msvc" >nul 2>nul
if errorlevel 1 (
    rustup target add x86_64-pc-windows-msvc
    if errorlevel 1 (
        echo [ERROR] Failed to verify Rust target x86_64-pc-windows-msvc.
        goto :fail
    )
) else (
    echo   Target x86_64-pc-windows-msvc already installed.
)

echo.
echo [2/3] Checking frontend dependencies...
if not exist "node_modules\.pnpm" (
    call pnpm install
    if errorlevel 1 goto :fail
) else (
    echo   node_modules already present, skipping install.
)

echo.
echo [3/3] Building frontend and packaging 64-bit NSIS Setup (.exe)...
set "CARGO_INCREMENTAL=1"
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
