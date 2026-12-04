# Обновления SXUni

Конфигурация GitHub хранится в release-config.json. Стабильный канал использует последний стабильный релиз, предварительный — последний опубликованный предварительный релиз среди 30 последних записей. Запрос не включает данные профиля. Автоматическая проверка выполняется по сохранённой настройке при запуске и затем раз в сутки.

## Windows

Для будущей интеграции Tauri Updater сгенерируй отдельную пару ключей в защищённом каталоге вне репозитория. Пример команды, которую следует выполнить локально после согласования:

```powershell
npm run tauri -- signer generate --write-keys (Join-Path $env:USERPROFILE 'SXUniSigning\windows-updater.key')
```

Создай каталог заранее и ограничь доступ текущей учётной записью. Перед сборкой укажи содержимое **публичного** файла .pub в переменной `SXUNI_WINDOWS_UPDATER_PUBLIC_KEY`. Для подписания используй `TAURI_SIGNING_PRIVATE_KEY_PATH` и приватно переданный пароль `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`. Храни закрытый ключ и пароль отдельно. Подпиши готовый установщик командой `npm run tauri -- signer sign --app-version 4.0.0 <файл.exe>`. В том же релизе размести latest.json для стабильного канала или preview.json для предварительного с полями version и platforms.windows-x86_64.url и signature. Версия должна совпадать с тегом без префикса v. URL ведёт в тот же релиз. Установка запускается отдельной кнопкой после проверки подписи, привязанной к версии. [Tauri Updater](https://v2.tauri.app/plugin/updater/)

## Android

Имя публикуемого файла — SXUni-Android-arm64.apk. Клиент сверяет размер и SHA-256 из метаданных GitHub. Android проверяет имя пакета, повышение versionCode и совпадение сертификата с установленной копией. Затем запускается системный установщик с подтверждением. Debug-APK не подходит для обновления релизной установки. [Android PackageManager](https://developer.android.com/reference/android/content/pm/PackageManager.html)
