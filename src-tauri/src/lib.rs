pub mod ai;
pub mod calendar_ics;
pub mod db;
pub mod models;
pub mod providers;
mod profile_vault;
pub mod sync;
pub mod weather;
mod schedule_refresh;
mod release_metadata;
#[cfg(target_os = "windows")]
mod windows_notifications;

#[cfg(target_os = "windows")]
pub fn clear_windows_notifications() -> bool { windows_notifications::clear().is_ok() }

#[tauri::command]
async fn reschedule_windows_notifications(app: tauri::AppHandle, state: State<'_, AppState>) -> Result<bool, String> {
    #[cfg(target_os = "windows")]
    {
        let id = app.config().identifier.clone();
        let db = state.db.clone();
        tauri::async_runtime::spawn_blocking(move || windows_notifications::update(&id, &db))
            .await.map_err(|error| error.to_string())?
    }
    #[cfg(not(target_os = "windows"))]
    { let _ = (app, state); Ok(false) }
}

use crate::db::AppDatabase;
use crate::models::{
    AiChatMessage, AiTestResult, BootstrapState, CacheMetadata, CalendarEventItem, CityGeoResult,
    CustomMediaAssets, CustomParserConfig, Lesson, PeerDevice, SxUniBackup, SystemThemeInfo,
    UniGroupItem, UserProfile, WeatherForecast,
};
use crate::providers::{parse_imported_schedule, ProviderEngine};
use crate::sync::{
    discover_peers_combined, get_all_lan_ips, get_device_local_ip, spawn_lan_sync_daemon, SyncGrant, SYNC_PORT,
};
use chrono::Utc;
use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use tauri::{Manager, State};

pub struct AppState {
    pub db: Arc<AppDatabase>,
    pub vault: Option<Arc<sx_vault::Vault>>,
    pub provider_engine: ProviderEngine,
    pub sync_pin: Arc<Mutex<Option<SyncGrant>>>,
    transfers: Mutex<std::collections::HashMap<uuid::Uuid, Option<tokio::sync::oneshot::Sender<()>>>>,
    sync_trusted: Arc<sync::TrustStore>,
    pub sync_certificate: String,
    pub weather_cache: Arc<Mutex<Option<WeatherForecast>>>,
    ai_requests: Mutex<std::collections::HashMap<uuid::Uuid, tokio::sync::oneshot::Sender<()>>>,
    pub calendar_cache: Arc<Mutex<Vec<CalendarEventItem>>>,
}

fn encode_base64(bytes: &[u8]) -> String {
    const TABLE: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::with_capacity((bytes.len() + 2) / 3 * 4);
    for chunk in bytes.chunks(3) {
        let b0 = chunk[0] as u32;
        let b1 = if chunk.len() > 1 { chunk[1] as u32 } else { 0 };
        let b2 = if chunk.len() > 2 { chunk[2] as u32 } else { 0 };
        let n = (b0 << 16) | (b1 << 8) | b2;
        out.push(TABLE[((n >> 18) & 0x3F) as usize] as char);
        out.push(TABLE[((n >> 12) & 0x3F) as usize] as char);
        if chunk.len() > 1 {
            out.push(TABLE[((n >> 6) & 0x3F) as usize] as char);
        } else {
            out.push('=');
        }
        if chunk.len() > 2 {
            out.push(TABLE[(n & 0x3F) as usize] as char);
        } else {
            out.push('=');
        }
    }
    out
}

fn resolve_custom_media_dir() -> PathBuf {
    let cwd = std::env::current_dir().unwrap_or_default();
    let candidate1 = cwd.join("custom_media");
    if candidate1.exists() {
        return candidate1;
    }
    let candidate2 = cwd.parent().unwrap_or(&cwd).join("custom_media");
    if candidate2.exists() {
        return candidate2;
    }
    let _ = std::fs::create_dir_all(&candidate1);
    candidate1
}

#[cfg(target_os = "windows")]
fn read_windows_system_theme() -> SystemThemeInfo {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x08000000;

    let mut accent_hex = "#B892FF".to_string();
    let mut is_dark = true;

    if let Ok(output) = std::process::Command::new("reg")
        .args(["query", r"HKCU\Software\Microsoft\Windows\DWM", "/v", "AccentColor"])
        .creation_flags(CREATE_NO_WINDOW)
        .output()
    {
        let txt = String::from_utf8_lossy(&output.stdout);
        for token in txt.split_whitespace() {
            if let Some(hex) = token.strip_prefix("0x").or_else(|| token.strip_prefix("0X")) {
                if let Ok(abgr) = u32::from_str_radix(hex, 16) {
                    let r = abgr & 0xFF;
                    let g = (abgr >> 8) & 0xFF;
                    let b = (abgr >> 16) & 0xFF;
                    accent_hex = format!("#{:02X}{:02X}{:02X}", r, g, b);
                    break;
                }
            }
        }
    }

    if let Ok(output) = std::process::Command::new("reg")
        .args([
            "query",
            r"HKCU\Software\Microsoft\Windows\CurrentVersion\Themes\Personalize",
            "/v",
            "AppsUseLightTheme",
        ])
        .creation_flags(CREATE_NO_WINDOW)
        .output()
    {
        let txt = String::from_utf8_lossy(&output.stdout);
        for token in txt.split_whitespace() {
            if let Some(hex) = token.strip_prefix("0x").or_else(|| token.strip_prefix("0X")) {
                if let Ok(val) = u32::from_str_radix(hex, 16) {
                    is_dark = val == 0;
                    break;
                }
            }
        }
    }

    SystemThemeInfo {
        accent_hex,
        is_dark,
        source: "Windows DWM".to_string(),
    }
}

#[cfg(not(target_os = "windows"))]
fn read_windows_system_theme() -> SystemThemeInfo {
    SystemThemeInfo {
        accent_hex: "#B892FF".to_string(),
        is_dark: true,
        source: "Device Dynamic".to_string(),
    }
}

#[tauri::command]
fn get_system_theme() -> SystemThemeInfo {
    read_windows_system_theme()
}

#[tauri::command]
fn get_lan_ips() -> Vec<String> {
    get_all_lan_ips()
}

#[tauri::command]
fn sync_calendar_cache(
    events: Vec<CalendarEventItem>,
    state: State<'_, AppState>,
) -> Result<usize, String> {
    let count = events.len();
    if let Ok(mut guard) = state.calendar_cache.lock() {
        *guard = events;
    }
    Ok(count)
}

#[tauri::command]
fn parse_calendar_ics_text(
    raw_ics: String,
    state: State<'_, AppState>,
) -> Result<Vec<CalendarEventItem>, String> {
    let parsed = crate::calendar_ics::parse_ics_around_month(&raw_ics, "Локальный .ics");
    if let Ok(mut guard) = state.calendar_cache.lock() {
        *guard = parsed.clone();
    }
    Ok(parsed)
}

#[tauri::command]
async fn fetch_ics_calendar(
    url: String,
    state: State<'_, AppState>,
) -> Result<Vec<CalendarEventItem>, String> {
    let url = if url == profile_vault::STORED {
        let saved = state.db.get_profile().map_err(|e| e.to_string())?.ok_or("Профиль не найден")?;
        profile_vault::resolve(state.vault.as_deref(), &saved.calendar_ics_url)?
    } else {
        url
    };
    let parsed = crate::calendar_ics::fetch_and_parse_ics(&url).await?;
    if let Ok(mut guard) = state.calendar_cache.lock() {
        *guard = parsed.clone();
    }
    Ok(parsed)
}

#[tauri::command]
async fn search_weather_cities(query: String) -> Result<Vec<CityGeoResult>, String> {
    crate::weather::search_cities(&query).await
}

#[tauri::command]
async fn get_weather_forecast(
    city: String,
    lat: f64,
    lon: f64,
    force: Option<bool>,
    state: State<'_, AppState>,
) -> Result<WeatherForecast, String> {
    let force_refresh = force.unwrap_or(false);
    let now = Utc::now().timestamp();

    if !force_refresh {
        if let Ok(guard) = state.weather_cache.lock() {
            if let Some(cached) = guard.as_ref() {
                if cached.city == city && (now - cached.updated_at) < 1200 {
                    return Ok(cached.clone());
                }
            }
        }
    }

    match crate::weather::fetch_forecast(&city, lat, lon).await {
        Ok(fresh) => {
            if let Ok(mut guard) = state.weather_cache.lock() {
                *guard = Some(fresh.clone());
            }
            Ok(fresh)
        }
        Err(e) => {
            if let Ok(guard) = state.weather_cache.lock() {
                if let Some(cached) = guard.as_ref() {
                    if cached.city == city {
                        return Ok(cached.clone());
                    }
                }
            }
            Err(e)
        }
    }
}

#[tauri::command]
async fn ping_peer(peer_ip: String, peer_port: u16, certificate: String) -> Result<PeerDevice, String> {
    let ip = peer_ip.trim().parse::<std::net::IpAddr>().map_err(|_| "Ожидается IP-адрес".to_string())?;
    let (client, origin) = sync::pairing_client(std::net::SocketAddr::new(ip, peer_port), &certificate)?;
    let url = format!("{origin}/api/ping");
    let resp = client
        .get(&url)
        .send()
        .await
        .map_err(|e| format!("Нет ответа от {}:{} ({})", peer_ip, peer_port, e))?;
    if !resp.status().is_success() {
        return Err(format!("Сервер ответил кодом {}", resp.status().as_u16()));
    }
    resp.json::<PeerDevice>().await.map_err(|e| e.to_string())
}

#[tauri::command]
fn get_custom_media() -> CustomMediaAssets {
    let dir = resolve_custom_media_dir();
    let icon_path = dir.join("icon.png");

    let icon_data_url = std::fs::read(&icon_path)
        .ok()
        .map(|b| format!("data:image/png;base64,{}", encode_base64(&b)));

    CustomMediaAssets {
        icon_data_url,
        akriya_data_url: None,
        media_folder_path: dir.to_string_lossy().to_string(),
    }
}

#[tauri::command]
async fn fetch_uni_groups(
    provider: String,
    query: String,
    state: State<'_, AppState>,
) -> Result<Vec<UniGroupItem>, String> {
    Ok(match provider.as_str() {
        "tsuab" => state.provider_engine.fetch_tsuab_groups(&query).await,
        "spbstu" => state.provider_engine.fetch_spbstu_groups(&query).await,
        "kuzstu" => state.provider_engine.fetch_kuzstu_groups(&query).await,
        _ => Vec::new(),
    })
}

#[tauri::command]
fn reset_all_data(state: State<'_, AppState>) -> Result<BootstrapState, String> {
    let profile = state.db.get_profile().map_err(|e| e.to_string())?;
    state.sync_trusted.revoke(None)?;
    for peer in state.sync_trusted.known()? { state.sync_trusted.forget(peer.id)?; }
    state.db.full_reset().map_err(|e| e.to_string())?;
    if let Some(profile) = profile {
        profile_vault::delete(state.vault.as_deref(), &profile.ai_api_key);
        profile_vault::delete(state.vault.as_deref(), &profile.calendar_ics_url);
    }
    if let Ok(mut guard) = state.weather_cache.lock() {
        *guard = None;
    }
    if let Ok(mut guard) = state.calendar_cache.lock() {
        guard.clear();
    }
    get_bootstrap_state(state)
}

#[tauri::command]
fn get_bootstrap_state(state: State<'_, AppState>) -> Result<BootstrapState, String> {
    let mut profile = state.db.get_profile().map_err(|e| e.to_string())?;
    if let Some(profile) = &mut profile {
        profile_vault::hide(profile);
    }
    let lessons = state.db.get_lessons().map_err(|e| e.to_string())?;
    let cache_meta = state.db.get_cache_meta().map_err(|e| e.to_string())?;
    let custom_parsers = state.db.get_custom_parsers().map_err(|e| e.to_string())?;

    Ok(BootstrapState {
        has_profile: profile.is_some(),
        profile,
        lessons,
        cache_meta,
        custom_parsers,
        local_ip: get_device_local_ip(),
        sync_port: SYNC_PORT,
    })
}

#[tauri::command]
async fn save_profile(
    profile: UserProfile,
    fetch_now: bool,
    state: State<'_, AppState>,
) -> Result<BootstrapState, String> {
    profile_vault::save(&state.db, state.vault.as_deref(), profile.clone())?;

    if !profile.ai_calendar_enabled {
        if let Ok(mut guard) = state.calendar_cache.lock() {
            guard.clear();
        }
    }

    if fetch_now {
        schedule_refresh::refresh(&state.db, &state.provider_engine, false).await?;
    }

    get_bootstrap_state(state)
}

#[tauri::command]
async fn sync_schedule(state: State<'_, AppState>, automatic: Option<bool>) -> Result<(Vec<Lesson>, CacheMetadata), String> {
    let meta = schedule_refresh::refresh(&state.db, &state.provider_engine, automatic.unwrap_or(false)).await?;
    let lessons = state.db.get_lessons().map_err(|e| e.to_string())?;

    Ok((lessons, meta))
}

#[tauri::command]
fn upsert_manual_lesson(lesson: Lesson, state: State<'_, AppState>) -> Result<Vec<Lesson>, String> {
    state
        .db
        .upsert_single_lesson(&lesson)
        .map_err(|e| e.to_string())?;
    state.db.get_lessons().map_err(|e| e.to_string())
}

#[tauri::command]
fn delete_lesson(lesson_id: String, state: State<'_, AppState>) -> Result<Vec<Lesson>, String> {
    state
        .db
        .delete_lesson(&lesson_id)
        .map_err(|e| e.to_string())?;
    state.db.get_lessons().map_err(|e| e.to_string())
}

#[tauri::command]
fn update_lesson_note(
    lesson_id: String,
    note: Option<String>,
    deadline: Option<String>,
    state: State<'_, AppState>,
) -> Result<Vec<Lesson>, String> {
    state
        .db
        .update_note_and_deadline(&lesson_id, note, deadline)
        .map_err(|e| e.to_string())?;
    state.db.get_lessons().map_err(|e| e.to_string())
}

#[tauri::command]
fn list_chat_threads(state: State<'_, AppState>) -> Result<Vec<models::ChatThread>, String> {
    state.db.list_chat_threads().map_err(|error| error.to_string())
}

#[tauri::command]
fn save_chat_thread(thread: models::ChatThread, state: State<'_, AppState>) -> Result<(), String> {
    if uuid::Uuid::parse_str(&thread.id).is_err() || thread.messages.len() > 200 ||
        thread.messages.iter().map(|message| message.content.len()).sum::<usize>() > 512 * 1024 ||
        thread.messages.iter().any(|message| !matches!(message.role.as_str(), "user" | "assistant")) {
        return Err("Диалог превышает лимит хранения или имеет неверный формат".into());
    }
    state.db.write_chat_thread(&thread).map_err(|error| error.to_string())
}

#[tauri::command]
fn delete_chat_thread(id: String, state: State<'_, AppState>) -> Result<(), String> {
    state.db.delete_chat_thread(&id).map_err(|error| error.to_string())
}

#[tauri::command]
fn list_notebook(state: State<'_, AppState>) -> Result<Vec<models::LessonNote>, String> {
    state.db.list_notes().map_err(|error| error.to_string())
}

#[tauri::command]
fn save_notebook_note(
    id: Option<String>, body: String, deadline: Option<String>,
    details: Option<models::NotebookDetails>, state: State<'_, AppState>,
) -> Result<String, String> {
    if body.len() > 64 * 1024 {
        return Err("Заметка больше 64 КиБ".into());
    }
    let deadline = deadline.filter(|date| !date.is_empty());
    if let Some(details) = &details {
        if details.title.len() > 800 || details.tags.len() > 20 || details.tags.iter().any(|tag| tag.len() > 120)
            || details.tasks.len() > 50 || details.tasks.iter().any(|task| task.text.len() > 2000)
        {
            return Err("Слишком много тегов или задач, либо текст превышает лимит".into());
        }
    }
    state.db.save_notebook_note(id, body, deadline, details).map_err(|error| error.to_string())
}

#[tauri::command]
fn delete_notebook_note(id: String, state: State<'_, AppState>) -> Result<(), String> {
    state.db.delete_notebook_note(&id).map_err(|error| error.to_string())
}

#[tauri::command]
fn import_schedule_file(
    content: String,
    format: String,
    group_name: String,
    state: State<'_, AppState>,
) -> Result<Vec<Lesson>, String> {
    if content.len() > 8 * 1024 * 1024 {
        return Err("Файл расписания превышает 8 МиБ".into());
    }
    let parsed = parse_imported_schedule(&content, &format, &group_name);
    if parsed.is_empty() {
        return Err("Не удалось распознать занятия в файле".to_string());
    }
    state
        .db
        .save_lessons_with_diff(&parsed, false, &format!("Импортировано из .{}", format))
        .map_err(|e| e.to_string())?;
    state.db.get_lessons().map_err(|e| e.to_string())
}

#[tauri::command]
fn save_custom_parser(
    config: CustomParserConfig,
    state: State<'_, AppState>,
) -> Result<Vec<CustomParserConfig>, String> {
    state
        .db
        .save_custom_parser(&config)
        .map_err(|e| e.to_string())?;
    state.db.get_custom_parsers().map_err(|e| e.to_string())
}

#[tauri::command]
fn export_sxuni_backup(state: State<'_, AppState>) -> Result<String, String> {
    let backup = state.db.export_backup().map_err(|e| e.to_string())?;
    serde_json::to_string_pretty(&backup).map_err(|e| e.to_string())
}

#[tauri::command]
fn import_sxuni_backup(
    raw_json: String,
    merge: bool,
    state: State<'_, AppState>,
) -> Result<BootstrapState, String> {
    if raw_json.len() > sync::MAX_BACKUP_BYTES {
        return Err("Файл .sxuni больше 8 МиБ".to_string());
    }
    let backup: SxUniBackup =
        serde_json::from_str(&raw_json).map_err(|e| format!("Ошибка файла .sxuni: {}", e))?;
    state
        .db
        .apply_backup(&backup, merge)
        .map_err(|e| e.to_string())?;
    get_bootstrap_state(state)
}

#[tauri::command]
fn set_lan_sync_pin(pin: String, allow_trust: Option<bool>, state: State<'_, AppState>) -> Result<String, String> {
    if !pin.is_empty() && (pin.len() != 6 || !pin.bytes().all(|byte| byte.is_ascii_digit())) {
        return Err("Для входящего обмена нужно шесть цифр".to_string());
    }
    let mut guard = state.sync_pin.lock().unwrap();
    *guard = if pin.is_empty() { None } else { { let mut grant = SyncGrant::new(pin.clone()); grant.allow_trust = allow_trust.unwrap_or(false); Some(grant) } };
    Ok(if pin.is_empty() { String::new() } else { state.sync_certificate.clone() })
}

#[tauri::command]
fn revoke_lan_trust(id: Option<uuid::Uuid>, state: State<'_, AppState>) -> Result<(), String> {
    state.sync_trusted.revoke(id)
}

#[tauri::command]
fn list_lan_trust(state: State<'_, AppState>) -> Result<Vec<(uuid::Uuid, String)>, String> {
    state.sync_trusted.list()
}

#[tauri::command]
fn list_lan_history(state: State<'_ , AppState>) -> Result<Vec<(i64, String, String)>, String> {
    state.db.list_lan_history().map_err(|error| error.to_string())
}

#[tauri::command]
fn list_known_peers(state: State<'_, AppState>) -> Result<Vec<(uuid::Uuid, std::net::IpAddr, u16)>, String> {
    Ok(state.sync_trusted.known()?.into_iter().map(|peer| (peer.id, peer.ip, peer.port)).collect())
}

#[tauri::command]
fn forget_known_peer(id: uuid::Uuid, state: State<'_, AppState>) -> Result<(), String> {
    state.sync_trusted.forget(id)
}

#[tauri::command]
async fn discover_lan_peers() -> Result<Vec<PeerDevice>, String> {
    tokio::task::spawn_blocking(discover_peers_combined)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
async fn discover_trusted_lan_peers(state: State<'_, AppState>) -> Result<Vec<(PeerDevice, Option<uuid::Uuid>)>, String> {
    let peers = discover_lan_peers().await?;
    Ok(sync::identify_discovered_peers(peers, &state.sync_trusted.known()?).await)
}

#[tauri::command]
async fn sync_with_peer(
    peer_ip: String,
    peer_port: u16,
    pin: String,
    certificate: String,
    mode: String,
    scope: Option<String>,
    transfer_id: String,
    known_peer_id: Option<uuid::Uuid>,
    request_trust: Option<bool>,
    progress: tauri::ipc::Channel<(usize, Option<u64>)>,
    state: State<'_, AppState>,
) -> Result<BootstrapState, String> {
    let (certificate, trust_token) = match known_peer_id {
        Some(id) => {
            let (peer, token) = state.sync_trusted.peer(id)?.ok_or("Устройство больше не сохранено")?;
            (peer.certificate, Some(token))
        }
        None => (certificate, None),
    };
    let remember_certificate = certificate.clone();
    let action = mode.clone();
    let history_scope = scope.clone().unwrap_or_else(|| "all".into());
    let transfer_id = uuid::Uuid::parse_str(&transfer_id).map_err(|_| "Некорректный ID передачи")?;
    let (cancel, canceled) = tokio::sync::oneshot::channel();
    {
        let mut transfers = state.transfers.lock().map_err(|error| error.to_string())?;
        if !transfers.is_empty() {
            return Err("Другая передача уже выполняется".into());
        }
        transfers.insert(transfer_id, Some(cancel));
    }
    let body_sent = Arc::new(std::sync::atomic::AtomicBool::new(false));
    let outcome = tokio::select! {
        biased;
        result = exchange_with_peer(peer_ip.clone(), peer_port, pin, certificate, mode, scope, progress, body_sent.clone(), trust_token, request_trust.unwrap_or(false), &state) => result,
        _ = canceled => {
            if body_sent.load(std::sync::atomic::Ordering::Acquire) {
                Err("Ожидание остановлено. Второе устройство могло уже сохранить данные.".into())
            } else {
                Err("Передача остановлена до получения полного пакета.".into())
            }
        },
    };
    state.transfers.lock().map_err(|error| error.to_string())?.remove(&transfer_id);
    let token = outcome?;
    let _ = state.db.record_lan_exchange(&action, &history_scope);
    if let Some(token) = token {
        let ip = peer_ip.trim().parse::<std::net::IpAddr>().map_err(|error| error.to_string())?;
        state.sync_trusted.remember(std::net::SocketAddr::new(ip, peer_port), remember_certificate, &token)?;
    }
    get_bootstrap_state(state)
}

#[tauri::command]
fn stop_lan_transfer(transfer_id: String, state: State<'_, AppState>) -> Result<(), String> {
    let transfer_id = uuid::Uuid::parse_str(&transfer_id).map_err(|_| "Некорректный ID передачи")?;
    if let Some(cancel) = state.transfers.lock().map_err(|error| error.to_string())?
        .get_mut(&transfer_id).and_then(Option::take)
    {
        let _ = cancel.send(());
    }
    Ok(())
}

async fn exchange_with_peer(
    peer_ip: String, peer_port: u16, pin: String, certificate: String, mode: String,
    scope: Option<String>, progress: tauri::ipc::Channel<(usize, Option<u64>)>,
    body_sent: Arc<std::sync::atomic::AtomicBool>, trust_token: Option<String>, request_trust: bool,
    state: &AppState,
) -> Result<Option<String>, String> {
    let ip = peer_ip.trim().parse::<std::net::IpAddr>().map_err(|_| "Ожидается IP-адрес".to_string())?;
    if !matches!(mode.as_str(), "pull" | "push" | "merge") {
        return Err("Неизвестный режим Wi-Fi обмена".to_string());
    }
    let peer = std::net::SocketAddr::new(ip, peer_port);
    let (client, origin) = sync::pairing_client(peer, &certificate)?;
    let selected = scope.as_deref().map(sync::SyncScope::parse).transpose()
        .map_err(|_| "Выбери данные для обмена")?;
    let route = if selected.is_some() { "/api/sync/scoped" } else { "/api/sync" };
    let authorize = |builder: reqwest::RequestBuilder| {
        if let Some(token) = &trust_token {
            builder.header("x-sxuni-trust-token", token)
        } else {
            let builder = builder.header("x-sxuni-pin", &pin);
            if request_trust { builder.header("x-sxuni-request-trust", "1") } else { builder }
        }
    };
    let token_from = |response: &reqwest::Response| response.headers().get("x-sxuni-trust-token")
        .and_then(|value| value.to_str().ok()).and_then(|value| uuid::Uuid::parse_str(value).ok()).map(|value| value.to_string());
    let trust = if mode == "pull" || mode == "merge" {
        let url = format!("{origin}{route}/pull");
        let mut resp = authorize(client.get(&url).query(&[("scope", scope.as_deref())]))
            .send()
            .await
            .map_err(|e| format!("Не удалось подключиться к {}: {}", peer_ip, e))?;
        if resp.status() == reqwest::StatusCode::NOT_FOUND { return Err("Обнови SXUni на обоих устройствах".into()); }
        if !resp.status().is_success() {
            return Err("Неверный PIN-код или отказ в доступе".to_string());
        }
        if let Some(expected) = &scope {
            if resp.headers().get("x-sxuni-scope").and_then(|value| value.to_str().ok()) != Some(expected) {
                return Err("Устройство не подтвердило выбор данных".into());
            }
        }
        let trust = token_from(&resp);
        let total = resp.content_length();
        let mut bytes = Vec::new();
        while let Some(chunk) = resp.chunk().await.map_err(|e| e.without_url().to_string())? {
            if chunk.len() > sync::MAX_BACKUP_BYTES.saturating_sub(bytes.len()) {
                return Err("Резервная копия превышает 8 МиБ".into());
            }
            bytes.extend_from_slice(&chunk);
            let _ = progress.send((bytes.len(), total));
        }
        let mut backup: SxUniBackup = serde_json::from_slice(&bytes).map_err(|e| e.to_string())?;
        if let Some(scope) = selected { scope.limit(&mut backup); }
        state.db.apply_scoped_backup(&backup, mode == "merge" || selected.is_some_and(|scope| !scope.schedule),
            selected.is_none_or(|scope| scope.settings))
            .map_err(|e| e.to_string())?;
        trust
    } else {
        let mut backup = state.db.export_backup().map_err(|e| e.to_string())?;
        if let Some(scope) = selected { scope.limit(&mut backup); }
        let url = format!("{origin}{route}/push?mode=merge");
        let bytes = serde_json::to_vec(&backup).map_err(|error| error.to_string())?;
        if bytes.len() > sync::MAX_BACKUP_BYTES {
            return Err("Резервная копия превышает 8 МиБ".into());
        }
        let total = bytes.len();
        let body = bytes::Bytes::from(bytes);
        let upload_progress = progress.clone();
        let upload_sent = body_sent.clone();
        let chunks = futures_util::stream::unfold(0, move |offset| {
            let item = if offset < total {
                let end = (offset + 64 * 1024).min(total);
                if end == total {
                    upload_sent.store(true, std::sync::atomic::Ordering::Release);
                }
                let _ = upload_progress.send((end, Some(total as u64)));
                Some((Ok::<_, std::io::Error>(body.slice(offset..end)), end))
            } else {
                None
            };
            std::future::ready(item)
        });
        let resp = authorize(client.post(&url).query(&[("scope", scope.as_deref())]))
            .header(reqwest::header::CONTENT_TYPE, "application/json")
            .header(reqwest::header::CONTENT_LENGTH, total)
            .body(reqwest::Body::wrap_stream(chunks))
            .send()
            .await
            .map_err(|error| {
                if body_sent.load(std::sync::atomic::Ordering::Acquire) {
                    "Ответ устройства потерян. Проверь, сохранились ли данные на втором устройстве.".to_owned()
                } else {
                    format!("Ошибка отправки на {peer_ip}: {}", error.without_url())
                }
            })?;
        if !resp.status().is_success() {
            return Err("Устройство отклонило передачу (проверь PIN)".to_string());
        }
        token_from(&resp)
    };
    Ok(trust)
}

#[tauri::command]
async fn test_ai_connection(mut profile: UserProfile, state: State<'_, AppState>) -> Result<AiTestResult, String> {
    if profile.ai_api_key == profile_vault::STORED {
        profile.ai_api_key = state.db.get_profile().ok().flatten().filter(|saved| {
            saved.ai_provider == profile.ai_provider && saved.ai_base_url == profile.ai_base_url
        }).and_then(|saved| profile_vault::resolve(state.vault.as_deref(), &saved.ai_api_key).ok())
            .unwrap_or_default();
    }
    Ok(crate::ai::test_connection(&profile).await)
}

#[tauri::command]
async fn ask_akriya_ai(
    history: Vec<AiChatMessage>,
    user_query: String,
    calendar_events: Option<Vec<CalendarEventItem>>,
    context: Option<models::AiContext>,
    request_id: String,
    updates: tauri::ipc::Channel<String>,
    state: State<'_, AppState>,
) -> Result<String, String> {
    let request_id = uuid::Uuid::parse_str(&request_id).map_err(|_| "Invalid request ID")?;
    let (cancel, canceled) = tokio::sync::oneshot::channel();
    {
        let mut requests = state.ai_requests.lock().map_err(|error| error.to_string())?;
        if requests.len() >= 4 || requests.contains_key(&request_id) {
            return Err("An AI request is already in progress".into());
        }
        requests.insert(request_id, cancel);
    }
    let reply = tokio::select! {
        result = prepare_ai_reply(history, user_query, calendar_events, context.unwrap_or_default(), Some(&updates), &state) => result,
        _ = canceled => Err("AI request canceled".into()),
    };
    state.ai_requests.lock().map_err(|error| error.to_string())?.remove(&request_id);
    reply
}

#[tauri::command]
fn stop_akriya_ai(request_id: String, state: State<'_, AppState>) -> Result<(), String> {
    let request_id = uuid::Uuid::parse_str(&request_id).map_err(|_| "Invalid request ID")?;
    if let Some(cancel) = state.ai_requests.lock().map_err(|error| error.to_string())?.get_mut(&request_id) {
        let (placeholder, _) = tokio::sync::oneshot::channel();
        let _ = std::mem::replace(cancel, placeholder).send(());
    }
    Ok(())
}

async fn prepare_ai_reply(
    history: Vec<AiChatMessage>,
    user_query: String,
    calendar_events: Option<Vec<CalendarEventItem>>,
    context: models::AiContext,
    updates: Option<&tauri::ipc::Channel<String>>,
    state: &AppState,
) -> Result<String, String> {
    let mut profile = state
        .db
        .get_profile()
        .map_err(|e| e.to_string())?
        .unwrap_or_else(crate::db::default_fallback_profile);
    profile.ai_api_key = profile_vault::resolve(state.vault.as_deref(), &profile.ai_api_key)?;
    profile.ai_calendar_enabled &= context.calendar;
    if profile.ai_calendar_enabled {
        profile.calendar_ics_url = profile_vault::resolve(state.vault.as_deref(), &profile.calendar_ics_url)?;
    }
    let lessons = if context.schedule {
        let group = &profile.group_name;
        state.db.get_lessons().map_err(|e| e.to_string())?.into_iter()
            .filter(|lesson| &lesson.group_name == group)
            .map(|mut lesson| {
                lesson.note = None;
                lesson.deadline = None;
                lesson
            })
            .collect()
    } else {
        profile.group_name.clear();
        profile.uni_name.clear();
        Vec::new()
    };
    let notes = if context.notes || context.deadlines {
        state.db.list_notes().map_err(|error| error.to_string())?.into_iter()
            .filter_map(|note| {
                let body = note.note.filter(|body| context.notes && !body.trim().is_empty())
                    .map(|body| body.chars().take(2000).collect::<String>());
                let deadline = note.deadline.filter(|_| context.deadlines);
                (body.is_some() || deadline.is_some()).then_some(serde_json::json!({
                    "note": body, "deadline": deadline
                }))
            })
            .take(30).collect()
    } else {
        Vec::new()
    };

    let mut weather_opt: Option<WeatherForecast> = None;
    if context.weather && !profile.weather_city.trim().is_empty() {
        if let (Some(lat), Some(lon)) = (profile.weather_lat, profile.weather_lon) {
            let now = Utc::now().timestamp();
            let cached = state.weather_cache.lock().ok().and_then(|g| g.clone());
            if let Some(c) = cached {
                if c.city == profile.weather_city && (now - c.updated_at) < 1200 {
                    weather_opt = Some(c);
                }
            }
            if weather_opt.is_none() {
                if let Ok(fresh) = crate::weather::fetch_forecast(&profile.weather_city, lat, lon).await {
                    if let Ok(mut guard) = state.weather_cache.lock() {
                        *guard = Some(fresh.clone());
                    }
                    weather_opt = Some(fresh);
                }
            }
        }
    }

    let mut cal_events: Vec<CalendarEventItem> = Vec::new();
    if profile.ai_calendar_enabled {
        if let Some(passed) = calendar_events {
            if !passed.is_empty() {
                if let Ok(mut guard) = state.calendar_cache.lock() {
                    *guard = passed.clone();
                }
                cal_events = passed;
            }
        }
        if cal_events.is_empty() {
            if let Ok(guard) = state.calendar_cache.lock() {
                cal_events = guard.clone();
            }
        }
        if cal_events.is_empty() && !profile.calendar_ics_url.trim().is_empty() {
            if let Ok(fetched) = crate::calendar_ics::fetch_and_parse_ics(&profile.calendar_ics_url).await {
                if let Ok(mut guard) = state.calendar_cache.lock() {
                    *guard = fetched.clone();
                }
                cal_events = fetched;
            }
        }
    }

    let reply = crate::ai::query_ai_assistant(
        &profile,
        &lessons,
        &history,
        &user_query,
        weather_opt.as_ref(),
        &cal_events,
        &notes,
        updates,
    )
    .await;
    Ok(reply)
}

fn allowed_webview_navigation(url: &tauri::Url) -> bool {
    if !url.username().is_empty() || url.password().is_some() {
        return false;
    }
    match (url.scheme(), url.host_str(), url.port()) {
        ("tauri", Some("localhost"), None) => true,
        ("http" | "https", Some("tauri.localhost"), None) => true,
        ("http", Some("localhost" | "127.0.0.1"), Some(1420)) => cfg!(debug_assertions),
        _ => false,
    }
}

fn external_https(raw: &str) -> Option<tauri::Url> {
    let url = tauri::Url::parse(raw).ok()?;
    let host = url.domain()?;
    (url.scheme() == "https" && url.username().is_empty() && url.password().is_none()
        && url.port().is_none() && host.contains('.') && !host.ends_with('.')
        && ![".localhost", ".local", ".internal", ".invalid"].iter().any(|suffix| host.ends_with(suffix)))
        .then_some(url)
}

#[tauri::command]
fn open_external_https(app: tauri::AppHandle, url: String) -> Result<(), String> {
    use tauri_plugin_opener::OpenerExt;
    let safe = external_https(&url).ok_or("Открываются только внешние HTTPS-адреса")?;
    app.opener().open_url(safe.to_string(), None::<String>).map_err(|error| error.to_string())
}

#[cfg(test)]
mod navigation_tests {
    use super::*;

    #[test]
    fn external_links_reject_local_and_non_https_destinations() {
        assert!(external_https("https://portal.kuzstu.ru/extra/api").is_some());
        for url in ["file:///test", "javascript:alert(1)", "https://127.0.0.1",
            "https://tauri.localhost", "https://hi.example.org:3000", "https://user@example.org"] {
            assert!(external_https(url).is_none());
        }
    }

    #[test]
    fn confines_navigation_to_packaged_origins() {
        for url in ["tauri://localhost", "https://tauri.localhost/schedule"] {
            assert!(allowed_webview_navigation(&url.parse().unwrap()));
        }
        for url in ["https://example.invalid", "https://tauri.localhost:8443",
            "file:///test", "https://tauri.localhost@example.invalid"] {
            assert!(!allowed_webview_navigation(&url.parse().unwrap()));
        }
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default();
    #[cfg(target_os = "windows")]
    let builder = builder.plugin(tauri_plugin_updater::Builder::new().build());
    #[cfg(any(target_os = "windows", target_os = "android"))]
    let builder = builder.manage(release_metadata::Installer::default());
    builder
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri::plugin::Builder::<tauri::Wry>::new("sx-navigation")
            .on_navigation(|_, url| allowed_webview_navigation(url))
            .build())
        .setup(|app| {
            let app_dir = app
                .path()
                .app_data_dir()
                .unwrap_or_else(|_| std::env::current_dir().unwrap());
            let _ = std::fs::create_dir_all(&app_dir);
            let db_path = app_dir.join("sxuni_offline.sqlite");

            let db = Arc::new(
                AppDatabase::new(db_path).expect("Не удалось инициализировать SQLite базу SXUni"),
            );
            let sync_pin = Arc::new(Mutex::new(None));

            #[cfg(any(target_os = "windows", target_os = "android"))]
            let vault = sx_vault::Vault::platform(&app.config().identifier).ok().map(Arc::new);
            #[cfg(not(any(target_os = "windows", target_os = "android")))]
            let vault = None;
            if let Some(vault) = &vault {
                if profile_vault::migrate(&db, vault).is_err() {
                    eprintln!("Не удалось полностью завершить миграцию SX Vault");
                }
            }

            let sync_trusted = Arc::new(sync::TrustStore::open(vault.clone()));
            let sync_certificate = sync::load_identity(vault.as_deref())
                .and_then(|identity| spawn_lan_sync_daemon(db.clone(), sync_pin.clone(), sync_trusted.clone(), identity))
                .unwrap_or_default();
            app.manage(AppState {
                db,
                vault,
                provider_engine: ProviderEngine::new(),
                sync_pin,
                sync_trusted,
                transfers: Mutex::default(),
                sync_certificate,
                weather_cache: Arc::new(Mutex::new(None)),
                ai_requests: Mutex::default(),
                calendar_cache: Arc::new(Mutex::new(Vec::new())),
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_system_theme,
            get_lan_ips,
            sync_calendar_cache,
            parse_calendar_ics_text,
            fetch_ics_calendar,
            search_weather_cities,
            get_weather_forecast,
            ping_peer,
            get_custom_media,
            fetch_uni_groups,
            reset_all_data,
            get_bootstrap_state,
            save_profile,
            sync_schedule,
            reschedule_windows_notifications,
            release_metadata::check_release_metadata,
            release_metadata::stage_windows_update,
            release_metadata::stage_android_update,
            release_metadata::cancel_windows_update,
            release_metadata::install_windows_update,
            open_external_https,
            upsert_manual_lesson,
            delete_lesson,
            update_lesson_note,
            list_chat_threads,
            save_chat_thread,
            delete_chat_thread,
            list_notebook,
            save_notebook_note,
            delete_notebook_note,
            import_schedule_file,
            save_custom_parser,
            export_sxuni_backup,
            import_sxuni_backup,
            set_lan_sync_pin,
            revoke_lan_trust,
            list_lan_trust,
            list_known_peers,
            list_lan_history,
            forget_known_peer,
            discover_lan_peers,
            discover_trusted_lan_peers,
            sync_with_peer,
            stop_lan_transfer,
            test_ai_connection,
            ask_akriya_ai,
            stop_akriya_ai
        ])
        .run(tauri::generate_context!())
        .expect("Ошибка запуска ядра Tauri SXUni");
}
