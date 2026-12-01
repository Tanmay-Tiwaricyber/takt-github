$ErrorActionPreference = "Stop"

$sourceExe = Join-Path (Split-Path -Parent $MyInvocation.MyCommand.Path) "dist\TAKT.exe"
if (-not (Test-Path $sourceExe)) {
    throw "TAKT.exe not found at $sourceExe"
}

$installDir = Join-Path $env:LOCALAPPDATA "TAKT"
New-Item -ItemType Directory -Force -Path $installDir | Out-Null

$targetExe = Join-Path $installDir "TAKT.exe"
Copy-Item -Path $sourceExe -Destination $targetExe -Force

$shell = New-Object -ComObject WScript.Shell
$desktopLink = Join-Path ([Environment]::GetFolderPath("Desktop")) "TAKT.lnk"
$startMenuDir = Join-Path ([Environment]::GetFolderPath("Programs")) "TAKT"
New-Item -ItemType Directory -Force -Path $startMenuDir | Out-Null
$startLink = Join-Path $startMenuDir "TAKT.lnk"

foreach ($lnkPath in @($desktopLink, $startLink)) {
    $sc = $shell.CreateShortcut($lnkPath)
    $sc.TargetPath = $targetExe
    $sc.WorkingDirectory = $installDir
    $sc.Description = "TAKT Universal Media Console"
    $sc.Save()
}

Write-Host "TAKT installed to $installDir with Desktop and Start Menu shortcuts." -ForegroundColor Green
Start-Process $targetExe
