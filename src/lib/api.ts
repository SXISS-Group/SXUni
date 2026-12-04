import { applyThemeTokens, buildMaterialYouPalette, hexToHsl } from "@sx-group/theme";
import { Channel, invoke } from "@tauri-apps/api/core";
import {
  AiChatMessage,
  AiTestResult,
  BootstrapState,
  CacheMetadata,
  CalendarEventItem,
  CityGeoResult,
  CustomMediaAssets,
  CustomParserConfig,
  Lesson,
  PeerDevice,
  SystemThemeInfo,
  UniGroupItem,
  UserProfile,
  WeatherForecast,
} from "../types";

export const isAndroidDevice = (): boolean =>
  typeof navigator !== "undefined" && /Android/i.test(navigator.userAgent);

export interface AiProviderPreset {
  id: string;
  name: string;
  defaultModel: string;
  baseUrl: string;
  hint: string;
  needsKey: boolean;
}

export const AI_PROVIDERS: AiProviderPreset[] = [
  { id: "openrouter", name: "OpenRouter", defaultModel: "deepseek/deepseek-chat", baseUrl: "https://openrouter.ai/api/v1", hint: "Шлюз с идентификаторами моделей вида провайдер/модель", needsKey: true },
  { id: "deepseek", name: "DeepSeek", defaultModel: "deepseek-chat", baseUrl: "https://api.deepseek.com/v1", hint: "OpenAI-совместимый API", needsKey: true },
  { id: "vsegpt", name: "VseGPT", defaultModel: "openai/gpt-4o-mini", baseUrl: "https://api.vsegpt.ru/v1", hint: "OpenAI-совместимый API", needsKey: true },
  { id: "proxyapi", name: "ProxyAPI", defaultModel: "gpt-4o-mini", baseUrl: "https://api.proxyapi.ru/openai/v1", hint: "OpenAI-совместимый API", needsKey: true },
  { id: "groq", name: "Groq Cloud", defaultModel: "llama-3.3-70b-versatile", baseUrl: "https://api.groq.com/openai/v1", hint: "OpenAI-совместимый API", needsKey: true },
  { id: "gemini", name: "Google Gemini", defaultModel: "gemini-2.0-flash", baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai", hint: "Совместимый с OpenAI интерфейс Google AI Studio", needsKey: true },
  { id: "openai", name: "OpenAI", defaultModel: "gpt-4o-mini", baseUrl: "https://api.openai.com/v1", hint: "OpenAI API", needsKey: true },
  { id: "mistral", name: "Mistral AI", defaultModel: "mistral-small-latest", baseUrl: "https://api.mistral.ai/v1", hint: "OpenAI-совместимый API", needsKey: true },
  { id: "together", name: "Together AI", defaultModel: "meta-llama/Llama-3.3-70B-Instruct-Turbo", baseUrl: "https://api.together.xyz/v1", hint: "OpenAI-совместимый API", needsKey: true },
  { id: "fireworks", name: "Fireworks AI", defaultModel: "accounts/fireworks/models/llama-v3p3-70b-instruct", baseUrl: "https://api.fireworks.ai/inference/v1", hint: "OpenAI-совместимый API", needsKey: true },
  { id: "cerebras", name: "Cerebras Cloud", defaultModel: "llama-3.3-70b", baseUrl: "https://api.cerebras.ai/v1", hint: "OpenAI-совместимый API", needsKey: true },
  { id: "xai", name: "xAI", defaultModel: "grok-2-latest", baseUrl: "https://api.x.ai/v1", hint: "Модели Grok", needsKey: true },
  { id: "ollama", name: "Ollama", defaultModel: "llama3.2", baseUrl: "http://127.0.0.1:11434/v1", hint: "Локальный сервер Ollama", needsKey: false },
  { id: "lmstudio", name: "LM Studio", defaultModel: "local-model", baseUrl: "http://127.0.0.1:1234/v1", hint: "Локальный сервер LM Studio", needsKey: false },
  { id: "custom", name: "Свой OpenAI-совместимый API", defaultModel: "gpt-4o-mini", baseUrl: "https://api.example.com/v1", hint: "Укажи базовый адрес API и модель", needsKey: false },
];

export const RUSSIAN_UNIVERSITIES = [
  { name: "ТГАСУ (Томский государственный архитектурно-строительный университет)", provider: "tsuab", defaultUrl: "https://rasp.tsuab.ru/groups" },
  { name: "НИ ТГУ (Томский государственный университет)", provider: "modeus", defaultUrl: "https://tsu.modeus.org" },
  { name: "НИ ТПУ (Томский политехнический университет)", provider: "ruz", defaultUrl: "https://rasp.tpu.ru" },
  { name: "ТУСУР (Томск)", provider: "1c_uni", defaultUrl: "https://timetable.tusur.ru" },
  { name: "СибГМУ (Томск)", provider: "1c_uni", defaultUrl: "https://ssmu.ru" },
  { name: "НГТУ НЭТИ (Новосибирск)", provider: "1c_uni", defaultUrl: "https://nstu.ru" },
  { name: "УрФУ (Екатеринбург — Modeus)", provider: "modeus", defaultUrl: "https://urfu.modeus.org" },
  { name: "НИУ ВШЭ (РУЗ)", provider: "ruz", defaultUrl: "https://ruz.hse.ru" },
  { name: "МГТУ им. Баумана", provider: "ruz", defaultUrl: "https://bmstu.ru" },
  { name: "СПбПУ Петра Великого", provider: "spbstu", defaultUrl: "https://ruz.spbstu.ru" },
  { name: "КузГТУ им. Т. Ф. Горбачёва", provider: "kuzstu", defaultUrl: "https://portal.kuzstu.ru" },
  { name: "Другой ВУЗ / Колледж СПО (Своя ссылка или ручной режим)", provider: "manual", defaultUrl: "" },
];

let scheduleRequest: Promise<[Lesson[], CacheMetadata]> | undefined;

export const SxApi = {
  async getSystemTheme(): Promise<SystemThemeInfo> {
    if (typeof window !== "undefined" && window.__SXUNI_DEVICE_THEME__) {
      return {
        accent_hex: window.__SXUNI_DEVICE_THEME__.accent,
        is_dark: window.__SXUNI_DEVICE_THEME__.isDark,
        source: window.__SXUNI_DEVICE_THEME__.source,
      };
    }
    return await invoke<SystemThemeInfo>("get_system_theme");
  },

  async syncCalendarCache(events: CalendarEventItem[]): Promise<number> {
    return await invoke<number>("sync_calendar_cache", { events });
  },

  async parseCalendarIcsText(rawIcs: string): Promise<CalendarEventItem[]> {
    return await invoke<CalendarEventItem[]>("parse_calendar_ics_text", { rawIcs });
  },

  async fetchIcsCalendar(url: string): Promise<CalendarEventItem[]> {
    return await invoke<CalendarEventItem[]>("fetch_ics_calendar", { url });
  },

  async searchWeatherCities(query: string): Promise<CityGeoResult[]> {
    return await invoke<CityGeoResult[]>("search_weather_cities", { query });
  },

  async getWeatherForecast(
    city: string,
    lat: number,
    lon: number,
    force = false
  ): Promise<WeatherForecast> {
    return await invoke<WeatherForecast>("get_weather_forecast", {
      city,
      lat,
      lon,
      force,
    });
  },

  async getLanIps(): Promise<string[]> {
    return await invoke<string[]>("get_lan_ips");
  },

  async pingPeer(peerIp: string, peerPort: number, certificate: string): Promise<PeerDevice> {
    return await invoke<PeerDevice>("ping_peer", { peerIp, peerPort, certificate });
  },

  async testAiConnection(profile: UserProfile): Promise<AiTestResult> {
    return await invoke<AiTestResult>("test_ai_connection", { profile });
  },

  async getCustomMedia(): Promise<CustomMediaAssets> {
    return await invoke<CustomMediaAssets>("get_custom_media");
  },

  async fetchUniGroups(provider: string, query: string): Promise<UniGroupItem[]> {
    return await invoke<UniGroupItem[]>("fetch_uni_groups", { provider, query });
  },

  async fullReset(): Promise<BootstrapState> {
    return await invoke<BootstrapState>("reset_all_data");
  },

  async getBootstrapState(): Promise<BootstrapState> {
    return await invoke<BootstrapState>("get_bootstrap_state");
  },

  async saveProfile(profile: UserProfile, fetchNow = true): Promise<BootstrapState> {
    return await invoke<BootstrapState>("save_profile", { profile, fetchNow });
  },

  async syncSchedule(automatic = false): Promise<[Lesson[], CacheMetadata]> {
    if (automatic) return scheduleRequest ?? invoke<[Lesson[], CacheMetadata]>("sync_schedule", { automatic });
    scheduleRequest ??= invoke<[Lesson[], CacheMetadata]>("sync_schedule").finally(() => { scheduleRequest = undefined; });
    return await scheduleRequest;
  },
  async rescheduleWindowsNotifications(): Promise<boolean> {
    return await invoke<boolean>("reschedule_windows_notifications");
  },

  async upsertManualLesson(lesson: Lesson): Promise<Lesson[]> {
    return await invoke<Lesson[]>("upsert_manual_lesson", { lesson });
  },

  async deleteLesson(lessonId: string): Promise<Lesson[]> {
    return await invoke<Lesson[]>("delete_lesson", { lessonId });
  },

  async listChatThreads() {
    return await invoke<import("../types").ChatThread[]>("list_chat_threads");
  },

  async saveChatThread(thread: import("../types").ChatThread) {
    await invoke("save_chat_thread", { thread });
  },

  async deleteChatThread(id: string) {
    await invoke("delete_chat_thread", { id });
  },

  async listNotebook() {
    return await invoke<import("../types").NotebookNote[]>("list_notebook");
  },
  async deleteNotebookNote(id: string) {
    await invoke("delete_notebook_note", { id });
  },

  async saveNotebookNote(id: string | null, body: string, deadline: string | null, details?: import("../types").NotebookDetails) {
    return await invoke<string>("save_notebook_note", { id, body, deadline, details });
  },

  async updateLessonNote(
    lessonId: string,
    note: string | null,
    deadline: string | null
  ): Promise<Lesson[]> {
    return await invoke<Lesson[]>("update_lesson_note", {
      lessonId,
      note: note && note.trim() ? note.trim() : null,
      deadline: deadline && deadline.trim() ? deadline.trim() : null,
    });
  },

  async importScheduleFile(
    content: string,
    format: string,
    groupName: string
  ): Promise<Lesson[]> {
    return await invoke<Lesson[]>("import_schedule_file", {
      content,
      format,
      groupName,
    });
  },

  async saveCustomParser(config: CustomParserConfig): Promise<CustomParserConfig[]> {
    return await invoke<CustomParserConfig[]>("save_custom_parser", { config });
  },

  async exportBackup(): Promise<string> {
    return await invoke<string>("export_sxuni_backup");
  },

  async importBackup(rawJson: string, merge: boolean): Promise<BootstrapState> {
    return await invoke<BootstrapState>("import_sxuni_backup", { rawJson, merge });
  },

  async setLanSyncPin(pin: string, allowTrust = false): Promise<string> {
    return await invoke<string>("set_lan_sync_pin", { pin, allowTrust });
  },

  async discoverLanPeers(): Promise<[PeerDevice, string | null][]> {
    return await invoke<[PeerDevice, string | null][]>("discover_trusted_lan_peers");
  },

  async revokeLanTrust(id?: string) { await invoke("revoke_lan_trust", { id }); },
  async listLanTrust() { return await invoke<[string, string][]>("list_lan_trust"); },
  async listLanHistory() { return await invoke<[number, string, string][]>("list_lan_history"); },
  async listKnownPeers() { return await invoke<[string, string, number][]>("list_known_peers"); },
  async forgetKnownPeer(id: string) { await invoke("forget_known_peer", { id }); },

  async syncWithPeer(
    peerIp: string,
    peerPort: number,
    pin: string,
    certificate: string,
    mode: "pull" | "push" | "merge",
    scope: string,
    transferId: string,
    onProgress: (progress: [number, number | null]) => void,
    knownPeerId?: string,
    requestTrust?: boolean,
  ): Promise<BootstrapState> {
    return await invoke<BootstrapState>("sync_with_peer", {
      knownPeerId,
      requestTrust,
      peerIp,
      peerPort,
      pin,
      certificate,
      mode,
      scope,
      transferId,
      progress: new Channel(onProgress),
    });
  },

  async stopLanTransfer(transferId: string) {
    await invoke("stop_lan_transfer", { transferId });
  },

  async askAkriya(
    history: AiChatMessage[],
    userQuery: string,
    context: Record<string, boolean>,
    requestId: string,
    onChunk: (text: string) => void,
    calendarEvents?: CalendarEventItem[]
  ): Promise<string> {
    const updates = new Channel<string>(onChunk);
    return await invoke<string>("ask_akriya_ai", {
      history,
      userQuery,
      context,
      requestId,
      updates,
      calendarEvents: calendarEvents && calendarEvents.length > 0 ? calendarEvents : null,
    });
  },
  async stopAkriya(requestId: string) {
    await invoke("stop_akriya_ai", { requestId });
  },
};

let cachedSystemTheme: SystemThemeInfo = {
  accent_hex: "#B892FF",
  is_dark: true,
  source: "Default",
};

export function setCachedSystemTheme(info: SystemThemeInfo) {
  cachedSystemTheme = info;
}

export function getCachedSystemTheme(): SystemThemeInfo {
  return cachedSystemTheme;
}

export function normalizeThemeId(raw?: string | null): string {
  if (!raw || raw === "obsidian") return "lavender_glass";
  if (raw === "daylight") return "material_you";
  return raw;
}

export function applyThemeVariables(
  profile: UserProfile | null,
  sysOverride?: SystemThemeInfo
) {
  const root = document.documentElement;
  if (isAndroidDevice()) {
    root.classList.add("is-android");
  }

  const themeId = normalizeThemeId(profile?.theme_id);
  const radius = profile?.card_radius ?? 22;
  const glow = profile?.glow_intensity ?? 0.8;
  const sys = sysOverride || cachedSystemTheme;

  const palettes: Record<
    string,
    {
      bgPrimary: string;
      barHex: string;
      isLight: boolean;
      bgSecondary: string;
      bgCard: string;
      textPrimary: string;
      textMuted: string;
      accent: string;
      border: string;
      orb1: string;
      orb2: string;
    }
  > = {
    lavender_glass: {
      bgPrimary: "#09080F",
      barHex: "#09080F",
      isLight: false,
      bgSecondary: "rgba(25, 20, 42, 0.82)",
      bgCard: "rgba(33, 27, 56, 0.68)",
      textPrimary: "#F5F3FF",
      textMuted: "#A79EC7",
      accent: "#B892FF",
      border: "rgba(196, 181, 253, 0.18)",
      orb1: "rgba(184, 146, 255, 0.22)",
      orb2: "rgba(139, 92, 246, 0.18)",
    },
    amoled: {
      bgPrimary: "#000000",
      barHex: "#000000",
      isLight: false,
      bgSecondary: "#111114",
      bgCard: "#101013",
      textPrimary: "#FFFFFF",
      textMuted: "#B7B6C0",
      accent: "#C084FC",
      border: "rgba(224, 218, 237, 0.19)",
      orb1: "rgba(192, 132, 252, 0.16)",
      orb2: "rgba(126, 34, 206, 0.14)",
    },
    cyber_mint: {
      bgPrimary: "#061110",
      barHex: "#061110",
      isLight: false,
      bgSecondary: "rgba(12, 30, 28, 0.86)",
      bgCard: "rgba(17, 42, 39, 0.72)",
      textPrimary: "#ECFDF5",
      textMuted: "#82B3A9",
      accent: "#34D399",
      border: "rgba(52, 211, 153, 0.22)",
      orb1: "rgba(52, 211, 153, 0.22)",
      orb2: "rgba(16, 185, 129, 0.16)",
    },
    material_you: buildMaterialYouPalette(sys.accent_hex || "#B892FF", sys.is_dark),
    material_you_light: buildMaterialYouPalette(sys.accent_hex || "#B892FF", false),
    material_you_dark: buildMaterialYouPalette(sys.accent_hex || "#B892FF", true),
    custom: (() => {
      const accent = profile?.custom_accent || "#B892FF";
      const bg = profile?.custom_bg || "#09080F";
      const { h, l } = hexToHsl(bg);
      const isLightBg = l > 60;
      return {
        bgPrimary: bg,
        barHex: bg,
        isLight: isLightBg,
        bgSecondary: isLightBg ? "rgba(255, 255, 255, 0.84)" : `hsla(${h}, 24%, 15%, 0.86)`,
        bgCard: isLightBg ? "rgba(255, 255, 255, 0.90)" : `hsla(${h}, 24%, 19%, 0.72)`,
        textPrimary: isLightBg ? "#111827" : "#F5F3FF",
        textMuted: isLightBg ? "#4B5563" : "#A79EC7",
        accent,
        border: isLightBg ? "rgba(17, 24, 39, 0.14)" : "rgba(255, 255, 255, 0.16)",
        orb1: `${accent}36`,
        orb2: `${accent}24`,
      };
    })(),
  };

  const p = palettes[themeId] || palettes.lavender_glass;
  applyThemeTokens(root, p, { id: themeId, radius, glow });

  try {
    if (typeof window !== "undefined" && window.SXUniNative) {
      window.SXUniNative.setSystemBars(p.barHex, p.isLight);
    }
  } catch {
    // ignore
  }
}
