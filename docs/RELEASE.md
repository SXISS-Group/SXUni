# Сборка SXUni из исходников

Windows требует Node.js 24, Rust с MSVC, Visual Studio Build Tools с C++ и WebView2. Выполни npm ci и запусти Build-PC.ps1 из PowerShell 7.1 или новее.

Для Android настрой ANDROID_HOME и JAVA_HOME. Установи платформу SDK 37, Build-Tools и NDK 30.0.16248370, добавь Rust-таргет aarch64-linux-android. После npm ci запусти Build-Android.ps1 для сборки debug ARM64.

Актуальная личность Арии берётся из aria-persona. Этот каталог содержит два текста и файл VERSION, использованные официальной сборкой. Для релизной подписи используй [FINAL-SIGNING.md](FINAL-SIGNING.md), а для манифеста Updater — [UPDATES.md](UPDATES.md).

Выпуск включает Windows NSIS x64, подпись Updater, подписанный Android APK, архив лицензий и SHA256SUMS.txt. Соответствующие исходники находятся в теге релиза.
