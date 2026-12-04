# SX Theme

Версия 0.1.0. Импортируй buildMaterialYouPalette, hexToHsl и applyThemeTokens из @sx-group/theme. Первый API строит палитру по HEX и режиму. Второй преобразует цвет в HSL. Третий применяет роли темы, скругление и интенсивность свечения к переданному DOM-элементу. Чтение системного акцента остаётся в приложении. Runtime-зависимостей нет.

Тесты запускаются командой npm test на Node.js 24.

Публичный `@sx-group/theme/styles.css` подключает шкалу типографики и локальный Inter Variable 4.1 в обычном и курсивном начертаниях. При распространении сохраняй `fonts/OFL-Inter.txt` вместе с WOFF2. Источник файлов — [Inter 4.1](https://github.com/rsms/inter/releases/tag/v4.1). В SXUni копия лицензии доступна из раздела «Обновления».
