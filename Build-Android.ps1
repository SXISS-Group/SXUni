param(
    [switch]$Release,
    [switch]$Official,
    [string]$KeystorePath,
    [string]$KeyAlias
)
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot

if (($Official -or $Release) -and -not $env:SXUNI_ARIA_PERSONA_DIR) {
    throw 'Set SXUNI_ARIA_PERSONA_DIR to the approved Aria persona directory for an official build.'
}

if (-not $env:ANDROID_HOME) { throw 'Set ANDROID_HOME to the Android SDK path.' }
if (-not $env:JAVA_HOME) { throw 'Set JAVA_HOME to the JDK path.' }
if ($Release -and (-not $KeystorePath -or -not $KeyAlias)) {
    throw 'Release requires the existing keystore path and key alias.'
}
if ($Release -and (-not (Test-Path -LiteralPath $KeystorePath -PathType Leaf))) {
    throw 'The supplied keystore does not exist.'
}

& "$PSScriptRoot/Update-CustomMedia.ps1" -ProjectRoot $PSScriptRoot
& "$PSScriptRoot/Apply-AndroidNative.ps1" -ProjectRoot $PSScriptRoot

$variant = if ($Release) { 'release' } else { 'debug' }
$output = Join-Path $PSScriptRoot "src-tauri/gen/android/app/build/outputs/apk/universal/$variant"
$argsForTauri = @('run', 'tauri', '--', 'android', 'build', '--apk', '--target', 'aarch64')
if (-not $Release) { $argsForTauri += '--debug' }
& npm @argsForTauri
if ($LASTEXITCODE -ne 0) { throw "Tauri Android build failed ($LASTEXITCODE)." }

# Gradle can reuse an up-to-date APK without changing its timestamp.
$metadataPath = Join-Path $output 'output-metadata.json'
if (-not (Test-Path -LiteralPath $metadataPath -PathType Leaf)) {
    throw "Gradle did not report APK output for the universal $variant variant."
}
$metadata = Get-Content -LiteralPath $metadataPath -Raw | ConvertFrom-Json
$elements = @($metadata.elements)
$expectedFile = if ($Release) { 'app-universal-release-unsigned.apk' } else { 'app-universal-debug.apk' }
if ($metadata.artifactType.type -ne 'APK' -or
    $metadata.applicationId -cne 'com.sxgroup.sxuni' -or
    $metadata.variantName -ne "universal$variant" -or
    $elements.Count -ne 1 -or $elements[0].outputFile -cne $expectedFile) {
    throw "Unexpected APK output in Gradle metadata for the universal $variant variant."
}
$apkPath = Join-Path $output $expectedFile
if (-not (Test-Path -LiteralPath $apkPath -PathType Leaf)) {
    throw "Gradle reported an APK that does not exist: $apkPath"
}
Add-Type -AssemblyName System.IO.Compression.FileSystem
$archive = [System.IO.Compression.ZipFile]::OpenRead($apkPath)
try {
    if (-not $archive.GetEntry('lib/arm64-v8a/libsxuni_lib.so')) {
        throw "The selected APK does not contain the SXUni ARM64 library: $apkPath"
    }
} finally {
    $archive.Dispose()
}
if (-not $Release) {
    Write-Output $apkPath
    return
}

$toolsDir = Get-ChildItem -LiteralPath (Join-Path $env:ANDROID_HOME 'build-tools') -Directory |
    Where-Object { $_.Name -match '^\d+\.\d+\.\d+$' } |
    Sort-Object { [version]$_.Name } -Descending | Select-Object -First 1
if (-not $toolsDir) { throw 'Android build-tools are missing.' }
$zipalign = Join-Path $toolsDir.FullName 'zipalign.exe'
$apksigner = Join-Path $toolsDir.FullName 'apksigner.bat'
$releases = Join-Path $PSScriptRoot 'releases'
New-Item -Path $releases -ItemType Directory -Force | Out-Null
$staging = Join-Path $releases ([Guid]::NewGuid().ToString())
New-Item -Path $staging -ItemType Directory | Out-Null
$aligned = Join-Path $staging 'aligned.apk'
$signed = Join-Path $staging 'signed.apk'
try {
    & $zipalign -P 16 -f 4 $apkPath $aligned
    if ($LASTEXITCODE -ne 0) { throw "zipalign failed ($LASTEXITCODE)." }
    # apksigner prompts on stdin when password options are omitted.
    & $apksigner sign --ks $KeystorePath --ks-key-alias $KeyAlias --v4-signing-enabled false --out $signed $aligned
    if ($LASTEXITCODE -ne 0) { throw "Signing failed ($LASTEXITCODE). Run this command again to retry." }
    & $apksigner verify $signed
    if ($LASTEXITCODE -ne 0) { throw "Signature verification failed ($LASTEXITCODE)." }
    $destination = Join-Path $releases ("SXUni-Android-arm64-{0}.apk" -f (Get-Date -Format 'yyyyMMdd-HHmmss'))
    Move-Item -LiteralPath $signed -Destination $destination
} finally {
    foreach ($temporaryApk in @($aligned, $signed)) {
        if (Test-Path -LiteralPath $temporaryApk -PathType Leaf) {
            Remove-Item -LiteralPath $temporaryApk
        }
    }
    Remove-Item -LiteralPath $staging
}
Write-Output $destination
