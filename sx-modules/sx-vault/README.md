# SX Vault

Версия 0.1.0. Rust-обёртка API keyring-core. На Windows используется Credential Manager с локальной записью, на Android — Android Keystore через android-native-keyring-store. Android-адаптер требует инициализированный контекст ndk-context.

Подключи как Cargo path dependency. Создай Vault::platform с уникальным идентификатором приложения. Методы put, get и remove принимают непрозрачный идентификатор записи. Через with_store можно подставить отдельное синтетическое хранилище для тестов. Обращайся с ошибками хранилища отдельно от отсутствующей записи и не записывай секрет в журнал.
