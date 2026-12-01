@echo off
setlocal

set "SOURCE_DIR=%~dp0"
set "PACKAGE_DIR=%~dp0incident-alerter"
set "ZIP_PATH=%~dp0incident-alerter.zip"

if not exist "%PACKAGE_DIR%" mkdir "%PACKAGE_DIR%"
if errorlevel 1 (
  echo Failed to create the package folder.
  exit /b 1
)

for %%F in (manifest.json background.js popup.html popup.js icon16.png icon48.png icon128.png LICENSE) do (
  if not exist "%~dp0%%F" (
    echo Missing required file: %%F
    exit /b 1
  )
  copy /Y "%~dp0%%F" "%PACKAGE_DIR%\%%F" >nul
  if errorlevel 1 (
    echo Failed to copy %%F.
    exit /b 1
  )
)

powershell.exe -NoProfile -ExecutionPolicy Bypass -Command "$ErrorActionPreference = 'Stop'; try { $files = @('manifest.json', 'background.js', 'popup.html', 'popup.js', 'icon16.png', 'icon48.png', 'icon128.png', 'LICENSE') | ForEach-Object { Join-Path $env:SOURCE_DIR $_ }; Compress-Archive -Path $files -DestinationPath $env:ZIP_PATH -Force; exit 0 } catch { Write-Error $_; exit 1 }"
if errorlevel 1 (
  echo Failed to create the ZIP archive.
  exit /b 1
)

echo Created folder: "%PACKAGE_DIR%"
echo Created ZIP: "%ZIP_PATH%"
exit /b 0
