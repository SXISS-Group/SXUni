[CmdletBinding()]
param(
    [Parameter(Mandatory)][string]$WindowsKeyDirectory,
    [Parameter(Mandatory)][string]$AndroidKeystore,
    [string]$AndroidKeyAlias = 'sxuni'
)

$ErrorActionPreference = 'Stop'
Push-Location $PSScriptRoot
$previousPersona = $env:SXUNI_ARIA_PERSONA_DIR
$previousRequired = $env:SXUNI_REQUIRE_ARIA_PERSONA
$previousPublicKey = $env:SXUNI_WINDOWS_UPDATER_PUBLIC_KEY
$previousPath = $env:PATH
try {
    if (-not $env:JAVA_HOME -or -not $env:ANDROID_HOME) {
        throw 'Set JAVA_HOME and ANDROID_HOME before running this script.'
    }
    $env:PATH = (Join-Path $env:JAVA_HOME 'bin') + ';' + $env:PATH
    Remove-Item Env:SXUNI_ARIA_PERSONA_DIR -ErrorAction SilentlyContinue
    $publicKey = Join-Path $WindowsKeyDirectory 'windows-updater.key.pub'
    $env:SXUNI_WINDOWS_UPDATER_PUBLIC_KEY = (Get-Content -Raw -LiteralPath $publicKey).Trim()
    if (-not $env:SXUNI_WINDOWS_UPDATER_PUBLIC_KEY) { throw 'Windows Updater public key is empty.' }

    $version = (Get-Content -LiteralPath package.json -Raw | ConvertFrom-Json).version
    $installer = & ./Build-PC.ps1 -Official | Select-Object -Last 1
    if (-not (Test-Path -LiteralPath $installer -PathType Leaf)) { throw 'NSIS installer was not produced.' }

    $previousSigner = $env:TAURI_SIGNING_PRIVATE_KEY_PATH
    $previousPassword = $env:TAURI_SIGNING_PRIVATE_KEY_PASSWORD
    try {
        $env:TAURI_SIGNING_PRIVATE_KEY_PATH = Join-Path $WindowsKeyDirectory 'windows-updater.key'
        $env:TAURI_SIGNING_PRIVATE_KEY_PASSWORD = Read-Host 'Пароль ключа Windows Updater' -MaskInput
        & npm run tauri -- signer sign --app-version $version $installer
        if ($LASTEXITCODE) { throw "Windows Updater signing failed ($LASTEXITCODE)." }
    } finally {
        $env:TAURI_SIGNING_PRIVATE_KEY_PATH = $previousSigner
        $env:TAURI_SIGNING_PRIVATE_KEY_PASSWORD = $previousPassword
    }

    $apk = & ./Build-Android.ps1 -Release -Official -KeystorePath $AndroidKeystore -KeyAlias $AndroidKeyAlias |
        Select-Object -Last 1
    if (-not (Test-Path -LiteralPath $apk -PathType Leaf)) { throw 'Signed APK was not produced.' }
    $notices = Join-Path $PSScriptRoot 'releases/SXUni-Licenses.zip'
    Compress-Archive -LiteralPath @(
        'LICENSE', 'THIRD_PARTY_NOTICES.md', 'THIRD_PARTY_LICENSES.txt',
        'docs/ANDROID-DEPENDENCIES.md', 'sx-modules/sx-theme/fonts/OFL-Inter.txt'
    ) -DestinationPath $notices -Force
    $files = @($installer, "$installer.sig", $apk, $notices)
    $hashes = Get-FileHash -LiteralPath $files -Algorithm SHA256
    $hashes | ForEach-Object { '{0}  {1}' -f $_.Hash.ToLowerInvariant(), (Split-Path $_.Path -Leaf) } |
        Set-Content -LiteralPath (Join-Path $PSScriptRoot 'releases/SHA256SUMS.txt') -Encoding ascii
    $hashes
} finally {
    $env:SXUNI_ARIA_PERSONA_DIR = $previousPersona
    $env:SXUNI_REQUIRE_ARIA_PERSONA = $previousRequired
    $env:SXUNI_WINDOWS_UPDATER_PUBLIC_KEY = $previousPublicKey
    $env:PATH = $previousPath
    Pop-Location
}
