# Финальная сборка и подпись SXUni 4.0.0

Выполняй команды из PowerShell 7.1 или новее. Перед подписью проверь контрольный коммит и установленные зависимости. Для обновлений Windows используется подпись Tauri, отдельная от Authenticode.

Настрой пути к уже имеющимся файлам в переменных на своей машине. Каталог Windows Updater должен содержать windows-updater.key и windows-updater.key.pub. Для Android укажи существующий sxuni-release.keystore с alias sxuni. Актуальная личность Арии берётся из aria-persona в репозитории. Сценарий очищает возможное внешнее переопределение только для текущего процесса.

```powershell
$env:ANDROID_HOME = Join-Path $env:LOCALAPPDATA 'Android\Sdk'
# Укажи установленный JDK в JAVA_HOME, если он ещё не настроен.
.\Build-OfficialRelease.ps1 -WindowsKeyDirectory $windowsKeyDirectory -AndroidKeystore $androidKeystore
```

PowerShell запрашивает пароль Android Keystore с маскированным вводом. Если у ключа отдельный пароль, добавь `-SeparateAndroidKeyPassword`. Скрипт проверяет подпись и SHA-256 сертификата и только затем перемещает готовый APK в releases. Windows создаёт отдельный файл .sig. Формат метаданных описан в UPDATES.md. Для GitHub Release APK должен называться SXUni-Android-arm64.apk.

Архив SXUni-Licenses.zip входит в SHA256SUMS.txt и распространяется вместе с EXE и APK. Эти же тексты находятся в каталоге licenses установленного Windows-приложения и в assets/licenses внутри APK.


## Продолжение после ошибки подписи Android

Передай уже подписанный Windows EXE из `releases` с файлом `.sig` рядом и существующий неподписанный Android APK. Сборка пропускается, входные файлы сохраняются. Для сравнения сертификатов укажи заведомо доверенный ранее подписанный релизный APK в `-PreviousAndroidApk`. При расхождении новый APK не попадёт в комплект.

```powershell
.\Build-OfficialRelease.ps1 `
  -ExistingWindowsInstaller $installer `
  -ExistingAndroidApk $unsignedApk `
  -AndroidKeystore $androidKeystore `
  -AndroidKeyAlias sxuni `
  -PreviousAndroidApk $previousReleaseApk
```

`releases/SHA256SUMS.txt` содержит суммы существующих EXE и .sig, подписанного Android APK и архива уведомлений.


## Подпись проверенных пакетов без пересборки

Укажи новый EXE без файла .sig и проверенный неподписанный APK. Сценарий копирует EXE в releases, подписывает его для Windows Updater, проверяет подпись Android и создаёт SHA256SUMS.txt. Используй SHA‑256 проверенного комплекта для выбора входных файлов. Существующий предыдущий APK можно передать для сверки сертификатов.

```powershell
.\Build-OfficialRelease.ps1 `
  -WindowsKeyDirectory $windowsKeyDirectory `
  -UnsignedWindowsInstaller $installer `
  -ExistingAndroidApk $unsignedApk `
  -AndroidKeystore $androidKeystore `
  -PreviousAndroidApk $previousReleaseApk
```

Релизные сценарии задают remap-path-prefix для путей рабочего дерева, Cargo, Rustup и профиля. Проверяй содержимое APK и извлечённого NSIS перед подписанием. Из корня проекта запусти python tools/audit_release_paths.py и передай файлы для проверки. PDB и журналы сборки не входят в комплект.
