export interface AiPreset {
  id: string;
  title: string;
  prompt: string;
}

export interface ThemePreset {
  id: string;
  name: string;
  accent: string;
  bg: string;
  glow_intensity: number;
  card_radius: number;
}

export interface SystemThemeInfo {
  accent_hex: string;
  is_dark: boolean;
  source: string;
}

export interface AiTestResult {
  ok: boolean;
  status_code: number;
  latency_ms: number;
  message: string;
  endpoint: string;
}

export interface CityGeoResult {
  name: string;
  region: string;
  country: string;
  latitude: number;
  longitude: number;
}

export interface WeatherForecast {
  city: string;
  current_temp: number;
  apparent_temp: number;
  wind_speed: number;
  precipitation_mm: number;
  weather_code: number;
  condition_text: string;
  today_min: number;
  today_max: number;
  today_precip_prob: number;
  tomorrow_min: number;
  tomorrow_max: number;
  tomorrow_precip_prob: number;
  tomorrow_condition: string;
  updated_at: number;
}

export interface CalendarEventItem {
  title: string;
  start: string;
  end: string;
  all_day: boolean;
  location: string;
  calendar_name: string;
}

export interface UniGroupItem {
  id: string;
  name: string;
  url: string;
  faculty: string;
}

export interface CustomMediaAssets {
  icon_data_url: string | null;
  akriya_data_url: string | null;
  media_folder_path: string;
}

export type AiResponseLength = "short" | "medium" | "detailed";
export type LiveTimerMode = "10min" | "all_day";

export interface UserProfile {
  id: string;
  user_name: string;
  user_gender: string;
  address_mode: string;
  ai_persona: string;
  custom_system_prompt: string;
  uni_provider: string;
  uni_name: string;
  uni_endpoint: string;
  group_name: string;
  subgroup: number;
  theme_id: string;
  custom_accent: string;
  custom_bg: string;
  glow_intensity: number;
  card_radius: number;
  saved_theme_presets: ThemePreset[];
  ai_provider: string;
  ai_api_key: string;
  ai_model: string;
  ai_base_url: string;
  ai_response_length: AiResponseLength | string;
  ai_calendar_enabled: boolean;
  calendar_ics_url: string;
  weather_city: string;
  weather_lat: number | null;
  weather_lon: number | null;
  notify_before_start: boolean;
  notify_windows?: boolean;
  app_update_auto_check?: boolean;
  app_update_preview?: boolean;
  schedule_refresh_minutes?: number | null;
  schedule_refresh_focus?: boolean;
  quiet_hours_start?: string | null;
  quiet_hours_end?: string | null;
  notify_start_mins: number;
  notify_before_end: boolean;
  notify_end_mins: number;
  live_notification_enabled: boolean;
  live_alerts_island_enabled: boolean;
  live_timer_mode: LiveTimerMode | string;
  haptics_enabled: boolean;
  custom_presets: AiPreset[];
  updated_at: number;
}

export type LessonType = "lecture" | "practice" | "lab" | "exam";

export interface ChatThread {
  title?: string | null;
  id: string;
  messages: AiChatMessage[];
}

export interface NotebookDetails {
  title?: string;
  pinned: boolean;
  favorite: boolean;
  tags: string[];
  tasks: { text: string; done: boolean }[];
}

export interface NotebookNote {
  details?: NotebookDetails;
  lesson_id: string;
  note: string | null;
  deadline: string | null;
  updated_at: number;
}

export interface Lesson {
  id: string;
  date: string;
  day_of_week: number;
  lesson_number: number;
  start_time: string;
  end_time: string;
  subject: string;
  lesson_type: LessonType | string;
  classroom: string;
  building: string;
  teacher: string;
  group_name: string;
  subgroup: number;
  week_parity: "all" | "even" | "odd" | string;
  is_changed: boolean;
  diff_details?: string | null;
  note?: string | null;
  deadline?: string | null;
  updated_at: number;
}

export interface CustomParserConfig {
  id: string;
  uni_title: string;
  schedule_url_template: string;
  container_selector: string;
  time_selector: string;
  subject_selector: string;
  type_selector: string;
  teacher_selector: string;
  room_selector: string;
}

export interface CacheMetadata {
  last_sync_timestamp: number;
  last_sync_human: string;
  is_offline_fallback: boolean;
  status_message: string;
  changed_lessons_count: number;
}

export interface BootstrapState {
  has_profile: boolean;
  profile: UserProfile | null;
  lessons: Lesson[];
  cache_meta: CacheMetadata;
  custom_parsers: CustomParserConfig[];
  local_ip: string;
  sync_port: number;
}

export interface PeerDevice {
  device_name: string;
  ip: string;
  port: number;
  group_name: string;
}

export interface AiChatMessage {
  role: "user" | "assistant" | "system";
  content: string;
}

export interface SXUniNativeBridge {
  installStagedUpdate?: () => string;
  notificationHistory?: () => string;
  syncNativeData(jsonPayload: string): boolean;
  triggerHaptic(pattern: string): void;
  hasNotificationPermission(): boolean;
  requestNotificationPermission(): boolean;
  hasCalendarPermission(): boolean;
  requestCalendarPermission(): boolean;
  getCalendarEventsJson(): string;
  canPostPromotedNotifications(): boolean;
  openLiveAlertsSettings(): void;
  showTestLiveIsland(): boolean;
  dismissLiveIsland(): void;
  setSystemBars(bgHex: string, isLight: boolean): void;
}

declare global {
  interface Window {
    __SXUNI_DEVICE_THEME__?: {
      accent: string;
      isDark: boolean;
      source: string;
    };
    SXUniNative?: SXUniNativeBridge;
  }
}
