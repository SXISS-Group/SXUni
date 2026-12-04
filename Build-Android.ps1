param(
    [switch]$Release,
    [switch]$Official,
    [string]$KeystorePath,
    [string]$KeyAlias,
    [string]$ExistingApk,
    [string]$PreviousApk,
    [switch]$SeparateKeyPassword
)
#Requires -Version 7.1
$ErrorActionPreference = 'Stop'
if ($ExistingApk -and -not $Release) { throw "Для подписи готового APK укажи -Release." }
if ($ExistingApk) { $ExistingApk = (Resolve-Path -LiteralPath $ExistingApk).Path }
if ($PreviousApk) { $PreviousApk = (Resolve-Path -LiteralPath $PreviousApk).Path }
Set-Location $PSScriptRoot

if ($Official -or $Release) { $env:SXUNI_REQUIRE_ARIA_PERSONA = '1' }

if (-not $env:ANDROID_HOME) { throw 'Set ANDROID_HOME to the Android SDK path.' }
if (-not $env:JAVA_HOME) { throw 'Set JAVA_HOME to the JDK path.' }
if ($Release -and (-not $KeystorePath -or -not $KeyAlias)) {
    throw 'Release requires the existing keystore path and key alias.'
}
if ($Release -and (-not (Test-Path -LiteralPath $KeystorePath -PathType Leaf))) {
    throw 'The supplied keystore does not exist.'
}

if ($ExistingApk) {
    $apkPath = $ExistingApk
} else {
    & "$PSScriptRoot/Update-CustomMedia.ps1" -ProjectRoot $PSScriptRoot
    & "$PSScriptRoot/Apply-AndroidNative.ps1" -ProjectRoot $PSScriptRoot

    $variant = if ($Release) { 'release' } else { 'debug' }
    $output = Join-Path $PSScriptRoot "src-tauri/gen/android/app/build/outputs/apk/universal/$variant"
    $argsForTauri = @('run', 'tauri', '--', 'android', 'build', '--apk', '--target', 'aarch64')
    if (-not $Release) { $argsForTauri += '--debug' }
    $buildFlags = @('CARGO_ENCODED_RUSTFLAGS', 'CARGO_PROFILE_RELEASE_DEBUG', 'CARGO_PROFILE_RELEASE_STRIP')
    $savedFlags = @{}
    foreach ($flag in $buildFlags) { $savedFlags[$flag] = [Environment]::GetEnvironmentVariable($flag) }
    try {
        if ($Release) { . "$PSScriptRoot/Build-ReleasePaths.ps1" }
        & npm @argsForTauri | Out-Host
    } finally {
        foreach ($flag in $buildFlags) { [Environment]::SetEnvironmentVariable($flag, $savedFlags[$flag]) }
    }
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
}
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
$aapt = Join-Path $toolsDir.FullName 'aapt.exe'
$java = Join-Path $env:JAVA_HOME 'bin/java.exe'
$apksigner = Join-Path $toolsDir.FullName 'lib/apksigner.jar'
$badging = & $aapt dump badging $apkPath
if ($LASTEXITCODE -ne 0 -or -not ($badging -match "^package: name='com\.sxgroup\.sxuni' ") -or
    $badging -match '^application-debuggable' -or
    -not ($badging -match "^native-code: 'arm64-v8a' *$")) {
    throw 'Для подписи нужен релизный APK SXUni для ARM64.'
}

function Get-ApkCertificate([string]$Path) {
    $details = & $java -jar $apksigner verify --print-certs $Path
    if ($LASTEXITCODE -ne 0) { throw "Проверка подписи APK не прошла: $Path" }
    $fingerprints = @($details | Select-String '^Signer #\d+ certificate SHA-256 digest: ([0-9a-f]{64})$')
    if ($fingerprints.Count -ne 1) { throw 'Ожидался один сертификат подписи APK.' }
    $fingerprints[0].Matches[0].Groups[1].Value
}
$expectedCertificate = if ($PreviousApk) { Get-ApkCertificate $PreviousApk }
$releases = Join-Path $PSScriptRoot 'releases'
New-Item -Path $releases -ItemType Directory -Force | Out-Null
$staging = Join-Path $releases ([Guid]::NewGuid().ToString())
New-Item -Path $staging -ItemType Directory | Out-Null
$aligned = Join-Path $staging 'aligned.apk'
$signed = Join-Path $staging 'signed.apk'
try {
    & $zipalign -P 16 -f 4 $apkPath $aligned
    if ($LASTEXITCODE -ne 0) { throw "zipalign failed ($LASTEXITCODE)." }
    # Explicit password sources prevent apksigner from falling back to stdin.
    $start = [System.Diagnostics.ProcessStartInfo]::new($java)
    $start.UseShellExecute = $false
    $storeVariable = 'SXUNI_APK_STORE_PASSWORD'
    $keyVariable = if ($SeparateKeyPassword) { 'SXUNI_APK_KEY_PASSWORD' } else { $storeVariable }
    foreach ($argument in @('-jar', $apksigner, 'sign', '--ks', $KeystorePath, '--ks-key-alias', $KeyAlias,
        '--ks-pass', "env:$storeVariable", '--key-pass', "env:$keyVariable",
        '--v4-signing-enabled', 'false', '--out', $signed, $aligned)) {
        $start.ArgumentList.Add($argument)
    }
    try {
        $start.Environment[$storeVariable] = Read-Host 'Пароль Android Keystore' -MaskInput
        if ($SeparateKeyPassword) {
            $start.Environment[$keyVariable] = Read-Host 'Пароль закрытого ключа Android' -MaskInput
        }
        $process = [System.Diagnostics.Process]::Start($start)
        try {
            $process.WaitForExit()
            if ($process.ExitCode -ne 0) { throw "Подпись APK не удалась (код $($process.ExitCode))." }
        } finally {
            $process.Dispose()
        }
    } finally {
        [void]$start.Environment.Remove($storeVariable)
        [void]$start.Environment.Remove($keyVariable)
    }
    $certificate = Get-ApkCertificate $signed
    if ($expectedCertificate -and $certificate -ne $expectedCertificate) {
        throw 'Сертификат APK отличается от сертификата предыдущего подписанного APK.'
    }
    Write-Host "SHA-256 сертификата Android: $certificate"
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
