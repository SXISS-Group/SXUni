use crate::db::AppDatabase;
use crate::models::{PeerDevice, SxUniBackup};
use axum::{
    extract::{DefaultBodyLimit, Query, State},
    http::{HeaderMap, StatusCode},
    routing::{get, post},
    Json, Router,
};
use mdns_sd::{ServiceDaemon, ServiceEvent, ServiceInfo};
use serde::Deserialize;
use std::collections::HashMap;
use std::net::{IpAddr, Ipv4Addr, SocketAddr, UdpSocket};
use std::sync::Arc;
use std::time::{Duration, Instant};

pub use sx_sync::pairing_client;

pub const MAX_BACKUP_BYTES: usize = 8 * 1024 * 1024;
pub const SYNC_PORT: u16 = 17420;
pub const DISCOVERY_UDP_PORT: u16 = 17421;
const MDNS_SERVICE_TYPE: &str = "_sxuni._tcp.local.";

#[derive(Clone)]
pub struct SyncServerState {
    pub db: Arc<AppDatabase>,
    pub active_pin: Arc<std::sync::Mutex<Option<SyncGrant>>>,
    pub trusted: Arc<TrustStore>,
}

pub struct SyncGrant {
    pin: String,
    expires_at: Instant,
    attempts: u8,
    pub allow_trust: bool,
}

impl SyncGrant {
    pub fn new(pin: String) -> Self {
        Self { pin, expires_at: Instant::now() + Duration::from_secs(120), attempts: 5, allow_trust: false }
    }
}

fn authorize(grant: &std::sync::Mutex<Option<SyncGrant>>, headers: &HeaderMap) -> Result<(), StatusCode> {
    let mut slot = grant.lock().map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?;
    consume_pin(&mut slot, headers).map(|_| ())
}

fn consume_pin(slot: &mut Option<SyncGrant>, headers: &HeaderMap) -> Result<bool, StatusCode> {
    let Some(active) = slot.as_mut() else { return Err(StatusCode::UNAUTHORIZED) };
    let allowed = active.expires_at > Instant::now()
        && headers.get("x-sxuni-pin").and_then(|pin| pin.to_str().ok()) == Some(active.pin.as_str());
    let can_trust = active.allow_trust;
    active.attempts = active.attempts.saturating_sub(1);
    if allowed || active.attempts == 0 || active.expires_at <= Instant::now() {
        *slot = None;
    }
    if allowed { Ok(can_trust) } else { Err(StatusCode::UNAUTHORIZED) }
}

#[derive(Default)]
pub struct TrustStore {
    pub vault: Option<Arc<sx_vault::Vault>>,
    incoming: std::sync::Mutex<Vec<TrustedGrant>>,
}

#[derive(Clone, serde::Serialize, Deserialize)]
struct TrustedGrant {
    id: uuid::Uuid,
    token: uuid::Uuid,
    label: String,
}

impl TrustStore {
    pub fn open(vault: Option<Arc<sx_vault::Vault>>) -> Self {
        let incoming = vault.as_ref().and_then(|vault| vault.get("lan-incoming-v1").ok().flatten())
            .and_then(|record| serde_json::from_str(&record).ok()).unwrap_or_default();
        Self { vault, incoming: std::sync::Mutex::new(incoming) }
    }

    fn save(&self, entries: &[TrustedGrant]) -> Result<(), String> {
        let vault = self.vault.as_ref().ok_or("Недоступно защищённое хранилище")?;
        let raw = serde_json::to_string(entries).map_err(|error| error.to_string())?;
        vault.put("lan-incoming-v1", &raw).map_err(|error| error.to_string())
    }

    pub fn list(&self) -> Result<Vec<(uuid::Uuid, String)>, String> {
        let entries = self.incoming.lock().map_err(|error| error.to_string())?;
        Ok(entries.iter().map(|entry| (entry.id, entry.label.clone())).collect())
    }

    pub fn revoke(&self, id: Option<uuid::Uuid>) -> Result<(), String> {
        let mut entries = self.incoming.lock().map_err(|error| error.to_string())?;
        if entries.is_empty() { return Ok(()); }
        let retained: Vec<_> = entries.iter().filter(|entry| id.is_some_and(|id| id != entry.id)).cloned().collect();
        self.save(&retained)?;
        *entries = retained;
        Ok(())
    }
}

#[derive(serde::Serialize, Deserialize)]
pub struct KnownPeer {
    pub id: uuid::Uuid,
    pub ip: IpAddr,
    pub port: u16,
    pub certificate: String,
}

impl TrustStore {
    pub fn remember(&self, address: SocketAddr, certificate: String, token: &str) -> Result<(), String> {
        let vault = self.vault.as_ref().ok_or("Недоступно защищённое хранилище")?;
        let id = uuid::Uuid::new_v4();
        let record = KnownPeer { id, ip: address.ip(), port: address.port(), certificate };
        let mut peers = self.known()?;
        if let Some(previous) = peers.iter().find(|peer| peer.ip == record.ip && peer.port == record.port) {
            self.forget(previous.id)?;
            peers.retain(|peer| peer.ip != record.ip || peer.port != record.port);
        }
        if peers.len() >= 12 { return Err("Достигнут предел сохранённых устройств".into()); }
        let raw = serde_json::to_string(&(&record, token)).map_err(|error| error.to_string())?;
        let key = format!("lan-peer-{id}");
        vault.put(&key, &raw).map_err(|error| error.to_string())?;
        let mut keys: Vec<_> = peers.iter().map(|peer| peer.id).collect();
        keys.push(id);
        if let Err(error) = Self::save_known_ids(vault, &keys) {
            let _ = vault.remove(&key);
            return Err(error);
        }
        Ok(())
    }

    fn known_ids(vault: &sx_vault::Vault) -> Result<Vec<uuid::Uuid>, String> {
        match vault.get("lan-peer-index").map_err(|error| error.to_string())? {
            Some(data) => serde_json::from_str(&data).map_err(|error| error.to_string()),
            None => Ok(Vec::new()),
        }
    }

    fn save_known_ids(vault: &sx_vault::Vault, ids: &[uuid::Uuid]) -> Result<(), String> {
        let data = serde_json::to_string(ids).map_err(|error| error.to_string())?;
        vault.put("lan-peer-index", &data).map_err(|error| error.to_string())
    }

    pub fn known(&self) -> Result<Vec<KnownPeer>, String> {
        let Some(vault) = self.vault.as_deref() else { return Ok(Vec::new()) };
        let mut peers = Vec::new();
        for id in Self::known_ids(vault)? {
            if let Some((peer, _)) = self.peer(id)? { peers.push(peer); }
        }
        Ok(peers)
    }

    pub fn peer(&self, id: uuid::Uuid) -> Result<Option<(KnownPeer, String)>, String> {
        let vault = self.vault.as_ref().ok_or("Недоступно защищённое хранилище")?;
        vault.get(&format!("lan-peer-{id}")).map_err(|error| error.to_string())?
            .map(|raw| serde_json::from_str(&raw).map_err(|error| error.to_string())).transpose()
    }

    pub fn forget(&self, id: uuid::Uuid) -> Result<(), String> {
        let vault = self.vault.as_deref().ok_or("Недоступно защищённое хранилище")?;
        vault.remove(&format!("lan-peer-{id}")).map_err(|error| error.to_string())?;
        let mut keys = Self::known_ids(vault)?;
        keys.retain(|key| *key != id);
        Self::save_known_ids(vault, &keys)
    }
}

pub fn load_identity(vault: Option<&sx_vault::Vault>) -> Result<sx_sync::Identity, String> {
    let Some(vault) = vault else { return sx_sync::Identity::generate(); };
    if let Some(raw) = vault.get("lan-tls-v1").map_err(|error| error.to_string())? {
        let (certificate, key): (String, String) = serde_json::from_str(&raw).map_err(|error| error.to_string())?;
        return sx_sync::Identity::from_encoded(&certificate, &key);
    }
    let identity = sx_sync::Identity::generate()?;
    let encoded = serde_json::to_string(&(identity.pairing_certificate(), identity.encoded_private_key()))
        .map_err(|error| error.to_string())?;
    vault.put("lan-tls-v1", &encoded).map_err(|error| error.to_string())?;
    Ok(identity)
}

fn authorize_scoped(state: &SyncServerState, peer: SocketAddr, headers: &HeaderMap) -> Result<Option<uuid::Uuid>, StatusCode> {
    let mut trusted = state.trusted.incoming.lock().map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?;
    if let Some(token) = headers.get("x-sxuni-trust-token") {
        let token = token.to_str().ok().and_then(|token| uuid::Uuid::parse_str(token).ok())
            .ok_or(StatusCode::UNAUTHORIZED)?;
        return if trusted.iter().any(|entry| entry.token == token) { Ok(None) } else { Err(StatusCode::UNAUTHORIZED) };
    }
    let wants_trust = headers.get("x-sxuni-request-trust").is_some_and(|value| value == "1");
    let mut grant = state.active_pin.lock().map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?;
    let can_trust = consume_pin(&mut grant, headers)?;
    if wants_trust && can_trust && trusted.len() < 8 && state.trusted.vault.is_some() {
        let token = uuid::Uuid::new_v4();
        let mut next = trusted.clone();
        let label = peer.ip().to_string();
        next.push(TrustedGrant { id: uuid::Uuid::new_v4(), token, label });
        state.trusted.save(&next).map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?;
        *trusted = next;
        return Ok(Some(token));
    }
    Ok(None)
}
#[derive(Deserialize)]
pub struct SyncQuery {
    pub mode: Option<String>,
    pub scope: Option<String>,
}

#[derive(Clone, Copy)]
pub struct SyncScope {
    pub schedule: bool,
    pub notes: bool,
    pub settings: bool,
}

impl SyncScope {
    pub fn parse(raw: &str) -> Result<Self, StatusCode> {
        let mut scope = Self { schedule: false, notes: false, settings: false };
        for part in raw.split(',') {
            match part {
                "schedule" => scope.schedule = true,
                "notes" => scope.notes = true,
                "settings" => scope.settings = true,
                _ => return Err(StatusCode::BAD_REQUEST),
            }
        }
        Ok(scope)
    }

    pub fn limit(self, backup: &mut SxUniBackup) {
        if !self.schedule {
            backup.lessons.clear();
            backup.custom_parsers.clear();
        }
        if !self.notes {
            backup.notes.clear();
            for lesson in &mut backup.lessons {
                lesson.note = None;
                lesson.deadline = None;
            }
        }
        if !self.settings {
            backup.profile = crate::db::default_fallback_profile();
            backup.device_name = "SXUni".into();
        }
    }
}

fn scoped_response(scope: &str) -> HeaderMap {
    let mut headers = HeaderMap::new();
    if let Ok(value) = scope.parse() {
        headers.insert("x-sxuni-scope", value);
    }
    headers
}

fn score_lan_interface(name: &str, ip: Ipv4Addr) -> i32 {
    let octets = ip.octets();
    if ip.is_loopback() || ip.is_link_local() || ip.is_unspecified() {
        return -1000;
    }
    let n = name.to_lowercase();
    let mut score = 0;

    // Штрафуем виртуальные и VPN-интерфейсы (WireGuard 10.2.0.2, WSL, Hyper-V, Docker, VirtualBox)
    let is_virtual = n.contains("tun")
        || n.contains("tap")
        || n.contains("wg")
        || n.contains("vpn")
        || n.contains("proton")
        || n.contains("vethernet")
        || n.contains("wsl")
        || n.contains("docker")
        || n.contains("virtual")
        || n.contains("vmware")
        || n.contains("vbox")
        || n.contains("tailscale")
        || n.contains("zerotier")
        || n.contains("radmin")
        || n.contains("rmnet")
        || n.contains("ccmni");

    if is_virtual {
        score -= 500;
    }

    // Стандартный VPN WireGuard адрес 10.2.0.2 часто одинаков на ПК и телефоне
    if octets == [10, 2, 0, 2] || octets[0] == 100 && (octets[1] >= 64 && octets[1] <= 127) {
        score -= 600;
    }

    // Приоритет домашним/роутерным Wi-Fi и LAN сетям
    if octets[0] == 192 && octets[1] == 168 {
        score += 300;
    } else if octets[0] == 172 && (16..=31).contains(&octets[1]) {
        score += 120;
    } else if octets[0] == 10 {
        score += 80;
    }

    if n.contains("wi-fi")
        || n.contains("wifi")
        || n.contains("wlan")
        || n.contains("беспровод")
        || n.contains("ethernet")
        || n.contains("eth")
        || n.contains("en0")
    {
        score += 150;
    }

    score
}

/// Возвращает все реальные IPv4-адреса устройства в локальной сети, отсортированные по приоритету Wi-Fi/LAN
pub fn get_all_lan_ips() -> Vec<String> {
    let mut candidates: Vec<(i32, String)> = Vec::new();
    if let Ok(ifaces) = local_ip_address::list_afinet_netifas() {
        for (name, ip) in ifaces {
            if let IpAddr::V4(v4) = ip {
                let s = score_lan_interface(&name, v4);
                if s > -900 {
                    candidates.push((s, v4.to_string()));
                }
            }
        }
    }
    candidates.sort_by(|a, b| b.0.cmp(&a.0));
    let mut unique = Vec::new();
    for (_, ip) in candidates {
        if !unique.contains(&ip) {
            unique.push(ip);
        }
    }
    if unique.is_empty() {
        if let Ok(IpAddr::V4(v4)) = local_ip_address::local_ip() {
            if !v4.is_loopback() {
                unique.push(v4.to_string());
            }
        }
    }
    if unique.is_empty() {
        unique.push("127.0.0.1".to_string());
    }
    unique
}

pub fn get_device_local_ip() -> String {
    get_all_lan_ips()
        .into_iter()
        .next()
        .unwrap_or_else(|| "127.0.0.1".to_string())
}

fn current_device_info(db: &AppDatabase) -> PeerDevice {
    let profile = db.get_profile().ok().flatten();
    let os_tag = if cfg!(target_os = "android") {
        "Android"
    } else if cfg!(target_os = "windows") {
        "PC"
    } else {
        "Device"
    };
    let device_name = profile
        .as_ref()
        .map(|p| format!("SXUni {} ({})", os_tag, p.user_name))
        .unwrap_or_else(|| format!("SXUni {}", os_tag));
    let group_name = profile
        .map(|p| p.group_name)
        .filter(|g| !g.trim().is_empty())
        .unwrap_or_else(|| "Не выбрана".to_string());

    PeerDevice {
        device_name,
        ip: get_device_local_ip(),
        port: SYNC_PORT,
        group_name,
    }
}

/// Запускает HTTP-сервер P2P + UDP Broadcast-ответчик + mDNS-анонс
pub fn spawn_lan_sync_daemon(db: Arc<AppDatabase>, pin_holder: Arc<std::sync::Mutex<Option<SyncGrant>>>, trusted: Arc<TrustStore>, identity: sx_sync::Identity) -> Result<String, String> {
    let pairing = identity.pairing_certificate();
    let state = SyncServerState {
        db: db.clone(),
        active_pin: pin_holder,
        trusted,
    };

    // 1. UDP Broadcast-ответчик (работает напрямую ПК <-> Android даже когда mDNS режется)
    let db_udp = db.clone();
    std::thread::spawn(move || {
        if let Ok(sock) = UdpSocket::bind(("0.0.0.0", DISCOVERY_UDP_PORT)) {
            let _ = sock.set_broadcast(true);
            let mut buf = [0u8; 512];
            loop {
                if let Ok((len, src)) = sock.recv_from(&mut buf) {
                    if let Ok(msg) = std::str::from_utf8(&buf[..len]) {
                        if msg.trim() == "SXUNI_DISCOVER" {
                            let info = current_device_info(&db_udp);
                            if let Ok(payload) = serde_json::to_vec(&info) {
                                let _ = sock.send_to(&payload, src);
                            }
                        }
                    }
                }
            }
        }
    });

    // 2. mDNS-анонс
    let db_mdns = db.clone();
    std::thread::spawn(move || {
        if let Ok(mdns) = ServiceDaemon::new() {
            let info_peer = current_device_info(&db_mdns);
            let host_name = format!("sxuni-{}.local.", info_peer.ip.replace('.', "-"));
            let mut properties = HashMap::new();
            properties.insert("group".to_string(), info_peer.group_name);
            properties.insert("name".to_string(), info_peer.device_name);

            if let Ok(service_info) = ServiceInfo::new(
                MDNS_SERVICE_TYPE,
                &format!("SXUni-{}", info_peer.ip.replace('.', "-")),
                &host_name,
                &info_peer.ip,
                SYNC_PORT,
                Some(properties),
            ) {
                let _ = mdns.register(service_info);
                loop {
                    std::thread::sleep(Duration::from_secs(60));
                }
            }
        }
    });

    // TLS is mandatory for all HTTP routes.
    tauri::async_runtime::spawn(async move {
        let app = Router::new()
            .route("/api/ping", get(handle_ping))
            .route("/api/sync/scoped/pull", get(handle_scoped_pull))
            .route("/api/sync/scoped/push", post(handle_scoped_push))
            .route("/api/sync/pull", get(handle_pull))
            .route("/api/sync/push", post(handle_push))
            .layer(DefaultBodyLimit::max(MAX_BACKUP_BYTES))
            .with_state(state);

        let addr = SocketAddr::from(([0, 0, 0, 0], SYNC_PORT));
        if let Ok(config) = identity.into_server_config().await {
            let _ = axum_server::bind_rustls(addr, config).serve(app.into_make_service_with_connect_info::<SocketAddr>()).await;
        }
    });
    Ok(pairing)
}

async fn handle_ping(State(state): State<SyncServerState>) -> Json<PeerDevice> {
    Json(current_device_info(&state.db))
}

async fn handle_scoped_pull(
    State(state): State<SyncServerState>,
    Query(query): Query<SyncQuery>,
    axum::extract::ConnectInfo(peer): axum::extract::ConnectInfo<SocketAddr>,
    headers: HeaderMap,
) -> Result<(HeaderMap, Json<SxUniBackup>), StatusCode> {
    let raw = query.scope.as_deref().ok_or(StatusCode::BAD_REQUEST)?;
    let scope = SyncScope::parse(raw)?;
    let trusted = authorize_scoped(&state, peer, &headers)?;
    let mut backup = state.db.export_backup().map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?;
    scope.limit(&mut backup);
    let mut response_headers = scoped_response(raw);
    add_trust_header(&mut response_headers, trusted);
    Ok((response_headers, Json(backup)))
}

async fn handle_scoped_push(
    State(state): State<SyncServerState>,
    Query(query): Query<SyncQuery>,
    axum::extract::ConnectInfo(peer): axum::extract::ConnectInfo<SocketAddr>,
    headers: HeaderMap,
    Json(mut backup): Json<SxUniBackup>,
) -> Result<(StatusCode, HeaderMap), StatusCode> {
    let scope = SyncScope::parse(query.scope.as_deref().ok_or(StatusCode::BAD_REQUEST)?)?;
    let trusted = authorize_scoped(&state, peer, &headers)?;
    scope.limit(&mut backup);
    state.db.apply_scoped_backup(&backup, true, scope.settings)
        .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?;
    let mut response_headers = HeaderMap::new();
    add_trust_header(&mut response_headers, trusted);
    Ok((StatusCode::NO_CONTENT, response_headers))
}

fn add_trust_header(headers: &mut HeaderMap, token: Option<uuid::Uuid>) {
    if let Some(value) = token.and_then(|id| id.to_string().parse().ok()) {
        headers.insert("x-sxuni-trust-token", value);
    }
}

async fn handle_pull(
    State(state): State<SyncServerState>,
    headers: HeaderMap,
) -> Result<Json<SxUniBackup>, StatusCode> {
    authorize(&state.active_pin, &headers)?;
    let backup = state
        .db
        .export_backup()
        .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?;
    Ok(Json(backup))
}

async fn handle_push(
    State(state): State<SyncServerState>,
    Query(query): Query<SyncQuery>,
    headers: HeaderMap,
    Json(payload): Json<SxUniBackup>,
) -> Result<Json<serde_json::Value>, StatusCode> {
    authorize(&state.active_pin, &headers)?;
    let merge = query.mode.as_deref() == Some("merge");
    state
        .db
        .apply_backup(&payload, merge)
        .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?;

    Ok(Json(serde_json::json!({ "status": "ok", "merged": merge })))
}

/// Комбинированный поиск устройств: быстрый UDP Broadcast + mDNS
pub fn discover_peers_combined() -> Vec<PeerDevice> {
    let mut found: Vec<PeerDevice> = Vec::new();
    let my_ips = get_all_lan_ips();

    // 1. UDP Broadcast в локальной Wi-Fi подсети
    if let Ok(sock) = UdpSocket::bind("0.0.0.0:0") {
        let _ = sock.set_broadcast(true);
        let _ = sock.set_read_timeout(Some(Duration::from_millis(220)));

        let mut targets = vec![format!("255.255.255.255:{}", DISCOVERY_UDP_PORT)];
        for ip in &my_ips {
            if let Ok(v4) = ip.parse::<Ipv4Addr>() {
                let o = v4.octets();
                targets.push(format!("{}.{}.{}.255:{}", o[0], o[1], o[2], DISCOVERY_UDP_PORT));
            }
        }

        for _ in 0..2 {
            for t in &targets {
                let _ = sock.send_to(b"SXUNI_DISCOVER", t);
            }
            let deadline = std::time::Instant::now() + Duration::from_millis(450);
            let mut buf = [0u8; 1024];
            while std::time::Instant::now() < deadline {
                if let Ok((len, src)) = sock.recv_from(&mut buf) {
                    let src_ip = src.ip().to_string();
                    if my_ips.contains(&src_ip) {
                        continue;
                    }
                    if let Ok(mut peer) = serde_json::from_slice::<PeerDevice>(&buf[..len]) {
                        // Всегда берём реальный IP источника пакета, чтобы не поймать туннельный адрес
                        peer.ip = src_ip;
                        if !found.iter().any(|d| d.ip == peer.ip) {
                            found.push(peer);
                        }
                    }
                }
            }
        }
    }

    // 2. Дополнительно слушаем mDNS (короткое окно 600 мс)
    if let Ok(mdns) = ServiceDaemon::new() {
        if let Ok(receiver) = mdns.browse(MDNS_SERVICE_TYPE) {
            let deadline = std::time::Instant::now() + Duration::from_millis(600);
            while std::time::Instant::now() < deadline {
                if let Ok(ServiceEvent::ServiceResolved(info)) =
                    receiver.recv_timeout(Duration::from_millis(150))
                {
                    for addr in info.get_addresses() {
                        let ip_str = addr.to_string();
                        if !my_ips.contains(&ip_str) && !found.iter().any(|d| d.ip == ip_str) {
                            let group = info
                                .get_property_val_str("group")
                                .unwrap_or("SXUni")
                                .to_string();
                            let name = info
                                .get_property_val_str("name")
                                .map(|s| s.to_string())
                                .unwrap_or_else(|| info.get_fullname().to_string());
                            found.push(PeerDevice {
                                device_name: name,
                                ip: ip_str,
                                port: info.get_port(),
                                group_name: group,
                            });
                        }
                    }
                }
            }
        }
        let _ = mdns.shutdown();
    }

    found
}

pub async fn identify_discovered_peers(
    peers: Vec<PeerDevice>,
    known: &[KnownPeer],
) -> Vec<(PeerDevice, Option<uuid::Uuid>)> {
    let mut peers: Vec<_> = peers.into_iter().map(|peer| (peer, None)).collect();
    if known.is_empty() { return peers; }
    let mut checks = tokio::task::JoinSet::new();
    for (index, (peer, _)) in peers.iter().take(12).enumerate() {
        let Ok(ip) = peer.ip.parse::<Ipv4Addr>() else { continue };
        if !(ip.is_private() || ip.is_link_local()) || peer.port != SYNC_PORT { continue; }
        let address = SocketAddr::new(ip.into(), peer.port);
        let identities: Vec<_> = known.iter().take(12).map(|peer| (peer.id, peer.certificate.clone())).collect();
        checks.spawn(async move {
            for (id, certificate) in identities {
                if pinned_ping(address, &certificate).await { return (index, Some(id)); }
            }
            (index, None)
        });
    }
    let _ = tokio::time::timeout(Duration::from_secs(3), async {
        while let Some(result) = checks.join_next().await {
            if let Ok((index, id)) = result { peers[index].1 = id; }
        }
    }).await;
    peers
}

async fn pinned_ping(address: SocketAddr, certificate: &str) -> bool {
    let Ok((client, origin)) = pairing_client(address, certificate) else { return false };
    client.get(format!("{origin}/api/ping"))
        .timeout(Duration::from_millis(450))
        .send().await.is_ok_and(|response| response.status().is_success())
}

#[cfg(test)]
mod tests {
    use super::*;
    use axum::http::HeaderValue;
    use std::sync::Mutex;

    #[tokio::test]
    async fn interrupted_note_push_does_not_save_or_consume_the_pairing() {
        let database = Arc::new(AppDatabase::new(":memory:".into()).unwrap());
        let mut grant = SyncGrant::new("654321".into());
        grant.allow_trust = true;
        let state = SyncServerState {
            db: database.clone(),
            active_pin: Arc::new(Mutex::new(Some(grant))),
            trusted: Arc::new(TrustStore::open(None)),
        };
        let identity = sx_sync::Identity::generate().unwrap();
        let certificate = identity.pairing_certificate();
        let tls = identity.into_server_config().await.unwrap();
        let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let address = listener.local_addr().unwrap();
        let service = Router::new().route("/api/sync/scoped", post(handle_scoped_push)).with_state(state.clone());
        let server = axum_server::from_tcp_rustls(listener, tls).unwrap();
        let task = tokio::spawn(server.serve(service.into_make_service_with_connect_info::<SocketAddr>()));
        let (client, origin) = pairing_client(address, &certificate).unwrap();
        let sender = AppDatabase::new(":memory:".into()).unwrap();
        sender.save_notebook_note(None, "test note".into(), None, None).unwrap();
        let content = serde_json::to_string(&sender.export_backup().unwrap()).unwrap();
        let request = || client.post(format!("{origin}/api/sync/scoped?scope=notes"))
            .header("content-type", "application/json").header("x-sxuni-pin", "654321");
        let response = request().body(content.as_bytes()[..content.len() / 2].to_vec()).send().await.unwrap();
        assert!(response.status().is_client_error());
        assert!(database.list_notes().unwrap().is_empty());
        assert!(state.active_pin.lock().unwrap().is_some());
        assert_eq!(request().body(content).send().await.unwrap().status(), StatusCode::NO_CONTENT);
        assert_eq!(database.list_notes().unwrap().len(), 1);
        assert!(state.active_pin.lock().unwrap().is_none());
        task.abort();
    }

    #[tokio::test]
    async fn discovery_ping_uses_the_pinned_certificate_at_the_candidate_address() {
        let identity = sx_sync::Identity::generate().unwrap();
        let certificate = identity.pairing_certificate();
        let other_certificate = sx_sync::Identity::generate().unwrap().pairing_certificate();
        let tls = identity.into_server_config().await.unwrap();
        let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let address = listener.local_addr().unwrap();
        let service = Router::new().route("/api/ping", get(|| async { "ok" }));
        let server = axum_server::from_tcp_rustls(listener, tls).unwrap();
        let task = tokio::spawn(server.serve(service.into_make_service()));
        assert!(pinned_ping(address, &certificate).await);
        assert!(!pinned_ping(address, &other_certificate).await);
        task.abort();
    }

    #[test]
    fn approval_is_consumed_after_one_transfer() {
        let grant = Mutex::new(Some(SyncGrant::new("654321".into())));
        let mut headers = HeaderMap::new();
        headers.insert("x-sxuni-pin", HeaderValue::from_static("654321"));
        assert!(authorize(&grant, &headers).is_ok());
        assert_eq!(authorize(&grant, &headers), Err(StatusCode::UNAUTHORIZED));
    }

    #[test]
    fn scoped_trust_requires_approval_and_can_be_revoked() {
        let state = SyncServerState {
            db: Arc::new(AppDatabase::new(":memory:".into()).unwrap()),
            active_pin: Arc::new(std::sync::Mutex::new(Some(SyncGrant::new("654321".into())))),
            trusted: Arc::new(TrustStore::open(Some(Arc::new(sx_vault::Vault::with_store("test.sxuni", keyring_core::mock::Store::new().unwrap()))))),
        };
        let source = "192.0.2.1:50000".parse().unwrap();
        let other = "192.0.2.2:50000".parse().unwrap();
        let mut headers = HeaderMap::new();
        headers.insert("x-sxuni-pin", "654321".parse().unwrap());
        headers.insert("x-sxuni-request-trust", "1".parse().unwrap());
        assert_eq!(authorize_scoped(&state, source, &headers), Ok(None));
        let mut grant = SyncGrant::new("654321".into());
        grant.allow_trust = true;
        *state.active_pin.lock().unwrap() = Some(grant);
        let token = authorize_scoped(&state, source, &headers).unwrap().unwrap();
        headers.clear();
        add_trust_header(&mut headers, Some(token));
        assert_eq!(authorize_scoped(&state, source, &headers), Ok(None));
        assert_eq!(authorize_scoped(&state, other, &headers), Ok(None));
        let id = state.trusted.list().unwrap()[0].0;
        let reopened = TrustStore::open(state.trusted.vault.clone());
        assert_eq!(reopened.list().unwrap()[0].0, id);
        state.trusted.revoke(Some(id)).unwrap();
        assert!(TrustStore::open(state.trusted.vault.clone()).list().unwrap().is_empty());
        assert_eq!(authorize_scoped(&state, source, &headers), Err(StatusCode::UNAUTHORIZED));
    }

    #[test]
    fn approval_expires_and_counts_failed_attempts() {
        let mut expired = SyncGrant::new("654321".into());
        expired.expires_at = Instant::now();
        let grant = Mutex::new(Some(expired));
        assert_eq!(authorize(&grant, &HeaderMap::new()), Err(StatusCode::UNAUTHORIZED));
        assert!(grant.lock().unwrap().is_none());

        *grant.lock().unwrap() = Some(SyncGrant::new("654321".into()));
        for _ in 0..5 {
            assert_eq!(authorize(&grant, &HeaderMap::new()), Err(StatusCode::UNAUTHORIZED));
        }
        assert!(grant.lock().unwrap().is_none());
    }
}
