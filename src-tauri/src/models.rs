use serde::{Deserialize, Serialize};

fn default_true() -> bool {
    true
}

fn default_start_mins() -> u16 {
    10
}

fn default_end_mins() -> u16 {
    5
}

fn default_live_mode() -> String {
    "10min".to_string()
}

fn default_ai_length() -> String {
    "medium".to_string()
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AiPreset {
    pub id: String,
    pub title: String,
    pub prompt: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ThemePreset {
    pub id: String,
    pub name: String,
    pub accent: String,
    pub bg: String,
    pub glow_intensity: f32,
    pub card_radius: u8,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SystemThemeInfo {
    pub accent_hex: String,
    pub is_dark: bool,
    pub source: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AiTestResult {
    pub ok: bool,
    pub status_code: u16,
    pub latency_ms: u64,
    pub message: String,
    pub endpoint: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CityGeoResult {
    pub name: String,
    pub region: String,
    pub country: String,
    pub latitude: f64,
    pub longitude: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WeatherForecast {
    pub city: String,
    pub current_temp: f64,
    pub apparent_temp: f64,
    pub wind_speed: f64,
    pub precipitation_mm: f64,
    pub weather_code: i32,
    pub condition_text: String,
    pub today_min: f64,
    pub today_max: f64,
    pub today_precip_prob: i32,
    pub tomorrow_min: f64,
    pub tomorrow_max: f64,
    pub tomorrow_precip_prob: i32,
    pub tomorrow_condition: String,
    pub updated_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CalendarEventItem {
    pub title: String,
    pub start: String,
    pub end: String,
    #[serde(default)]
    pub all_day: bool,
    #[serde(default)]
    pub location: String,
    #[serde(default)]
    pub calendar_name: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct UniGroupItem {
    pub id: String,
    pub name: String,
    pub url: String,
    pub faculty: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CustomMediaAssets {
    pub icon_data_url: Option<String>,
    pub akriya_data_url: Option<String>,
    pub media_folder_path: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct UserProfile {
    pub id: String,
    pub user_name: String,
    pub user_gender: String,
    pub address_mode: String,
    pub ai_persona: String,
    #[serde(default)]
    pub custom_system_prompt: String,
    pub uni_provider: String,
    pub uni_name: String,
    #[serde(default)]
    pub uni_endpoint: String,
    pub group_name: String,
    #[serde(default)]
    pub subgroup: u8,
    pub theme_id: String,
    pub custom_accent: String,
    pub custom_bg: String,
    pub glow_intensity: f32,
    pub card_radius: u8,
    #[serde(default)]
    pub saved_theme_presets: Vec<ThemePreset>,
    pub ai_provider: String,
    #[serde(default)]
    pub ai_api_key: String,
    pub ai_model: String,
    #[serde(default)]
    pub ai_base_url: String,
    #[serde(default = "default_ai_length")]
    pub ai_response_length: String,
    #[serde(default)]
    pub ai_calendar_enabled: bool,
    #[serde(default)]
    pub calendar_ics_url: String,
    #[serde(default)]
    pub weather_city: String,
    #[serde(default)]
    pub weather_lat: Option<f64>,
    #[serde(default)]
    pub weather_lon: Option<f64>,
    #[serde(default)]
    pub notify_before_start: bool,
    #[serde(default)]
    pub notify_windows: bool,
    #[serde(default)]
    pub app_update_auto_check: bool,
    #[serde(default)]
    pub app_update_preview: bool,
    #[serde(default)]
    pub schedule_refresh_minutes: Option<u16>,
    #[serde(default)]
    pub schedule_refresh_focus: bool,
    #[serde(default)]
    pub quiet_hours_start: Option<String>,
    #[serde(default)]
    pub quiet_hours_end: Option<String>,
    #[serde(default = "default_start_mins")]
    pub notify_start_mins: u16,
    #[serde(default)]
    pub notify_before_end: bool,
    #[serde(default = "default_end_mins")]
    pub notify_end_mins: u16,
    #[serde(default)]
    pub live_notification_enabled: bool,
    #[serde(default)]
    pub live_alerts_island_enabled: bool,
    #[serde(default = "default_live_mode")]
    pub live_timer_mode: String,
    #[serde(default = "default_true")]
    pub haptics_enabled: bool,
    #[serde(default)]
    pub custom_presets: Vec<AiPreset>,
    pub updated_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Lesson {
    pub id: String,
    pub date: String,
    pub day_of_week: u8,
    pub lesson_number: u8,
    pub start_time: String,
    pub end_time: String,
    pub subject: String,
    pub lesson_type: String,
    pub classroom: String,
    pub building: String,
    pub teacher: String,
    pub group_name: String,
    pub subgroup: u8,
    pub week_parity: String,
    pub is_changed: bool,
    pub diff_details: Option<String>,
    pub note: Option<String>,
    pub deadline: Option<String>,
    pub updated_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CustomParserConfig {
    pub id: String,
    pub uni_title: String,
    pub schedule_url_template: String,
    pub container_selector: String,
    pub time_selector: String,
    pub subject_selector: String,
    pub type_selector: String,
    pub teacher_selector: String,
    pub room_selector: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CacheMetadata {
    pub last_sync_timestamp: i64,
    pub last_sync_human: String,
    pub is_offline_fallback: bool,
    pub status_message: String,
    pub changed_lessons_count: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BootstrapState {
    pub has_profile: bool,
    pub profile: Option<UserProfile>,
    pub lessons: Vec<Lesson>,
    pub cache_meta: CacheMetadata,
    pub custom_parsers: Vec<CustomParserConfig>,
    pub local_ip: String,
    pub sync_port: u16,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SxUniBackup {
    pub version: String,
    pub exported_at: i64,
    pub device_name: String,
    pub profile: UserProfile,
    pub lessons: Vec<Lesson>,
    pub custom_parsers: Vec<CustomParserConfig>,
    #[serde(default)]
    pub notes: Vec<LessonNote>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LessonNote {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub details: Option<NotebookDetails>,
    pub lesson_id: String,
    pub note: Option<String>,
    pub deadline: Option<String>,
    pub updated_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PeerDevice {
    pub device_name: String,
    pub ip: String,
    pub port: u16,
    pub group_name: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ChatThread {
    #[serde(default)]
    pub title: Option<String>,
    pub id: String,
    pub messages: Vec<AiChatMessage>,
}

#[derive(Debug, Default, Deserialize)]
#[serde(default)]
pub struct AiContext {
    pub schedule: bool,
    pub notes: bool,
    pub deadlines: bool,
    pub weather: bool,
    pub calendar: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AiChatMessage {
    pub role: String,
    pub content: String,
}
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct NotebookDetails {
    #[serde(skip_serializing_if = "String::is_empty")]
    pub title: String,
    pub pinned: bool,
    pub favorite: bool,
    pub tags: Vec<String>,
    pub tasks: Vec<NotebookTask>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct NotebookTask {
    pub text: String,
    pub done: bool,
}
