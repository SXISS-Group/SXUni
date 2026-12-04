# Сторонние компоненты SXUni 4.0.0

Этот инвентарь фиксирует библиотеки из runtime-графов Windows и Android и runtime-пакеты веб-сборки. Найденные рядом с манифестами тексты лицензий и уведомлений сохранены в приложении к документу. Пакеты нескольких платформ могут присутствовать в инвентаре одновременно.

- [Тексты лицензий и уведомлений Rust, npm и META-INF Android](THIRD_PARTY_LICENSES.txt).
- Inter Variable 4.1 распространяется по SIL Open Font License 1.1. [Полный текст](sx-modules/sx-theme/fonts/OFL-Inter.txt).
- Bundled SQLite распространяется в public domain. [Условия SQLite](https://www.sqlite.org/copyright.html).
- Windows WebView2 Runtime устанавливается отдельно загрузчиком Microsoft. Для него действуют условия Microsoft.
- Android: [граф JVM-зависимостей](docs/ANDROID-DEPENDENCIES.md). Проверен 71 внешний архив AAR/JAR и вложенные JAR. Для JVM-компонентов действуют условия из этой таблицы и тексты, приложенные к инвентарю.
- NSIS 3.13, включая компоненты сжатия, распространяется с исходным уведомлением NSIS COPYING (6cc665347be5). Дополнительный плагин Tauri NSIS Utils — MIT OR Apache-2.0 (db6ab7da99a2, 4bf96504d6e8).

| Экосистема | Компонент | Версия | Лицензия | Тексты |
|---|---|---|---|---|
| Rust | adler2 | 2.0.1 | 0BSD OR MIT OR Apache-2.0 | a21c914647d3, 3c160092b803, 30fefc3a7d6a |
| Rust | aho-corasick | 1.1.5 | Unlicense OR MIT | 65314a6c9668, 154c1af2b38e, ca2abdf69588 |
| Rust | alloc-no-stdlib | 3.0.0 | BSD-3-Clause | 6c91ec82929f |
| Rust | alloc-stdlib | 0.3.0 | BSD-3-Clause | 6c91ec82929f |
| Rust | android-native-keyring-store | 2.0.0 | MIT OR Apache-2.0 | 6f77b6a48094, b5e6923cd7c0 |
| Rust | android_system_properties | 0.1.6 | MIT OR Apache-2.0 | dd0815108f8e, af6e2a74133b |
| Rust | anyhow | 1.0.104 | MIT OR Apache-2.0 | 95bd3988beee, 30fefc3a7d6a |
| Rust | arc-swap | 1.9.5 | MIT OR Apache-2.0 | 769f80b5bcb4, 0f1d575cfca3 |
| Rust | asn1-rs | 0.7.2 | MIT OR Apache-2.0 | 769f80b5bcb4, 9206df1d7be3 |
| Rust | asn1-rs-derive | 0.6.0 | MIT OR Apache-2.0 | 769f80b5bcb4, 9206df1d7be3 |
| Rust | asn1-rs-impl | 0.2.0 | MIT/Apache-2.0 | 9206df1d7be3, 769f80b5bcb4 |
| Rust | async-trait | 0.1.92 | MIT OR Apache-2.0 | 95bd3988beee, 30fefc3a7d6a |
| Rust | atomic-waker | 1.1.2 | Apache-2.0 OR MIT | 769f80b5bcb4, 30fefc3a7d6a, 20746cc8a2fd |
| Rust | axum | 0.7.9 | MIT | 9892851f8e80 |
| Rust | axum-core | 0.4.5 | MIT | cccf938c4902 |
| Rust | axum-server | 0.9.2 | MIT | 1e9669d1f678 |
| Rust | base64 | 0.22.1 | MIT OR Apache-2.0 | 769f80b5bcb4, 6a8da4c78c72 |
| Rust | base64 | 0.23.1 | MIT OR Apache-2.0 | 769f80b5bcb4, 2ff8d9734312 |
| Rust | bit-set | 0.11.1 | Apache-2.0 OR MIT | c144680885b2, 4c4e6eed8b86 |
| Rust | bit-set | 0.8.0 | Apache-2.0 OR MIT | c144680885b2, 4c4e6eed8b86 |
| Rust | bit-vec | 0.10.2 | Apache-2.0 OR MIT | c144680885b2, 4c4e6eed8b86 |
| Rust | bit-vec | 0.8.0 | Apache-2.0 OR MIT | c144680885b2, 4c4e6eed8b86 |
| Rust | bit-vec | 0.9.1 | Apache-2.0 OR MIT | c144680885b2, 4c4e6eed8b86 |
| Rust | bitflags | 1.3.2 | MIT/Apache-2.0 | 769f80b5bcb4, 14435fbcd271 |
| Rust | bitflags | 2.13.2 | MIT OR Apache-2.0 | 769f80b5bcb4, 14435fbcd271 |
| Rust | block-buffer | 0.10.4 | MIT OR Apache-2.0 | 59013a5c8d3a, 5ff5253f2cb9 |
| Rust | block-buffer | 0.12.1 | MIT OR Apache-2.0 | 59013a5c8d3a, 775a3e20a9af |
| Rust | brotli | 9.1.3 | BSD-3-Clause AND MIT | 6c91ec82929f, 2a57418d6b10 |
| Rust | brotli-decompressor | 6.3.2 | BSD-3-Clause/MIT | 6c91ec82929f |
| Rust | bs58 | 0.5.1 | MIT/Apache-2.0 | 769f80b5bcb4, 67047503c71f |
| Rust | byteorder | 1.5.0 | Unlicense OR MIT | 65314a6c9668, 154c1af2b38e, ca2abdf69588 |
| Rust | bytes | 1.12.2 | MIT | 51f778ffff2c |
| Rust | camino | 1.2.6 | MIT OR Apache-2.0 | 769f80b5bcb4, 30fefc3a7d6a |
| Rust | cargo-platform | 0.1.9 | MIT OR Apache-2.0 | 3c160092b803, 30fefc3a7d6a |
| Rust | cargo_metadata | 0.19.2 | MIT | 30fefc3a7d6a |
| Rust | castaway | 0.2.4 | MIT | 936b4d7e9de4 |
| Rust | cesu8 | 1.1.0 | Apache-2.0/MIT | 9691fb0518c7 |
| Rust | cfb | 0.14.0 | MIT | 3ce3e2561c6a |
| Rust | cfg-if | 1.0.5 | MIT OR Apache-2.0 | 769f80b5bcb4, 84e1bbfebd74 |
| Rust | chacha20 | 0.10.2 | MIT OR Apache-2.0 | 59013a5c8d3a, 1038b7737a0a |
| Rust | chrono | 0.4.45 | MIT OR Apache-2.0 | ce4a94c006fa |
| Rust | chrono-tz | 0.10.4 | MIT OR Apache-2.0 | 2b0e9fb215bb |
| Rust | combine | 4.6.9 | MIT | a8d7d8157c71 |
| Rust | compact_str | 0.9.1 | MIT | 66316831909c |
| Rust | concurrent-queue | 2.5.0 | Apache-2.0 OR MIT | 769f80b5bcb4, 30fefc3a7d6a |
| Rust | const-oid | 0.10.3 | Apache-2.0 OR MIT | 59013a5c8d3a, ea753cf1e3ec |
| Rust | constant_time_eq | 0.6.2 | CC0-1.0 OR MIT-0 OR Apache-2.0 | 95bd3988beee, 6d489af62926, ee3c852dd133 |
| Rust | cookie | 0.18.3 | MIT OR Apache-2.0 | 7db0bcff78e7, 47c8d25246e6 |
| Rust | cpufeatures | 0.2.17 | MIT OR Apache-2.0 | 59013a5c8d3a, 6334e52844d6 |
| Rust | cpufeatures | 0.3.1 | MIT OR Apache-2.0 | 59013a5c8d3a, ea753cf1e3ec |
| Rust | crc32fast | 1.5.5 | MIT OR Apache-2.0 | c5accbbd8546, 9599127e421e |
| Rust | crossbeam-channel | 0.5.17 | MIT OR Apache-2.0 | 769f80b5bcb4, 5a7d13c6710c, d10fa7c720bc |
| Rust | crossbeam-utils | 0.8.23 | MIT OR Apache-2.0 | 769f80b5bcb4, 5a7d13c6710c |
| Rust | crypto-common | 0.1.7 | MIT OR Apache-2.0 | 59013a5c8d3a, 692b1604961d |
| Rust | crypto-common | 0.2.2 | MIT OR Apache-2.0 | 59013a5c8d3a, dec912e37f88 |
| Rust | cssparser | 0.37.0 | MPL-2.0 | c76f740d1521 |
| Rust | cssparser | 0.38.0 | MPL-2.0 | c76f740d1521 |
| Rust | cssparser-macros | 0.7.1 | MPL-2.0 | c76f740d1521 |
| Rust | csv | 1.4.0 | Unlicense/MIT | 65314a6c9668, 154c1af2b38e, ca2abdf69588 |
| Rust | csv-core | 0.1.13 | Unlicense/MIT | 65314a6c9668, 154c1af2b38e, ca2abdf69588 |
| Rust | ctor | 1.0.14 | Apache-2.0 OR MIT | 6dc0e068dcf3, bccaa8b6c09f |
| Rust | darling | 0.24.1 | MIT | cc8f3c8ab396 |
| Rust | darling_core | 0.24.1 | MIT | cc8f3c8ab396 |
| Rust | darling_macro | 0.24.1 | MIT | cc8f3c8ab396 |
| Rust | data-encoding | 2.11.1 | MIT | 9db9de9edfd0 |
| Rust | der-parser | 10.0.0 | MIT OR Apache-2.0 | 769f80b5bcb4, 9206df1d7be3 |
| Rust | deranged | 0.5.9 | MIT OR Apache-2.0 | 06c9885a0128, 1b66e3be6894 |
| Rust | derive_more | 2.1.1 | MIT | 4a4d43f3f90d |
| Rust | derive_more-impl | 2.1.1 | MIT | 4a4d43f3f90d |
| Rust | digest | 0.10.7 | MIT OR Apache-2.0 | 59013a5c8d3a, 9c5127ab88e8 |
| Rust | digest | 0.11.3 | MIT OR Apache-2.0 | 59013a5c8d3a, c8d7f4fd612a |
| Rust | dirs | 7.0.0 | MIT OR Apache-2.0 | 96bb3c3b6301, f25a5b606859 |
| Rust | dirs-sys | 0.5.0 | MIT OR Apache-2.0 | 96bb3c3b6301, f25a5b606859 |
| Rust | displaydoc | 0.2.7 | MIT OR Apache-2.0 | 769f80b5bcb4, 30fefc3a7d6a |
| Rust | dom_query | 0.28.0 | MIT | 7554701d1e74 |
| Rust | dom_query | 0.29.0 | MIT | 7554701d1e74 |
| Rust | dpi | 0.1.2 | Apache-2.0 AND MIT | 6dc0e068dcf3, e07664cb9e31 |
| Rust | dtoa | 1.0.11 | MIT OR Apache-2.0 | 95bd3988beee, 30fefc3a7d6a |
| Rust | dtoa-short | 0.3.5 | MPL-2.0 | 4b89d4518bd1 |
| Rust | dunce | 1.0.5 | CC0-1.0 OR MIT-0 OR Apache-2.0 | 6d489af62926 |
| Rust | dyn-clone | 1.0.20 | MIT OR Apache-2.0 | 95bd3988beee, 30fefc3a7d6a |
| Rust | ego-tree | 0.11.1 | ISC | a0552c04afcd |
| Rust | either | 1.19.0 | MIT OR Apache-2.0 | 769f80b5bcb4, fdd1c2117bcf |
| Rust | equivalent | 1.0.3 | Apache-2.0 OR MIT | 769f80b5bcb4, 4428cd87371a |
| Rust | erased-serde | 0.4.11 | MIT OR Apache-2.0 | 95bd3988beee, 30fefc3a7d6a |
| Rust | errno | 0.3.15 | MIT OR Apache-2.0 | 769f80b5bcb4, 7f91c2a4eddb |
| Rust | fallible-iterator | 0.3.0 | MIT/Apache-2.0 | c5accbbd8546, 2ff0b8901359 |
| Rust | fallible-streaming-iterator | 0.1.9 | MIT/Apache-2.0 | c5accbbd8546, dfc632cd74cc |
| Rust | fastrand | 2.5.0 | Apache-2.0 OR MIT | 769f80b5bcb4, 30fefc3a7d6a |
| Rust | fdeflate | 0.3.7 | MIT OR Apache-2.0 | 0cec06e0e55f, 77949ead506e |
| Rust | flate2 | 1.1.11 | MIT OR Apache-2.0 | 769f80b5bcb4, 1b7402ea003f |
| Rust | flume | 0.11.1 | Apache-2.0/MIT | d8621ec2eee5, 30fefc3a7d6a |
| Rust | fnv | 1.0.7 | Apache-2.0 / MIT | 769f80b5bcb4, c48b7333c00b |
| Rust | foldhash | 0.2.0 | Zlib | b1181a40b2a7 |
| Rust | form_urlencoded | 1.2.3 | MIT OR Apache-2.0 | 769f80b5bcb4, 33ed9a8ecf55 |
| Rust | fs-err | 3.3.2 | MIT OR Apache-2.0 | 769f80b5bcb4, 30fefc3a7d6a |
| Rust | futures-channel | 0.3.34 | MIT OR Apache-2.0 | ca1991cda75e, b420d8add23b |
| Rust | futures-core | 0.3.34 | MIT OR Apache-2.0 | ca1991cda75e, b420d8add23b |
| Rust | futures-io | 0.3.34 | MIT OR Apache-2.0 | ca1991cda75e, b420d8add23b |
| Rust | futures-macro | 0.3.34 | MIT OR Apache-2.0 | ca1991cda75e, b420d8add23b |
| Rust | futures-sink | 0.3.34 | MIT OR Apache-2.0 | ca1991cda75e, b420d8add23b |
| Rust | futures-task | 0.3.34 | MIT OR Apache-2.0 | ca1991cda75e, b420d8add23b |
| Rust | futures-util | 0.3.34 | MIT OR Apache-2.0 | ca1991cda75e, b420d8add23b |
| Rust | generic-array | 0.14.7 | MIT | ad4fcfaf8d5b |
| Rust | getrandom | 0.2.17 | MIT OR Apache-2.0 | 2f7ce0f0ada1, 478d530cbce7 |
| Rust | getrandom | 0.3.4 | MIT OR Apache-2.0 | 2f7ce0f0ada1, 73af2019a565 |
| Rust | getrandom | 0.4.3 | MIT OR Apache-2.0 | 2f7ce0f0ada1, 94b1870d380c |
| Rust | glob | 0.3.4 | MIT OR Apache-2.0 | 769f80b5bcb4, 14435fbcd271 |
| Rust | h2 | 0.4.21 | MIT | f5352eaa5597 |
| Rust | hashbrown | 0.12.3 | MIT OR Apache-2.0 | 769f80b5bcb4, ae9791f02f2b |
| Rust | hashbrown | 0.17.1 | MIT OR Apache-2.0 | 769f80b5bcb4, ae9791f02f2b |
| Rust | hashlink | 0.12.2 | MIT OR Apache-2.0 | c144680885b2, e915669a595b |
| Rust | heck | 0.5.0 | MIT OR Apache-2.0 | 769f80b5bcb4, 033a9383ff21 |
| Rust | hex | 0.4.3 | MIT OR Apache-2.0 | c5accbbd8546, 9dde4a6ad496 |
| Rust | html5ever | 0.39.0 | MIT OR Apache-2.0 | 769f80b5bcb4, 35af0fd88338 |
| Rust | html5ever | 0.40.1 | MIT OR Apache-2.0 | 769f80b5bcb4, 35af0fd88338 |
| Rust | http | 1.5.0 | MIT OR Apache-2.0 | a7e117f398da, f47894ff9c86 |
| Rust | http-body | 1.1.0 | MIT | 57f841bc9767 |
| Rust | http-body-util | 0.1.5 | MIT | 57f841bc9767 |
| Rust | httparse | 1.10.1 | MIT OR Apache-2.0 | 769f80b5bcb4, 8502803cebb3 |
| Rust | httpdate | 1.0.3 | MIT OR Apache-2.0 | 793b7448f5be, 8ee77b53f701 |
| Rust | hybrid-array | 0.4.15 | MIT OR Apache-2.0 | 59013a5c8d3a, a1aa15c3898d |
| Rust | hyper | 1.12.0 | MIT | 05f344491a7d |
| Rust | hyper-rustls | 0.27.10 | Apache-2.0 OR ISC OR MIT | 769f80b5bcb4, af6da3f3f6b4, a3320aa8d192 |
| Rust | hyper-util | 0.1.21 | MIT | e7d622e4783e |
| Rust | iana-time-zone | 0.1.65 | MIT OR Apache-2.0 | 9e009e8bcfbc, 3444712f3370 |
| Rust | ico | 0.6.0 | MIT | 95573f040b56 |
| Rust | icu_collections | 2.4.0 | Unicode-3.0 | cde87abe221f |
| Rust | icu_locale_core | 2.4.0 | Unicode-3.0 | cde87abe221f |
| Rust | icu_normalizer | 2.4.0 | Unicode-3.0 | cde87abe221f |
| Rust | icu_normalizer_data | 2.4.0 | Unicode-3.0 | cde87abe221f |
| Rust | icu_properties | 2.4.0 | Unicode-3.0 | cde87abe221f |
| Rust | icu_properties_data | 2.4.0 | Unicode-3.0 | cde87abe221f |
| Rust | icu_provider | 2.4.0 | Unicode-3.0 | cde87abe221f |
| Rust | ident_case | 1.0.1 | MIT/Apache-2.0 | 1847e0e06981 |
| Rust | idna | 1.1.0 | MIT OR Apache-2.0 | 769f80b5bcb4, 7a8093fb4a93 |
| Rust | idna_adapter | 1.2.2 | Apache-2.0 OR MIT | 769f80b5bcb4, 0d8a0aecbcba |
| Rust | if-addrs | 0.13.4 | MIT OR BSD-3-Clause | eb71eade89cd, b8777f2b9ad6 |
| Rust | indexmap | 1.9.3 | Apache-2.0 OR MIT | 769f80b5bcb4, 4f2ac128e429 |
| Rust | indexmap | 2.14.2 | Apache-2.0 OR MIT | 769f80b5bcb4, 4f2ac128e429 |
| Rust | infer | 0.22.0 | MIT | 7804ded9273b |
| Rust | ipnet | 2.12.2 | MIT OR Apache-2.0 | 66b593f9d328, c935506fff2e |
| Rust | is-docker | 0.2.0 | MIT | d9da1a97dd07 |
| Rust | is-wsl | 0.4.0 | MIT | d9da1a97dd07 |
| Rust | itoa | 1.0.19 | MIT OR Apache-2.0 | 95bd3988beee, 30fefc3a7d6a |
| Rust | jiff | 0.2.46 | Unlicense OR MIT | 65314a6c9668, 154c1af2b38e, ca2abdf69588 |
| Rust | jiff-core | 0.1.8 | Unlicense OR MIT | 65314a6c9668, 154c1af2b38e, ca2abdf69588 |
| Rust | jiff-tzdb | 0.1.10 | Unlicense OR MIT | 65314a6c9668, 154c1af2b38e, ca2abdf69588 |
| Rust | jiff-tzdb-platform | 0.1.3 | Unlicense OR MIT | 65314a6c9668, 154c1af2b38e, ca2abdf69588 |
| Rust | jni | 0.21.1 | MIT/Apache-2.0 | 769f80b5bcb4, 6c1dcd86d8ae |
| Rust | jni | 0.22.4 | MIT OR Apache-2.0 | 6c1dcd86d8ae, 769f80b5bcb4 |
| Rust | jni-macros | 0.22.4 | MIT OR Apache-2.0 | 6c1dcd86d8ae, 769f80b5bcb4 |
| Rust | jni-sys | 0.3.1 | MIT OR Apache-2.0 | c5accbbd8546, 3a771adcf280 |
| Rust | jni-sys | 0.4.1 | MIT OR Apache-2.0 | c5accbbd8546, 3a771adcf280 |
| Rust | jni-sys-macros | 0.4.1 | MIT OR Apache-2.0 | 3a771adcf280, c5accbbd8546 |
| Rust | json-patch | 4.2.0 | MIT/Apache-2.0 | c5accbbd8546, 19328c46c44f |
| Rust | jsonptr | 0.7.1 | MIT OR Apache-2.0 | ae8de7e1b783, 055a17110636 |
| Rust | keyboard-types | 0.8.3 | MIT OR Apache-2.0 | 769f80b5bcb4, 31dbbab009f1 |
| Rust | keyring-core | 1.1.0 | MIT OR Apache-2.0 | 6f77b6a48094, b5e6923cd7c0 |
| Rust | lazy_static | 1.5.1 | MIT OR Apache-2.0 | 769f80b5bcb4, 30fefc3a7d6a |
| Rust | libc | 0.2.191 | MIT OR Apache-2.0 | 95bd3988beee, c96302294382 |
| Rust | libsqlite3-sys | 0.40.0 | MIT | 6061b8ea5b16 |
| Rust | litemap | 0.8.3 | Unicode-3.0 | cde87abe221f |
| Rust | local-ip-address | 0.6.13 | MIT OR Apache-2.0 | a6e1c9d2e4cb, b6ef30b67d87 |
| Rust | lock_api | 0.4.14 | MIT OR Apache-2.0 | 769f80b5bcb4, 8d1f81ea4e87 |
| Rust | log | 0.4.35 | MIT OR Apache-2.0 | 769f80b5bcb4, 14435fbcd271 |
| Rust | lru-slab | 0.1.3 | MIT OR Apache-2.0 OR Zlib | 58d1e17ffe51, c9cf4d18fd9d, cebce11166dc |
| Rust | mailrs-ical | 2.2.0 | Apache-2.0 OR MIT | 0cbbf434f8f4, bc1ede59b9e6 |
| Rust | markup5ever | 0.39.0 | MIT OR Apache-2.0 | 769f80b5bcb4, 35af0fd88338 |
| Rust | markup5ever | 0.40.0 | MIT OR Apache-2.0 | 769f80b5bcb4, 35af0fd88338 |
| Rust | matchit | 0.7.3 | MIT AND BSD-3-Clause | 805009861c8c, 2f77e11b6c26 |
| Rust | mdns-sd | 0.11.5 | Apache-2.0 OR MIT | 148564005368, 2a365b163366 |
| Rust | memchr | 2.8.3 | Unlicense OR MIT | 65314a6c9668, 154c1af2b38e, ca2abdf69588 |
| Rust | mime | 0.3.18 | MIT OR Apache-2.0 | 769f80b5bcb4, a302dc760d97 |
| Rust | minimal-lexical | 0.2.1 | MIT/Apache-2.0 | c144680885b2, 30fefc3a7d6a, 7d4bef28325e |
| Rust | minisign-verify | 0.3.0 | MIT | 58f66933c7bb |
| Rust | miniz_oxide | 0.8.9 | MIT OR Zlib OR Apache-2.0 | 7427abc63036, 0cec06e0e55f, ac9859ce4e9a, eac3911cc3d4 |
| Rust | miniz_oxide | 0.9.1 | MIT OR Zlib OR Apache-2.0 | 7427abc63036, 0cec06e0e55f, ac9859ce4e9a, eac3911cc3d4 |
| Rust | mio | 1.2.5 | MIT | c804065b0956 |
| Rust | muda | 0.20.0 | Apache-2.0 OR MIT | 769f80b5bcb4, 859a90323b68, b99f9d43803f |
| Rust | ndk | 0.9.0 | MIT OR Apache-2.0 | 1847e0e06981, 43070e2d4e53 |
| Rust | ndk-context | 0.1.1 | MIT OR Apache-2.0 | 1847e0e06981, 43070e2d4e53 |
| Rust | ndk-sys | 0.6.0+11769913 | MIT OR Apache-2.0 | 1847e0e06981, 43070e2d4e53 |
| Rust | new_debug_unreachable | 1.0.6 | MIT | 42d8a095dbff |
| Rust | nom | 7.1.3 | MIT | e9f8a16f9ed6 |
| Rust | num-bigint | 0.4.8 | MIT OR Apache-2.0 | 769f80b5bcb4, 14435fbcd271 |
| Rust | num-conv | 0.2.2 | MIT OR Apache-2.0 | 0cec06e0e55f, 4d83b119f786 |
| Rust | num-integer | 0.1.47 | MIT OR Apache-2.0 | 769f80b5bcb4, 14435fbcd271 |
| Rust | num-traits | 0.2.19 | MIT OR Apache-2.0 | 769f80b5bcb4, 14435fbcd271 |
| Rust | num_enum | 0.7.6 | BSD-3-Clause OR MIT OR Apache-2.0 | 95bd3988beee, 882b129495bc, 30fefc3a7d6a |
| Rust | num_enum_derive | 0.7.6 | BSD-3-Clause OR MIT OR Apache-2.0 | 95bd3988beee, 882b129495bc, 30fefc3a7d6a |
| Rust | oid-registry | 0.8.1 | MIT OR Apache-2.0 | 769f80b5bcb4, 9206df1d7be3 |
| Rust | once_cell | 1.21.4 | MIT OR Apache-2.0 | 769f80b5bcb4, 30fefc3a7d6a |
| Rust | open | 5.4.5 | MIT | c3ca23514163 |
| Rust | option-ext | 0.2.0 | MPL-2.0 | fb72181dd024 |
| Rust | parking_lot | 0.12.5 | MIT OR Apache-2.0 | 769f80b5bcb4, 8d1f81ea4e87 |
| Rust | parking_lot_core | 0.9.12 | MIT OR Apache-2.0 | 769f80b5bcb4, 8d1f81ea4e87 |
| Rust | pem | 4.0.0 | MIT | fd270b8c59ed |
| Rust | percent-encoding | 2.3.2 | MIT OR Apache-2.0 | 769f80b5bcb4, 7a8093fb4a93 |
| Rust | phf | 0.12.1 | MIT | ec5d7c323662 |
| Rust | phf | 0.13.1 | MIT | ec5d7c323662 |
| Rust | phf | 0.14.0 | MIT | ec5d7c323662 |
| Rust | phf_generator | 0.13.1 | MIT | ec5d7c323662 |
| Rust | phf_generator | 0.14.0 | MIT | ec5d7c323662 |
| Rust | phf_macros | 0.13.1 | MIT | ec5d7c323662 |
| Rust | phf_macros | 0.14.0 | MIT | ec5d7c323662 |
| Rust | phf_shared | 0.12.1 | MIT | ec5d7c323662 |
| Rust | phf_shared | 0.13.1 | MIT | ec5d7c323662 |
| Rust | phf_shared | 0.14.0 | MIT | ec5d7c323662 |
| Rust | pin-project-lite | 0.2.19 | Apache-2.0 OR MIT | 0cec06e0e55f, 30fefc3a7d6a |
| Rust | plist | 1.10.4 | MIT | 5b0ae40d1a35 |
| Rust | png | 0.18.1 | MIT OR Apache-2.0 | 769f80b5bcb4, 80cdd90699e4 |
| Rust | polling | 2.8.0 | Apache-2.0 OR MIT | 769f80b5bcb4, 30fefc3a7d6a |
| Rust | potential_utf | 0.1.6 | Unicode-3.0 | cde87abe221f |
| Rust | powerfmt | 0.2.1 | MIT OR Apache-2.0 | 583e9c5fd9a9, 6e972f314e81 |
| Rust | precomputed-hash | 0.1.1 | MIT | 695de7436b47 |
| Rust | proc-macro-crate | 3.5.0 | MIT OR Apache-2.0 | 3c160092b803, 30fefc3a7d6a |
| Rust | proc-macro2 | 1.0.107 | MIT OR Apache-2.0 | 95bd3988beee, 30fefc3a7d6a |
| Rust | quick-xml | 0.42.0 | MIT | 12bfa73c9eac |
| Rust | quinn | 0.11.12 | MIT OR Apache-2.0 | 43070e2d4e53, 05fa1ba3228a |
| Rust | quinn-proto | 0.11.19 | MIT OR Apache-2.0 | 43070e2d4e53, 05fa1ba3228a |
| Rust | quinn-udp | 0.5.16 | MIT OR Apache-2.0 | 43070e2d4e53, 05fa1ba3228a |
| Rust | quote | 1.0.47 | MIT OR Apache-2.0 | 95bd3988beee, 30fefc3a7d6a |
| Rust | rand | 0.10.4 | MIT OR Apache-2.0 | 2411d70acb18, 6508cf9942b4, cc367a7134c2 |
| Rust | rand_core | 0.10.1 | MIT OR Apache-2.0 | c9027c55c930, 60fd4b5e1281, 704f0e5f1c84 |
| Rust | rand_pcg | 0.10.3 | MIT OR Apache-2.0 | 2411d70acb18, 60fd4b5e1281, c3df7fccc8e5 |
| Rust | raw-window-handle | 0.6.2 | MIT OR Apache-2.0 OR Zlib | 0cec06e0e55f, aa69fda6dd94, 81976b4834c3 |
| Rust | rcgen | 0.14.10 | MIT OR Apache-2.0 | acce84ab5a3a |
| Rust | ref-cast | 1.0.27 | MIT OR Apache-2.0 | 95bd3988beee, 30fefc3a7d6a |
| Rust | ref-cast-impl | 1.0.27 | MIT OR Apache-2.0 | 95bd3988beee, 30fefc3a7d6a |
| Rust | regex | 1.13.2 | MIT OR Apache-2.0 | 769f80b5bcb4, 14435fbcd271 |
| Rust | regex-automata | 0.4.19 | MIT OR Apache-2.0 | 769f80b5bcb4, 14435fbcd271 |
| Rust | regex-syntax | 0.8.12 | MIT OR Apache-2.0 | 769f80b5bcb4, 14435fbcd271 |
| Rust | reqwest | 0.12.28 | MIT OR Apache-2.0 | 2db114247fb5, 54987d63f266 |
| Rust | reqwest | 0.13.5 | MIT OR Apache-2.0 | 2db114247fb5, bde59a7e336f |
| Rust | ring | 0.17.14 | Apache-2.0 AND ISC | edb9c6dbff46, f3ba8fc296a9, 07414b6c33f3 |
| Rust | rrule | 0.14.0 | MIT OR Apache-2.0 | 692d9b60f226, b7ddf042a93d |
| Rust | rusqlite | 0.43.0 | MIT | 6061b8ea5b16 |
| Rust | rustc-hash | 2.1.3 | Apache-2.0 OR MIT | 95bd3988beee, 30fefc3a7d6a |
| Rust | rusticata-macros | 4.1.0 | MIT/Apache-2.0 | 769f80b5bcb4, 9206df1d7be3 |
| Rust | rustls | 0.23.46 | Apache-2.0 OR ISC OR MIT | 769f80b5bcb4, af6da3f3f6b4, a3320aa8d192 |
| Rust | rustls-pki-types | 1.16.0 | MIT OR Apache-2.0 | 925e846006fd, c5e7f780f961 |
| Rust | rustls-platform-verifier | 0.7.1 | MIT OR Apache-2.0 | 43070e2d4e53, 6205904d5539 |
| Rust | rustls-platform-verifier-android | 0.2.0 | MIT OR Apache-2.0 | 6205904d5539, 43070e2d4e53 |
| Rust | rustls-webpki | 0.103.17 | ISC | 3ac27594ed56 |
| Rust | rustversion | 1.0.23 | MIT OR Apache-2.0 | 95bd3988beee, 30fefc3a7d6a |
| Rust | ryu | 1.0.23 | Apache-2.0 OR BSL-1.0 | 95bd3988beee, 8d8291caf1ce |
| Rust | same-file | 1.0.6 | Unlicense/MIT | 65314a6c9668, 739620ea44ad, ca2abdf69588 |
| Rust | schemars | 0.8.22 | MIT | 1ddb39b2b497 |
| Rust | schemars | 0.9.0 | MIT | 1ddb39b2b497 |
| Rust | schemars | 1.2.3 | MIT | 1ddb39b2b497 |
| Rust | schemars_derive | 0.8.22 | MIT | 1ddb39b2b497 |
| Rust | scopeguard | 1.2.0 | MIT OR Apache-2.0 | 769f80b5bcb4, 1a6aa2616e74 |
| Rust | scraper | 0.29.0 | ISC | 1480f3f404a7 |
| Rust | selectors | 0.38.0 | MPL-2.0 | c76f740d1521 |
| Rust | selectors | 0.41.0 | MPL-2.0 | c76f740d1521 |
| Rust | semver | 1.0.28 | MIT OR Apache-2.0 | 95bd3988beee, 30fefc3a7d6a |
| Rust | serde | 1.0.229 | MIT OR Apache-2.0 | 95bd3988beee, 30fefc3a7d6a |
| Rust | serde-untagged | 0.1.9 | MIT OR Apache-2.0 | 95bd3988beee, 30fefc3a7d6a |
| Rust | serde_core | 1.0.229 | MIT OR Apache-2.0 | 95bd3988beee, 30fefc3a7d6a |
| Rust | serde_derive | 1.0.229 | MIT OR Apache-2.0 | 95bd3988beee, 30fefc3a7d6a |
| Rust | serde_derive_internals | 0.29.1 | MIT OR Apache-2.0 | 95bd3988beee, 30fefc3a7d6a |
| Rust | serde_json | 1.0.154 | MIT OR Apache-2.0 | 95bd3988beee, 30fefc3a7d6a |
| Rust | serde_path_to_error | 0.1.20 | MIT OR Apache-2.0 | 95bd3988beee, 30fefc3a7d6a |
| Rust | serde_repr | 0.1.21 | MIT OR Apache-2.0 | 95bd3988beee, 30fefc3a7d6a |
| Rust | serde_spanned | 1.1.3 | MIT OR Apache-2.0 | 4e3938f8fe5d, 4498464c2864 |
| Rust | serde_urlencoded | 0.7.1 | MIT/Apache-2.0 | 95bd3988beee, b5dae9532426 |
| Rust | serde_with | 3.24.0 | MIT OR Apache-2.0 | 769f80b5bcb4, fdd1c2117bcf |
| Rust | serde_with_macros | 3.24.0 | MIT OR Apache-2.0 | 769f80b5bcb4, fdd1c2117bcf |
| Rust | serialize-to-javascript | 0.1.2 | MIT OR Apache-2.0 | 43070e2d4e53, 777eb7417541 |
| Rust | serialize-to-javascript-impl | 0.1.2 | MIT OR Apache-2.0 | 43070e2d4e53, 777eb7417541 |
| Rust | servo_arc | 0.4.3 | MIT OR Apache-2.0 | 769f80b5bcb4, 30fefc3a7d6a |
| Rust | servo_arc | 0.5.0 | MIT OR Apache-2.0 | 769f80b5bcb4, 30fefc3a7d6a |
| Rust | sha2 | 0.10.9 | MIT OR Apache-2.0 | 59013a5c8d3a, 4031faf6212e |
| Rust | sha2 | 0.11.1 | MIT OR Apache-2.0 | 59013a5c8d3a, 535a6aa345e8 |
| Rust | signal-hook-registry | 1.4.8 | MIT OR Apache-2.0 | 769f80b5bcb4, aaac889d0a4a |
| Rust | simd-adler32 | 0.3.10 | MIT | 627eff66d6c4 |
| Rust | simd_cesu8 | 1.2.0 | Apache-2.0 OR MIT | 769f80b5bcb4, 30fefc3a7d6a |
| Rust | simdutf8 | 0.1.5 | MIT OR Apache-2.0 | 0cec06e0e55f, 1847e0e06981 |
| Rust | siphasher | 1.0.4 | MIT OR Apache-2.0 | 24e26e8fb783, 58d1e17ffe51, 21a2121221d2 |
| Rust | slab | 0.4.12 | MIT | 12c7116c4425 |
| Rust | smallvec | 1.16.6 | MIT OR Apache-2.0 | 769f80b5bcb4, 7f194ae45c25 |
| Rust | socket2 | 0.5.10 | MIT OR Apache-2.0 | 769f80b5bcb4, 84e1bbfebd74 |
| Rust | socket2 | 0.6.5 | MIT OR Apache-2.0 | 769f80b5bcb4, 84e1bbfebd74 |
| Rust | softbuffer | 0.4.8 | MIT OR Apache-2.0 | 1fc3bc7f4a1b, f8babf2965a4 |
| Rust | spin | 0.9.9 | MIT | 6ac8711fb340 |
| Rust | stable_deref_trait | 1.2.1 | MIT OR Apache-2.0 | 769f80b5bcb4, 5e05b024f653 |
| Rust | static_assertions | 1.1.0 | MIT OR Apache-2.0 | 58d1e17ffe51, 95a6a71a30f3 |
| Rust | string_cache | 0.11.0 | MIT OR Apache-2.0 | 769f80b5bcb4, 3bfacc197ff2 |
| Rust | string_cache | 0.9.0 | MIT OR Apache-2.0 | 769f80b5bcb4, 3bfacc197ff2 |
| Rust | strsim | 0.11.1 | MIT | 8fd8980cab89 |
| Rust | subtle | 2.6.1 | BSD-3-Clause | 24fa06d8eae3 |
| Rust | syn | 2.0.119 | MIT OR Apache-2.0 | 95bd3988beee, 30fefc3a7d6a |
| Rust | syn | 3.0.10 | MIT OR Apache-2.0 | 95bd3988beee, 30fefc3a7d6a |
| Rust | sync_wrapper | 1.0.2 | Apache-2.0 | 0cec06e0e55f |
| Rust | synstructure | 0.13.2 | MIT | 3a036676ec8c |
| Rust | synstructure | 0.14.0 | MIT | 3a036676ec8c |
| Rust | tao | 0.37.2 | Apache-2.0 | 6dc0e068dcf3, 28694f36acab |
| Rust | tao-macros | 0.1.4 | MIT OR Apache-2.0 | 769f80b5bcb4, 26e6f69cf1f6, 1d5680a70055 |
| Rust | tauri | 2.12.7 | Apache-2.0 OR MIT | 0cec06e0e55f, 89ff9689dcf9 |
| Rust | tauri-codegen | 2.7.6 | Apache-2.0 OR MIT | 0cec06e0e55f, 89ff9689dcf9 |
| Rust | tauri-macros | 2.7.6 | Apache-2.0 OR MIT | 0cec06e0e55f, 89ff9689dcf9 |
| Rust | tauri-plugin-opener | 2.7.2 | Apache-2.0 OR MIT | eb8a6c846304, 0cec06e0e55f, 89ff9689dcf9 |
| Rust | tauri-plugin-updater | 2.14.1 | Apache-2.0 OR MIT | eb8a6c846304, 0cec06e0e55f, 89ff9689dcf9 |
| Rust | tauri-runtime | 2.12.4 | Apache-2.0 OR MIT | 0cec06e0e55f, 89ff9689dcf9 |
| Rust | tauri-runtime-wry | 2.12.5 | Apache-2.0 OR MIT | 0cec06e0e55f, 89ff9689dcf9 |
| Rust | tauri-utils | 2.10.4 | Apache-2.0 OR MIT | 0cec06e0e55f, 89ff9689dcf9 |
| Rust | tempfile | 3.27.0 | MIT OR Apache-2.0 | 769f80b5bcb4, 7bdd5c5e8ad0 |
| Rust | tendril | 0.5.1 | MIT OR Apache-2.0 | 769f80b5bcb4, dfa7fbad0178 |
| Rust | thiserror | 1.0.69 | MIT OR Apache-2.0 | 95bd3988beee, 30fefc3a7d6a |
| Rust | thiserror | 2.0.21 | MIT OR Apache-2.0 | 95bd3988beee, 30fefc3a7d6a |
| Rust | thiserror-impl | 1.0.69 | MIT OR Apache-2.0 | 95bd3988beee, 30fefc3a7d6a |
| Rust | thiserror-impl | 2.0.21 | MIT OR Apache-2.0 | 95bd3988beee, 30fefc3a7d6a |
| Rust | time | 0.3.55 | MIT OR Apache-2.0 | 0cec06e0e55f, 7fdbca77dec6 |
| Rust | time-core | 0.1.9 | MIT OR Apache-2.0 | 0cec06e0e55f, 7fdbca77dec6 |
| Rust | time-macros | 0.2.32 | MIT OR Apache-2.0 | 0cec06e0e55f, 7fdbca77dec6 |
| Rust | tinystr | 0.8.5 | Unicode-3.0 | cde87abe221f |
| Rust | tinyvec | 1.13.3 | Zlib OR Apache-2.0 OR MIT | 58d1e17ffe51, bccaa8b6c09f, 943f36fd309f |
| Rust | tokio | 1.54.1 | MIT | 3e1bef82aa0d |
| Rust | tokio-macros | 2.7.2 | MIT | c0fdcda1a4ff |
| Rust | tokio-rustls | 0.26.6 | MIT OR Apache-2.0 | 720304e6515d, 1b0258c48739 |
| Rust | tokio-util | 0.7.20 | MIT | 3e1bef82aa0d |
| Rust | toml | 1.2.1+spec-1.1.0 | MIT OR Apache-2.0 | 4e3938f8fe5d, 4498464c2864 |
| Rust | toml_datetime | 1.1.3+spec-1.1.0 | MIT OR Apache-2.0 | 4e3938f8fe5d, 4498464c2864 |
| Rust | toml_edit | 0.25.19+spec-1.1.0 | MIT OR Apache-2.0 | 4e3938f8fe5d, 4498464c2864 |
| Rust | toml_parser | 1.1.5+spec-1.1.0 | MIT OR Apache-2.0 | 4e3938f8fe5d, 4498464c2864 |
| Rust | toml_writer | 1.2.0+spec-1.1.0 | MIT OR Apache-2.0 | 4e3938f8fe5d, 4498464c2864 |
| Rust | tower | 0.5.3 | MIT | da6b30502bad |
| Rust | tower-http | 0.6.11 | MIT | edd4b164997f |
| Rust | tower-layer | 0.3.3 | MIT | da6b30502bad |
| Rust | tower-service | 0.3.3 | MIT | da6b30502bad |
| Rust | tracing | 0.1.44 | MIT | c1e08ee9a728 |
| Rust | tracing-attributes | 0.1.31 | MIT | c1e08ee9a728 |
| Rust | tracing-core | 0.1.36 | MIT | c1e08ee9a728 |
| Rust | tray-icon | 0.25.1 | MIT OR Apache-2.0 | 769f80b5bcb4, 859a90323b68, 6c1e5d0ccf5e |
| Rust | try-lock | 0.2.5 | MIT | 381f992f70f7 |
| Rust | typed-path | 0.13.0 | MIT OR Apache-2.0 | 95bd3988beee, 30fefc3a7d6a |
| Rust | typeid | 1.0.3 | MIT OR Apache-2.0 | 95bd3988beee, 30fefc3a7d6a |
| Rust | typenum | 1.20.1 | MIT OR Apache-2.0 | db11fec99467, 516b24e051bf, 87ebb37988ef |
| Rust | unicode-ident | 1.0.27 | (MIT OR Apache-2.0) AND Unicode-3.0 | 95bd3988beee, 30fefc3a7d6a, 361d79129578 |
| Rust | unicode-segmentation | 1.13.3 | MIT OR Apache-2.0 | 20cec30ad778, 769f80b5bcb4, 033a9383ff21 |
| Rust | untrusted | 0.9.0 | ISC | a1fff3442978 |
| Rust | url | 2.5.9 | MIT OR Apache-2.0 | 769f80b5bcb4, 7a8093fb4a93 |
| Rust | urlpattern | 0.6.0 | MIT | f2459c4b106b |
| Rust | utf8_iter | 1.1.0 | Apache-2.0 OR MIT | 76c0e37c107d, 58d1e17ffe51, 7dc2f6402447 |
| Rust | utf_types | 1.0.0 | Apache-2.0 OR MIT | 48fb3f740d15, 58d1e17ffe51, 7dc2f6402447 |
| Rust | uuid | 1.29.3 | Apache-2.0 OR MIT | 769f80b5bcb4, 11cd7e6caed4 |
| Rust | walkdir | 2.5.0 | Unlicense/MIT | 65314a6c9668, 154c1af2b38e, ca2abdf69588 |
| Rust | want | 0.3.2 | MIT | f7dfffe03f9f |
| Rust | web-time | 1.1.0 | MIT OR Apache-2.0 | ca028ef321c3, 32ae0b6c9e4c |
| Rust | web_atoms | 0.2.6 | MIT OR Apache-2.0 | 769f80b5bcb4, 35af0fd88338 |
| Rust | web_atoms | 0.3.0 | MIT OR Apache-2.0 | 769f80b5bcb4, 35af0fd88338 |
| Rust | webpki-roots | 1.0.12 | CDLA-Permissive-2.0 | d30183ec6610 |
| Rust | webview2-com | 0.39.1 | MIT | 008f1b11c6d1 |
| Rust | webview2-com-macros | 0.8.1 | MIT | 008f1b11c6d1 |
| Rust | webview2-com-sys | 0.39.1 | MIT | 008f1b11c6d1 |
| Rust | winapi-util | 0.1.11 | Unlicense OR MIT | 65314a6c9668, 739620ea44ad, ca2abdf69588 |
| Rust | window-vibrancy | 0.8.1 | Apache-2.0 OR MIT | 769f80b5bcb4, b46700117441, bb8278137f73 |
| Rust | windows | 0.62.2 | MIT OR Apache-2.0 | 72de958052e4, d9a1b1e30d63 |
| Rust | windows-collections | 0.3.2 | MIT OR Apache-2.0 | 72de958052e4, d9a1b1e30d63 |
| Rust | windows-core | 0.62.2 | MIT OR Apache-2.0 | 72de958052e4, d9a1b1e30d63 |
| Rust | windows-future | 0.3.2 | MIT OR Apache-2.0 | 72de958052e4, d9a1b1e30d63 |
| Rust | windows-implement | 0.60.2 | MIT OR Apache-2.0 | 72de958052e4, d9a1b1e30d63 |
| Rust | windows-interface | 0.59.3 | MIT OR Apache-2.0 | 72de958052e4, d9a1b1e30d63 |
| Rust | windows-link | 0.2.1 | MIT OR Apache-2.0 | 72de958052e4, d9a1b1e30d63 |
| Rust | windows-native-keyring-store | 1.1.0 | MIT OR Apache-2.0 | 6f77b6a48094, b5e6923cd7c0 |
| Rust | windows-numerics | 0.3.1 | MIT OR Apache-2.0 | 72de958052e4, d9a1b1e30d63 |
| Rust | windows-registry | 0.6.1 | MIT OR Apache-2.0 | 72de958052e4, d9a1b1e30d63 |
| Rust | windows-result | 0.4.1 | MIT OR Apache-2.0 | 72de958052e4, d9a1b1e30d63 |
| Rust | windows-strings | 0.5.1 | MIT OR Apache-2.0 | 72de958052e4, d9a1b1e30d63 |
| Rust | windows-sys | 0.48.0 | MIT OR Apache-2.0 | 72de958052e4, d9a1b1e30d63 |
| Rust | windows-sys | 0.52.0 | MIT OR Apache-2.0 | 72de958052e4, d9a1b1e30d63 |
| Rust | windows-sys | 0.59.0 | MIT OR Apache-2.0 | 72de958052e4, d9a1b1e30d63 |
| Rust | windows-sys | 0.61.2 | MIT OR Apache-2.0 | 72de958052e4, d9a1b1e30d63 |
| Rust | windows-targets | 0.48.5 | MIT OR Apache-2.0 | 72de958052e4, d9a1b1e30d63 |
| Rust | windows-targets | 0.52.6 | MIT OR Apache-2.0 | 72de958052e4, d9a1b1e30d63 |
| Rust | windows-threading | 0.2.1 | MIT OR Apache-2.0 | 72de958052e4, d9a1b1e30d63 |
| Rust | windows-version | 0.1.7 | MIT OR Apache-2.0 | 72de958052e4, d9a1b1e30d63 |
| Rust | windows_x86_64_msvc | 0.48.5 | MIT OR Apache-2.0 | 72de958052e4, d9a1b1e30d63 |
| Rust | windows_x86_64_msvc | 0.52.6 | MIT OR Apache-2.0 | 72de958052e4, d9a1b1e30d63 |
| Rust | winnow | 1.0.5 | MIT | 8793aa4141de |
| Rust | writeable | 0.6.4 | Unicode-3.0 | cde87abe221f |
| Rust | wry | 0.57.2 | Apache-2.0 OR MIT | 769f80b5bcb4, 86eb6a41ef64, 26235c41e314 |
| Rust | x509-parser | 0.18.1 | MIT OR Apache-2.0 | 769f80b5bcb4, 9206df1d7be3 |
| Rust | yasna | 0.6.0 | MIT OR Apache-2.0 | 769f80b5bcb4, 02273814a856 |
| Rust | yoke | 0.8.4 | Unicode-3.0 | cde87abe221f |
| Rust | yoke-derive | 0.8.4 | Unicode-3.0 | cde87abe221f |
| Rust | zerofrom | 0.1.8 | Unicode-3.0 | cde87abe221f |
| Rust | zerofrom-derive | 0.1.8 | Unicode-3.0 | cde87abe221f |
| Rust | zeroize | 1.9.2 | Apache-2.0 OR MIT | 58d1e17ffe51, 836ed921bbad |
| Rust | zeroize_derive | 1.5.0 | Apache-2.0 OR MIT | 58d1e17ffe51, 1038b7737a0a |
| Rust | zerotrie | 0.2.5 | Unicode-3.0 | cde87abe221f |
| Rust | zerovec | 0.11.9 | Unicode-3.0 | cde87abe221f |
| Rust | zerovec-derive | 0.11.7 | Unicode-3.0 | cde87abe221f |
| Rust | zip | 9.9.0 | MIT | 6ac8711fb340 |
| Rust | zlib-rs | 0.6.8 | Zlib | 1a7d409d5142 |
| Rust | zmij | 1.0.23 | MIT | 30fefc3a7d6a |
| npm | @tauri-apps/api | 2.12.5 | Apache-2.0 OR MIT | 0cec06e0e55f, 89ff9689dcf9 |
| npm | ansi-regex | 5.0.1 | MIT | c9808a775260 |
| npm | ansi-styles | 4.3.0 | MIT | c9808a775260 |
| npm | camelcase | 5.3.1 | MIT | c9808a775260 |
| npm | cliui | 6.0.0 | ISC | a6eaa92256a7 |
| npm | color-convert | 2.0.1 | MIT | 4dfe9982abdf |
| npm | color-name | 1.1.4 | MIT | 7357445bac39 |
| npm | decamelize | 1.2.0 | MIT | 2bc4beb49d48 |
| npm | dijkstrajs | 1.0.3 | MIT | 21db4bb6e312 |
| npm | emoji-regex | 8.0.0 | MIT | e7f14c40a4fc |
| npm | find-up | 4.1.0 | MIT | c9808a775260 |
| npm | framer-motion | 11.18.2 | MIT | aac842346e33 |
| npm | get-caller-file | 2.0.5 | ISC | bd9ddf4af1ab |
| npm | is-fullwidth-code-point | 3.0.0 | MIT | c9808a775260 |
| npm | jsqr | 1.4.0 | Apache-2.0 | c5accbbd8546 |
| npm | locate-path | 5.0.0 | MIT | c9808a775260 |
| npm | lucide-react | 0.460.0 | ISC | 092a9de2ea14 |
| npm | motion-dom | 11.18.1 | MIT | bb59eb35f694 |
| npm | motion-utils | 11.18.1 | MIT | bb59eb35f694 |
| npm | p-limit | 2.3.0 | MIT | c9808a775260 |
| npm | p-locate | 4.1.0 | MIT | c9808a775260 |
| npm | p-try | 2.2.0 | MIT | c9808a775260 |
| npm | path-exists | 4.0.0 | MIT | c9808a775260 |
| npm | pngjs | 5.0.0 | MIT | 87ddba564a59 |
| npm | qrcode | 1.5.4 | MIT | e5a8da5b43b0 |
| npm | react | 19.3.1 | MIT | cf9b17822d1f |
| npm | react-dom | 19.3.1 | MIT | cf9b17822d1f |
| npm | require-directory | 2.1.1 | MIT | c775538d3e7f |
| npm | require-main-filename | 2.0.0 | ISC | 59f5ade0fa9a |
| npm | scheduler | 0.28.0 | MIT | cf9b17822d1f |
| npm | set-blocking | 2.0.0 | ISC | 59f5ade0fa9a |
| npm | string-width | 4.2.3 | MIT | c9808a775260 |
| npm | strip-ansi | 6.0.1 | MIT | c9808a775260 |
| npm | tslib | 2.9.1 | 0BSD | 0e8d2550baea |
| npm | which-module | 2.0.1 | ISC | 0a540eaff38c |
| npm | wrap-ansi | 6.2.0 | MIT | c9808a775260 |
| npm | y18n | 4.0.3 | ISC | b9cc78972af8 |
| npm | yargs | 15.4.1 | MIT | f5b5e0e777c1 |
| npm | yargs-parser | 18.1.3 | ISC | 59f5ade0fa9a |

Для пакетов без текста в crate использованы фиксированные upstream-ревизии и текст Mozilla Public License 2.0. Для компонентов MPL сохраняй уведомления и доступ к соответствующим исходникам покрытых файлов.
