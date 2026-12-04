use serde::Deserialize;

#[derive(Deserialize)]
struct Project { github_organization: String, github_repository: String }

fn project() -> Result<Project, String> {
    serde_json::from_str(include_str!("../../release-config.json")).map_err(|error| error.to_string())
}

#[tauri::command]
pub async fn check_release_metadata(preview: Option<bool>) -> Result<Option<serde_json::Value>, String> {
    let project = project()?;
    let preview = preview.unwrap_or(false);
    let client = reqwest::Client::builder().user_agent("SXUni")
        .redirect(reqwest::redirect::Policy::none())
        .timeout(std::time::Duration::from_secs(10))
        .build().map_err(|error| error.to_string())?;
    let path = if preview { "?per_page=30" } else { "/latest" };
    let response = client.get(format!("https://api.github.com/repos/{}/{}/releases{path}",
        project.github_organization, project.github_repository)).send().await
        .map_err(|error| if error.is_timeout() { "GitHub не ответил вовремя" } else { "Не удалось связаться с GitHub" })?;
    if response.status() == reqwest::StatusCode::NOT_FOUND { return Ok(None); }
    let body: serde_json::Value = response.error_for_status().map_err(|error| error.to_string())?
        .json().await.map_err(|error| error.to_string())?;
    let body = if preview {
        let Some(release) = body.as_array().and_then(|items| items.iter().find(|r| r["draft"] == false && r["prerelease"] == true))
            else { return Ok(None) };
        release
    } else { &body };
    if body["draft"] != false || body["prerelease"] != preview { return Ok(None); }
    let Some(tag) = body["tag_name"].as_str() else { return Err("GitHub вернул релиз без версии".into()) };
    Ok(Some(serde_json::json!({ "tag": tag, "notes": body["body"].as_str().unwrap_or_default(),
        "assets": body["assets"].as_array().into_iter().flatten().map(|asset| {
            serde_json::json!({ "name": asset["name"], "size": asset["size"] })
        }).collect::<Vec<_>>() })))
}

#[cfg(target_os = "windows")]
pub struct WindowsPackage(tauri_plugin_updater::Update, Vec<u8>);

#[derive(Default)]
pub struct Installer {
    active: tokio::sync::Mutex<()>,
    cancel: std::sync::Mutex<Option<tokio::sync::oneshot::Sender<()>>>,
    #[cfg(target_os = "windows")]
    staged: std::sync::Mutex<Option<WindowsPackage>>,
}

#[tauri::command]
pub async fn stage_windows_update(app: tauri::AppHandle, tag: String, preview: bool,
    progress: tauri::ipc::Channel<(u64, Option<u64>)>) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        use tauri::Manager;
        use tauri_plugin_updater::UpdaterExt;
        let state = app.state::<Installer>();
        let _active = state.active.try_lock().map_err(|_| "Загрузка уже запущена")?;
        let key = option_env!("SXUNI_WINDOWS_UPDATER_PUBLIC_KEY").filter(|key| !key.trim().is_empty())
            .ok_or("В сборке отсутствует публичный ключ Windows Updater")?;
        let version = tag.strip_prefix('v').unwrap_or(&tag);
        if tag.is_empty() || tag.len() > 80 || !tag.bytes().all(|c| c.is_ascii_alphanumeric() || b".-+".contains(&c)) {
            return Err("Некорректная версия обновления".into());
        }
        let project = project()?;
        let endpoint = format!("https://github.com/{}/{}/releases/download/{tag}/{}",
            project.github_organization, project.github_repository, if preview { "preview.json" } else { "latest.json" });
        let updater = app.updater_builder().pubkey(key.trim())
            .endpoints(vec![endpoint.parse::<tauri::Url>().map_err(|error| error.to_string())?])
            .map_err(|error| error.to_string())?
            .timeout(std::time::Duration::from_secs(90))
            .version_comparator(move |current, remote| remote.version > current && remote.version.pre.is_empty() != preview)
            .configure_client(|client| client.https_only(true))
            .build().map_err(|error| error.to_string())?;
        let (send, receive) = tokio::sync::oneshot::channel();
        *state.staged.lock().map_err(|error| error.to_string())? = None;
        *state.cancel.lock().map_err(|error| error.to_string())? = Some(send);
        let result: Result<WindowsPackage, String> = tokio::select! {
            biased;
            _ = receive => Err(String::from("Загрузка отменена")),
            result = async {
                let update = updater.check().await.map_err(|error| error.to_string())?.ok_or("Совместимое обновление не найдено")?;
                if update.version != version || update.download_url.scheme() != "https"
                    || update.download_url.host_str() != Some("github.com")
                    || !update.download_url.path().starts_with(&format!("/{}/{}/releases/download/{tag}/", project.github_organization, project.github_repository)) {
                    return Err("Пакет обновления не соответствует выбранному релизу".into());
                }
                let mut received = 0u64;
                let bytes = update.download(|size, total| {
                    received += size as u64;
                    let _ = progress.send((received, total));
                }, || {}).await.map_err(|error| error.to_string())?;
                Ok(WindowsPackage(update, bytes))
            } => result,
        };
        state.cancel.lock().map_err(|error| error.to_string())?.take();
        *state.staged.lock().map_err(|error| error.to_string())? = Some(result?);
        Ok(())
    }
    #[cfg(not(target_os = "windows"))]
    { let _ = (app, tag, preview, progress); Err("Установка через Windows Updater недоступна на этой платформе".into()) }
}

#[tauri::command]
pub fn cancel_windows_update(app: tauri::AppHandle) {
    #[cfg(any(target_os = "windows", target_os = "android"))]
    {
        use tauri::Manager;
        if let Ok(mut cancel) = app.state::<Installer>().cancel.lock() {
            if let Some(send) = cancel.take() { let _ = send.send(()); }
        }
    }
    #[cfg(not(any(target_os = "windows", target_os = "android")))]
    let _ = app;
}

#[tauri::command]
pub fn install_windows_update(app: tauri::AppHandle) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        use tauri::Manager;
        let state = app.state::<Installer>();
        let mut staged = state.staged.lock().map_err(|error| error.to_string())?;
        let WindowsPackage(update, bytes) = staged.as_ref().ok_or("Сначала загрузи обновление")?;
        update.install(bytes).map_err(|error| error.to_string())?;
        staged.take();
        Ok(())
    }
    #[cfg(not(target_os = "windows"))]
    { let _ = app; Err("Windows Updater недоступен".into()) }
}

#[tauri::command]
pub async fn stage_android_update(app: tauri::AppHandle, tag: String, preview: bool,
    progress: tauri::ipc::Channel<(u64, Option<u64>)>) -> Result<(), String> {
    #[cfg(target_os = "android")]
    {
        use sha2::{Digest, Sha256};
        use tauri::Manager;
        use tokio::io::AsyncWriteExt;
        if tag.is_empty() || tag.len() > 80 || !tag.bytes().all(|c| c.is_ascii_alphanumeric() || b".-+".contains(&c)) {
            return Err("Некорректная версия обновления".into());
        }
        let state = app.state::<Installer>();
        let _active = state.active.try_lock().map_err(|_| "Загрузка уже запущена")?;
        let project = project()?;
        let (send, receive) = tokio::sync::oneshot::channel();
        let directory = app.path().app_cache_dir().map_err(|error| error.to_string())?.join("sxuni-update");
        tokio::fs::create_dir_all(&directory).await.map_err(|error| error.to_string())?;
        let temporary = directory.join("pending.part");
        let ready = directory.join("verified.apk");
        for path in [&temporary, &ready] {
            if let Err(error) = tokio::fs::remove_file(path).await {
                if error.kind() != std::io::ErrorKind::NotFound { return Err(error.to_string()); }
            }
        }
        *state.cancel.lock().map_err(|error| error.to_string())? = Some(send);
        let result: Result<(), String> = tokio::select! {
            biased;
            _ = receive => Err(String::from("Загрузка отменена")),
            result = async {
                let client = reqwest::Client::builder().user_agent("SXUni")
                    .timeout(std::time::Duration::from_secs(300))
                    .redirect(reqwest::redirect::Policy::custom(|hop| {
                        if hop.previous().len() >= 4 { return hop.error("Слишком много перенаправлений"); }
                        if hop.url().scheme() == "https" && matches!(hop.url().host_str(),
                            Some("release-assets.githubusercontent.com" | "objects.githubusercontent.com")) {
                            hop.follow()
                        } else { hop.error("Неожиданный адрес пакета") }
                    })).build().map_err(|error| error.to_string())?;
                let slug = format!("{}/{}", project.github_organization, project.github_repository);
                let mut endpoint = tauri::Url::parse(&format!("https://api.github.com/repos/{slug}/releases/tags/")).map_err(|error| error.to_string())?;
                endpoint.path_segments_mut().map_err(|_| "Некорректный адрес")?.pop_if_empty().push(&tag);
                let release: serde_json::Value = client.get(endpoint).send().await.and_then(reqwest::Response::error_for_status)
                    .map_err(|error| error.to_string())?.json().await.map_err(|error| error.to_string())?;
                if release["draft"] != false || release["tag_name"] != tag || release["prerelease"] != preview {
                    return Err("Релиз не совпадает с запросом".into());
                }
                let assets = release["assets"].as_array().ok_or("В релизе отсутствуют файлы")?;
                let mut matching = assets.iter().filter(|asset| asset["name"] == "SXUni-Android-arm64.apk");
                let asset = matching.next().filter(|_| matching.next().is_none()).ok_or("Совместимый APK не найден")?;
                let expected = asset["digest"].as_str().and_then(|value| value.strip_prefix("sha256:"))
                    .filter(|value| value.len() == 64 && value.bytes().all(|byte| byte.is_ascii_hexdigit()))
                    .ok_or("В GitHub отсутствует SHA-256 для APK")?;
                let total = asset["size"].as_u64().filter(|size| (1..=512_000_000).contains(size)).ok_or("Некорректный размер APK")?;
                let mut response = client.get(format!("https://github.com/{slug}/releases/download/{tag}/SXUni-Android-arm64.apk"))
                    .send().await.and_then(reqwest::Response::error_for_status).map_err(|error| error.to_string())?;
                let mut file = tokio::fs::OpenOptions::new().write(true).create_new(true).open(&temporary)
                    .await.map_err(|error| error.to_string())?;
                let mut digest = Sha256::new();
                let mut received = 0u64;
                while let Some(bytes) = response.chunk().await.map_err(|error| error.to_string())? {
                    received += bytes.len() as u64;
                    if received > total { return Err("Размер APK не совпадает".into()); }
                    digest.update(&bytes);
                    file.write_all(&bytes).await.map_err(|error| error.to_string())?;
                    let _ = progress.send((received, Some(total)));
                }
                if received != total || !format!("{:x}", digest.finalize()).eq_ignore_ascii_case(expected) {
                    return Err("Проверка SHA-256 APK не пройдена".into());
                }
                file.sync_all().await.map_err(|error| error.to_string())?;
                drop(file);
                tokio::fs::rename(&temporary, &ready).await.map_err(|error| error.to_string())
            } => result,
        };
        state.cancel.lock().map_err(|error| error.to_string())?.take();
        if result.is_err() { let _ = tokio::fs::remove_file(&temporary).await; }
        result
    }
    #[cfg(not(target_os = "android"))]
    { let _ = (app, tag, preview, progress); Err("Android Updater недоступен".into()) }
}

#[cfg(all(test, target_os = "windows"))]
mod tests {
    use tauri_plugin_updater::UpdaterExt;

    #[test]
    fn signed_package_rejects_modified_bytes_and_relabelled_version() {
        use base64::{engine::general_purpose::STANDARD, Engine};
        // Public test vector from tauri-plugin-updater 2.14.1 (MIT OR Apache-2.0).
        let public = "untrusted comment: minisign public key: A49EF4746FA6E6D7\nRWTX5qZvdPSepDGWg2bz8n6ArQnBMwgQK1geVosorcbLzcunD+KJ+cYe";
        let signature = "untrusted comment: signature from tauri secret key\nRUTX5qZvdPSepPF2zsjvP/L/TQtBLRnWRvaq+4omK1UEugtQp/USrGiI1v762sDy3id3aor7bRC9ETyeot6lMHHrWoZ5hjUM1Qc=\ntrusted comment: timestamp:1791649051\tfile:payload\tversion:2.0.0\nDDq2CLOEl5cQmC2eJRHlnZPVViOZsu1CjpPKQoei4A/XBfkDqGO0B+QMrcrHgEQ5qV3mne75tdFWhJpqUXh9AA==";
        let app = tauri::test::mock_builder().plugin(tauri_plugin_updater::Builder::new().build())
            .build(tauri::test::mock_context(tauri::test::noop_assets())).unwrap();
        let updater = app.updater_builder().pubkey(STANDARD.encode(public))
            .target("test-target").version_comparator(|_, remote| remote.version.major == 2)
            .build().unwrap();
        let manifest = |version| serde_json::json!({
            "version": version, "url": "https://example.com/test.exe", "signature": STANDARD.encode(signature)
        });
        let update = updater.restore_update(manifest("2.0.0")).unwrap().unwrap();
        update.verify(b"test").unwrap();
        assert!(update.verify(b"modified").is_err());
        assert!(updater.restore_update(manifest("2.0.1")).unwrap().unwrap().verify(b"test").is_err());
    }
}
