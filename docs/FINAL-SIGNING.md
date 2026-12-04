# Финальная сборка и подпись SXUni 4.0.0

Выполняй команды из PowerShell 7. Перед подписью проверь контрольный коммит и установленные зависимости. Для обновлений Windows используется подпись Tauri, отдельная от Authenticode.

Настрой пути к уже имеющимся файлам в переменных на своей машине. Каталог Windows Updater должен содержать windows-updater.key и windows-updater.key.pub. Для Android укажи существующий sxuni-release.keystore с alias sxuni. Актуальная личность Арии берётся из aria-persona в репозитории. Сценарий очищает возможное внешнее переопределение только для текущего процесса.

```powershell
$env:ANDROID_HOME = Join-Path $env:LOCALAPPDATA 'Android\Sdk'
# Укажи установленный JDK в JAVA_HOME, если он ещё не настроен.
.\Build-OfficialRelease.ps1 -WindowsKeyDirectory $windowsKeyDirectory -AndroidKeystore $androidKeystore
```

Android запрашивает пароль через apksigner. Скрипт проверяет подпись и только затем перемещает готовый APK в releases. Windows создаёт отдельный файл .sig. Формат метаданных описан в UPDATES.md. Для GitHub Release APK должен называться SXUni-Android-arm64.apk.

Архив SXUni-Licenses.zip входит в SHA256SUMS.txt и распространяется вместе с EXE и APK. Эти же тексты находятся в каталоге licenses установленного Windows-приложения и в assets/licenses внутри APK.
