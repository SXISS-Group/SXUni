param([switch]$Debug, [switch]$Official)
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot

if ($Official -and -not $env:SXUNI_ARIA_PERSONA_DIR) {
    throw 'Set SXUNI_ARIA_PERSONA_DIR to the approved Aria persona directory for an official build.'
}

if ($Debug) {
    & npm run tauri -- build --debug --no-bundle
    if ($LASTEXITCODE -ne 0) { throw "Windows debug build failed ($LASTEXITCODE)." }
    return
}

& "$PSScriptRoot/Generate-InstallerAssets.ps1" -ProjectRoot $PSScriptRoot
$buildStart = [DateTime]::UtcNow
& npm run tauri -- build --bundles nsis
if ($LASTEXITCODE -ne 0) { throw "Windows installer build failed ($LASTEXITCODE)." }
$installers = @(Get-ChildItem -LiteralPath "$PSScriptRoot/src-tauri/target/release/bundle/nsis" -Filter '*.exe' -File |
    Where-Object LastWriteTimeUtc -GE $buildStart)
if ($installers.Count -ne 1) { throw "Expected one new NSIS installer, found $($installers.Count)." }

$releases = Join-Path $PSScriptRoot 'releases'
New-Item -Path $releases -ItemType Directory -Force | Out-Null
$destination = Join-Path $releases ("SXUni-Setup-Windows-x64-{0}.exe" -f (Get-Date -Format 'yyyyMMdd-HHmmss'))
Copy-Item -LiteralPath $installers[0].FullName -Destination $destination
Write-Output $destination
