# Финальная сборка и подпись SXUni 4.0.0

Выполняй команды из PowerShell 7. Перед подписью проверь контрольный коммит, установленные зависимости и итоговое решение о распространении личности Арии. Для обновлений Windows используется подпись Tauri, отдельная от Authenticode.

Настрой пути к уже имеющимся файлам в переменных на своей машине. Каталог Windows Updater должен содержать windows-updater.key и windows-updater.key.pub. Для Android укажи существующий sxuni-release.keystore с alias sxuni. Тексты личности Арии хранятся во внешнем каталоге.

```powershell
$env:ANDROID_HOME = Join-Path $env:LOCALAPPDATA 'Android\Sdk'
$env:PATH = (Join-Path $env:JAVA_HOME 'bin') + ';' + $env:PATH
$env:SXUNI_ARIA_PERSONA_DIR = $ariaPersonaDirectory
$env:SXUNI_WINDOWS_UPDATER_PUBLIC_KEY = (Get-Content -Raw -LiteralPath (Join-Path $windowsKeyDirectory 'windows-updater.key.pub')).Trim()

$installer = .\Build-PC.ps1 -Official | Select-Object -Last 1
if (-not (Test-Path -LiteralPath $installer -PathType Leaf)) { throw 'NSIS installer was not produced' }

$env:TAURI_SIGNING_PRIVATE_KEY_PATH = Join-Path $windowsKeyDirectory 'windows-updater.key'
try {
    $env:TAURI_SIGNING_PRIVATE_KEY_PASSWORD = Read-Host 'Пароль ключа Windows Updater' -MaskInput
    npm run tauri -- signer sign --app-version 4.0.0 $installer
    if ($LASTEXITCODE) { throw 'Windows Updater signing failed' }
} finally {
    Remove-Item Env:TAURI_SIGNING_PRIVATE_KEY_PASSWORD, Env:TAURI_SIGNING_PRIVATE_KEY_PATH -ErrorAction SilentlyContinue
}

$apk = .\Build-Android.ps1 -Release -Official -KeystorePath $androidKeystore -KeyAlias sxuni | Select-Object -Last 1
if (-not (Test-Path -LiteralPath $apk -PathType Leaf)) { throw 'Signed APK was not produced' }
Get-FileHash -LiteralPath $installer, $apk -Algorithm SHA256
```

Android запрашивает пароль через apksigner. Скрипт проверяет подпись и только затем перемещает готовый APK в releases. Windows создаёт отдельный файл .sig. Формат метаданных описан в UPDATES.md. Для GitHub Release APK должен называться SXUni-Android-arm64.apk.
