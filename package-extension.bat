@echo off
setlocal

set "PACKAGE_DIR=%~dp0instant-incident-alerter"
set "ZIP_PATH=%~dp0instant-incident-alerter.zip"

if not exist "%PACKAGE_DIR%" mkdir "%PACKAGE_DIR%"
if errorlevel 1 (
  echo Failed to create the package folder.
  exit /b 1
)

for %%F in (manifest.json background.js popup.html popup.js icon16.png icon48.png icon128.png) do (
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

powershell.exe -NoProfile -ExecutionPolicy Bypass -Command "$files = @('manifest.json', 'background.js', 'popup.html', 'popup.js', 'icon16.png', 'icon48.png', 'icon128.png') | ForEach-Object { Join-Path $env:PACKAGE_DIR $_ }; Compress-Archive -Path $files -DestinationPath $env:ZIP_PATH -Force"
if errorlevel 1 (
  echo Failed to create the ZIP archive.
  exit /b 1
)

echo Created folder: "%PACKAGE_DIR%"
echo Created ZIP: "%ZIP_PATH%"
exit /b 0
