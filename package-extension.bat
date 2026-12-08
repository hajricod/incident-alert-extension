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

for %%F in (manifest.json background.js popup.html popup.js cisa-logo.png dev-logo.png icon16.png icon48.png icon128.png LICENSE) do (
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

powershell.exe -NoProfile -ExecutionPolicy Bypass -Command "$ErrorActionPreference = 'Stop'; $stage = Join-Path $env:TEMP ('incident-alerter-' + [guid]::NewGuid().ToString('N')); $tempZip = Join-Path $stage 'incident-alerter.zip'; try { New-Item -ItemType Directory -Path $stage | Out-Null; $names = @('manifest.json', 'background.js', 'popup.html', 'popup.js', 'cisa-logo.png', 'dev-logo.png', 'icon16.png', 'icon48.png', 'icon128.png', 'LICENSE'); foreach ($name in $names) { Copy-Item -LiteralPath (Join-Path $env:SOURCE_DIR $name) -Destination (Join-Path $stage $name) -ErrorAction Stop }; & tar.exe -a -c -f $tempZip -C $stage $names; if ($LASTEXITCODE -ne 0) { throw \"tar.exe failed with exit code $LASTEXITCODE\" }; Move-Item -LiteralPath $tempZip -Destination $env:ZIP_PATH -Force -ErrorAction Stop } catch { Write-Error $_; exit 1 } finally { if (Test-Path -LiteralPath $stage) { Remove-Item -LiteralPath $stage -Recurse -Force -ErrorAction SilentlyContinue } }"
if errorlevel 1 (
  echo Failed to create the ZIP archive.
  exit /b 1
)

echo Created folder: "%PACKAGE_DIR%"
echo Created ZIP: "%ZIP_PATH%"
exit /b 0
