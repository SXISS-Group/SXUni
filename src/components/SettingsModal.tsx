import { appUpdateConfig, releaseCheck } from "../lib/updateConfig";
import interLicense from "@sx-group/theme/OFL-Inter.txt?raw";
import thirdPartyNotices from "../../THIRD_PARTY_NOTICES.md?raw";
import { ExternalLink as BrowserLink } from "./ExternalLink";
import { Motion, UI } from "@sx-group/design-system";
import React, { useEffect, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  X,
  Save,
  Palette,
  Code2,
  GraduationCap,
  Check,
  RotateCcw,
  ShieldCheck,
  Cpu,
  Activity,
  BookmarkPlus,
  Trash2,
  Smartphone,
  Bell,
  CloudSun,
  Vibrate,
  Search,
  Calendar,
  Upload,
  Sparkles,
  ExternalLink,
  Play,
  EyeOff,
} from "lucide-react";
import {
  AiResponseLength,
  AiTestResult,
  BootstrapState,
  CityGeoResult,
  CustomMediaAssets,
  CustomParserConfig,
  LiveTimerMode,
  ThemePreset,
  UniGroupItem,
  UserProfile,
  WeatherForecast,
} from "../types";
import {
  AI_PROVIDERS,
  applyThemeVariables,
  getCachedSystemTheme,
  normalizeThemeId,
  RUSSIAN_UNIVERSITIES,
  setCachedSystemTheme,
  SxApi,
} from "../lib/api";
import {
  hasAndroidCalendarBridge,
  readAndroidCalendarEvents,
  requestCalendarAccess,
} from "../lib/calendar";
import { Haptics } from "../lib/haptics";
import {
  dismissLiveIslandNow,
  hasAndroidLiveAlertsBridge,
  openLiveAlertsSystemSettings,
  requestNotificationAccess,
  triggerTestLiveIsland,
} from "../lib/notifications";
import { SpringModal } from "./SpringModal";
import { PrivacyPolicyModal } from "./PrivacyPolicyModal";

interface Props {
  profile: UserProfile;
  customParsers: CustomParserConfig[];
  customMedia?: CustomMediaAssets | null;
  weather?: WeatherForecast | null;
  calendarCount?: number;
  onClose: () => void;
  inline?: boolean;
  initialTab?: "uni" | "alerts";
  onSaved: (freshState?: BootstrapState) => void;
  onFullResetDone: () => void;
  syncContent?: React.ReactNode;
  closeRequest?: number;
}

export const SettingsModal: React.FC<Props> = ({
  profile: initialProfile,
  customParsers,
  weather,
  calendarCount = 0,
  onClose,
  inline = false,
  initialTab = "uni",
  onSaved,
  onFullResetDone,
  syncContent,
  closeRequest = 0,
}) => {
  const [tab, setTab] = useState<"uni" | "ai" | "alerts" | "theme" | "parser" | "sync" | "updates" | "about">(initialTab);
  const [profile, setProfile] = useState<UserProfile>(() => ({
    ...initialProfile,
    theme_id: normalizeThemeId(initialProfile.theme_id),
    saved_theme_presets: initialProfile.saved_theme_presets || [],
    ai_response_length: initialProfile.ai_response_length || "medium",
    ai_calendar_enabled: Boolean(initialProfile.ai_calendar_enabled),
    calendar_ics_url: initialProfile.calendar_ics_url || "",
    weather_city: initialProfile.weather_city || "",
    weather_lat: initialProfile.weather_lat ?? null,
    weather_lon: initialProfile.weather_lon ?? null,
    notify_before_start: Boolean(initialProfile.notify_before_start),
    notify_start_mins: initialProfile.notify_start_mins || 10,
    notify_before_end: Boolean(initialProfile.notify_before_end),
    notify_end_mins: initialProfile.notify_end_mins || 5,
    live_notification_enabled: Boolean(initialProfile.live_notification_enabled),
    live_alerts_island_enabled: Boolean(initialProfile.live_alerts_island_enabled),
    live_timer_mode: initialProfile.live_timer_mode || "10min",
    haptics_enabled: initialProfile.haptics_enabled !== false,
  }));

  const settingsSnapshot = React.useRef(JSON.stringify(profile));
  const [saving, setSaving] = useState(false);
  const [confirmClose, setConfirmClose] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [confirmReset, setConfirmReset] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [showPrivacy, setShowPrivacy] = useState(false);
  const [legalDocument, setLegalDocument] = useState<"inter" | "third-party" | null>(null);
  const updateResult = React.useSyncExternalStore(releaseCheck.subscribe, releaseCheck.get);
  const updateChannel = profile.app_update_preview ? "preview" : "stable";
  const universityUrl = RUSSIAN_UNIVERSITIES.find((item) =>
    item.provider === profile.uni_provider && item.name === profile.uni_name)?.defaultUrl;
  const [groups, setGroups] = useState<UniGroupItem[]>([]);

  const [testingAi, setTestingAi] = useState(false);
  const [aiTestRes, setAiTestRes] = useState<AiTestResult | null>(null);

  const isAndroidCal = hasAndroidCalendarBridge();
  const isAndroidLive = hasAndroidLiveAlertsBridge();

  const [calStatus, setCalStatus] = useState<string>(
    initialProfile.ai_calendar_enabled && calendarCount > 0
      ? `Синхронизировано событий (±1 месяц): ${calendarCount}`
      : ""
  );
  const [loadingCal, setLoadingCal] = useState(false);

  const [cityQuery, setCityQuery] = useState(initialProfile.weather_city || "");
  const [cityResults, setCityResults] = useState<CityGeoResult[]>([]);
  const [searchingCity, setSearchingCity] = useState(false);
  const [notifHint, setNotifHint] = useState("");
  const [liveHint, setLiveHint] = useState("");

  const [presetName, setPresetName] = useState("");
  const [sysThemeLabel, setSysThemeLabel] = useState(
    `${getCachedSystemTheme().source} (${getCachedSystemTheme().accent_hex})`
  );

  useEffect(() => {
    SxApi.getSystemTheme()
      .then((info) => {
        setCachedSystemTheme(info);
        setSysThemeLabel(`${info.source} (${info.accent_hex})`);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (tab === "uni") {
      SxApi.fetchUniGroups(profile.uni_provider, profile.group_name)
        .then(setGroups)
        .catch(() => setGroups([]));
    }
  }, [tab, profile.uni_provider, profile.group_name]);

  useEffect(() => {
    if (tab !== "ai") return;
    const clean = cityQuery.trim();
    if (clean.length < 2 || clean === profile.weather_city) {
      setCityResults([]);
      return;
    }
    let active = true;
    const timer = window.setTimeout(() => {
      setSearchingCity(true);
      SxApi.searchWeatherCities(clean)
        .then((res) => {
          if (active) setCityResults(res);
        })
        .catch(() => {
          if (active) setCityResults([]);
        })
        .finally(() => {
          if (active) setSearchingCity(false);
        });
    }, 320);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [tab, cityQuery, profile.weather_city]);

  const existingParser = customParsers[0] || {
    id: "custom-uni-1",
    uni_title: "Мой ВУЗ / Колледж",
    schedule_url_template: "https://rasp.tsuab.ru/groups/{group}",
    container_selector: ".lesson, tr",
    time_selector: ".time",
    subject_selector: ".subject",
    type_selector: ".type",
    teacher_selector: ".teacher",
    room_selector: ".room",
  };
  const [parserCfg, setParserCfg] = useState<CustomParserConfig>(existingParser);
  const [parserSavedMsg, setParserSavedMsg] = useState("");

  const updateField = <K extends keyof UserProfile>(
    key: K,
    val: UserProfile[K]
  ) => {
    setProfile((prev) => {
      const next = { ...prev, [key]: val };
      applyThemeVariables(next);
      return next;
    });
  };

  const handleCloseWithoutSave = () => {
    Haptics.light();
    Haptics.setEnabled(initialProfile.haptics_enabled !== false);
    applyThemeVariables(initialProfile);
    onClose();
  };

  const requestClose = () => {
    if (saving) return;
    if (JSON.stringify(profile) !== settingsSnapshot.current) setConfirmClose(true);
    else handleCloseWithoutSave();
  };
  const lastCloseRequest = React.useRef(closeRequest);
  useEffect(() => {
    if (lastCloseRequest.current === closeRequest) return;
    lastCloseRequest.current = closeRequest;
    requestClose();
  }, [closeRequest]);

  const handleToggleCalendar = async () => {
    Haptics.light();
    const nextVal = !profile.ai_calendar_enabled;
    if (!nextVal) {
      updateField("ai_calendar_enabled", false);
      setCalStatus("Доступ к календарю отключён.");
      await SxApi.syncCalendarCache([]).catch(() => {});
      return;
    }

    setLoadingCal(true);
    setCalStatus("Запрашиваем разрешение доступа к календарю...");
    try {
      const granted = await requestCalendarAccess();
      if (!granted) {
        updateField("ai_calendar_enabled", false);
        setCalStatus(
          "Нет разрешения на чтение календаря. Разреши доступ в настройках Android и попробуй снова."
        );
        return;
      }

      updateField("ai_calendar_enabled", true);
      if (isAndroidCal) {
        const events = readAndroidCalendarEvents();
        await SxApi.syncCalendarCache(events).catch(() => {});
        setCalStatus(`Подключён календарь устройства • событий за ±1 месяц: ${events.length}`);
        Haptics.success();
      } else if (profile.calendar_ics_url.trim()) {
        const events = await SxApi.fetchIcsCalendar(profile.calendar_ics_url.trim());
        setCalStatus(`Загружено по ICS-ссылке • событий за ±1 месяц: ${events.length}`);
        Haptics.success();
      } else {
        setCalStatus("Включено! Вставь секретную .ics-ссылку Google/Яндекс Календаря или загрузи файл .ics.");
      }
    } catch (err) {
      setCalStatus(`Ошибка чтения календаря: ${String(err)}`);
    } finally {
      setLoadingCal(false);
    }
  };

  const handleFetchIcsUrl = async () => {
    if (!profile.calendar_ics_url.trim()) return;
    Haptics.medium();
    setLoadingCal(true);
    setCalStatus("Загружаем события календаря (±1 месяц)...");
    try {
      const events = await SxApi.fetchIcsCalendar(profile.calendar_ics_url.trim());
      setCalStatus(`Готово! Загружено событий за ±1 месяц: ${events.length}`);
      Haptics.success();
    } catch (err) {
      setCalStatus(`Ошибка загрузки ICS: ${String(err)}`);
    } finally {
      setLoadingCal(false);
    }
  };

  const handleUploadIcsFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    Haptics.medium();
    setLoadingCal(true);
    try {
      const text = await file.text();
      const events = await SxApi.parseCalendarIcsText(text);
      setCalStatus(`Файл ${file.name} прочитан • событий за ±1 месяц: ${events.length}`);
      Haptics.success();
    } catch (err) {
      setCalStatus(`Ошибка чтения .ics: ${String(err)}`);
    } finally {
      setLoadingCal(false);
    }
  };

  const handleToggleNotification = async (
    key: "notify_before_start" | "notify_before_end",
    nextVal: boolean
  ) => {
    Haptics.light();
    updateField(key, nextVal);
    if (nextVal) {
      const granted = await requestNotificationAccess();
      setNotifHint(
        granted
          ? "Разрешение на уведомления активно — напоминания сработают вовремя."
          : "Подтверди системный запрос на уведомления, чтобы напоминания приходили вовремя."
      );
    }
  };

  const handleToggleLive = async (
    key: "live_notification_enabled" | "live_alerts_island_enabled",
    nextVal: boolean
  ) => {
    Haptics.light();
    setProfile((prev) => {
      const next = { ...prev, [key]: nextVal };
      // Если включили Динамический остров — автоматически активируем и базовое Live-уведомление
      if (key === "live_alerts_island_enabled" && nextVal) {
        next.live_notification_enabled = true;
      }
      // Если выключили базовое Live-уведомление — выключаем и остров
      if (key === "live_notification_enabled" && !nextVal) {
        next.live_alerts_island_enabled = false;
      }
      return next;
    });

    if (nextVal) {
      const granted = await requestNotificationAccess();
      setLiveHint(
        granted
          ? "Готово! Нажми «Сохранить» или «Тест острова», чтобы проверить таймер в шторке и Live Alerts."
          : "Разреши уведомления системе, чтобы Live-таймер и Динамический остров отображались."
      );
    } else if (key === "live_notification_enabled") {
      dismissLiveIslandNow();
      setLiveHint("Live-таймер отключён и убран из шторки.");
    }
  };

  const handleTestLiveIsland = async () => {
    Haptics.medium();
    const granted = await requestNotificationAccess();
    if (!granted) {
      setLiveHint("Сначала выдай разрешение на уведомления для SXUni.");
      return;
    }
    const ok = triggerTestLiveIsland();
    if (ok) {
      Haptics.success();
      setLiveHint("Тестовый остров запущен на 10 мин! Глянь шторку и капсулу Live Alerts сверху.");
    } else {
      setLiveHint("Тест Динамического острова доступен на Android-устройстве.");
    }
  };

  const handleSaveAll = async () => {
    if (saving) return;
    Haptics.medium();
    setSaving(true);
    setSaveError("");
    try {
      const groupChanged =
        profile.group_name !== initialProfile.group_name ||
        profile.uni_endpoint !== initialProfile.uni_endpoint ||
        profile.uni_provider !== initialProfile.uni_provider;

      const updatedState = await SxApi.saveProfile(
        {
          ...profile,
          theme_id: normalizeThemeId(profile.theme_id),
          updated_at: Math.floor(Date.now() / 1000),
        },
        groupChanged
      );
      Haptics.setEnabled(profile.haptics_enabled !== false);
      applyThemeVariables(updatedState.profile);
      Haptics.success();
      onSaved(updatedState);
      onClose();
    } catch (error) {
      setSaveError(String(error));
    } finally {
      setSaving(false);
    }
  };

  const handleProviderChange = (providerId: string) => {
    Haptics.light();
    const meta = AI_PROVIDERS.find((p) => p.id === providerId);
    setAiTestRes(null);
    setProfile((prev) => ({
      ...prev,
      ai_provider: providerId,
      ai_model: meta ? meta.defaultModel : prev.ai_model,
      ai_base_url: meta ? meta.baseUrl : prev.ai_base_url,
    }));
  };

  const handleTestAi = async () => {
    Haptics.medium();
    setTestingAi(true);
    setAiTestRes(null);
    try {
      const res = await SxApi.testAiConnection(profile);
      setAiTestRes(res);
      if (res.ok) Haptics.success();
    } catch (e) {
      setAiTestRes({
        ok: false,
        status_code: 0,
        latency_ms: 0,
        message: String(e),
        endpoint: profile.ai_base_url,
      });
    } finally {
      setTestingAi(false);
    }
  };

  const handleSaveThemePreset = () => {
    const cleanName = presetName.trim();
    if (!cleanName) return;
    Haptics.medium();
    const newPreset: ThemePreset = {
      id: `theme-${Date.now()}`,
      name: cleanName,
      accent: profile.custom_accent,
      bg: profile.custom_bg,
      glow_intensity: profile.glow_intensity,
      card_radius: profile.card_radius,
    };
    const nextList = [...(profile.saved_theme_presets || []), newPreset];
    updateField("saved_theme_presets", nextList);
    setPresetName("");
  };

  const handleApplyThemePreset = (preset: ThemePreset) => {
    Haptics.light();
    setProfile((prev) => {
      const next: UserProfile = {
        ...prev,
        theme_id: "custom",
        custom_accent: preset.accent,
        custom_bg: preset.bg,
        glow_intensity: preset.glow_intensity,
        card_radius: preset.card_radius,
      };
      applyThemeVariables(next);
      return next;
    });
  };

  const handleDeleteThemePreset = (id: string) => {
    Haptics.light();
    const nextList = (profile.saved_theme_presets || []).filter((p) => p.id !== id);
    updateField("saved_theme_presets", nextList);
  };

  const handleFullReset = async () => {
    Haptics.warning();
    if (!confirmReset) {
      setConfirmReset(true);
      return;
    }
    setResetting(true);
    try {
      await SxApi.fullReset();
      localStorage.removeItem("sxuni_instant_snapshot_v1");
      localStorage.removeItem("sxuni_instant_snapshot_v2");
      localStorage.removeItem("sxuni_instant_snapshot_v3");
      onFullResetDone();
      onClose();
    } finally {
      setResetting(false);
    }
  };

  const handleSaveParser = async () => {
    Haptics.medium();
    await SxApi.saveCustomParser(parserCfg);
    updateField("uni_provider", "custom_css");
    updateField("uni_name", parserCfg.uni_title);
    setParserSavedMsg("Кастомный CSS-адаптер сохранён!");
  };

  const activeAiMeta =
    AI_PROVIDERS.find((p) => p.id === profile.ai_provider) || AI_PROVIDERS[0];

  const settings = (
        <div className={inline ? "sx-settings space-y-5" : "liquid-glass rounded-card w-full p-5 sm:p-6 space-y-4 max-h-[90vh] overflow-y-auto overscroll-contain shadow-2xl"}>
          <div className="flex items-center justify-between border-b border-borderSubtle pb-3">
            <h3 className="text-sm sm:text-base font-extrabold">
              {tab === "alerts" ? "Уведомления" : "Настройки"}
            </h3>
            <button
              onClick={() => {
                requestClose();
              }}
              className="liquid-pill p-1.5 rounded-full text-textMuted hover:text-textPrimary active:scale-90 transition"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <UI.SegmentedControl label="Разделы настроек" className="sx-segments-grid" value={tab}
            options={[
              { value: "uni", label: "Вуз" }, { value: "ai", label: "Ария" },
              { value: "alerts", label: "Уведомления" }, { value: "theme", label: "Темы" },
              { value: "parser", label: "Парсер" }, ...(syncContent ? [{ value: "sync" as const, label: "Синхронизация" }] : []),
              { value: "updates", label: "Обновления" },
              { value: "about", label: "О приложении" },
            ]} onChange={(value) => { Haptics.light(); setTab(value as typeof tab); }} />
          <AnimatePresence mode="wait" initial={false}>
            <Motion.Reveal key={tab}>
              {tab === "sync" && syncContent}
              {tab === "updates" && <div className="space-y-4">
                <section className="sx-surface p-4 space-y-3">
                  <h4 className="font-semibold">Обновления приложения</h4>
                  <dl className="grid gap-2 sm:grid-cols-2 text-sm">
                    <div><dt className="text-textMuted">Версия</dt><dd>{appUpdateConfig.version}</dd></div>
                    <div><dt className="text-textMuted">Канал</dt><dd><UI.Select aria-label="Канал обновлений" value={updateChannel}
                      disabled={updateResult.checking || updateResult.downloading} onChange={(event) => {
                        const next = event.target.value === "preview";
                        updateField("app_update_preview", next);
                        void releaseCheck.run(next ? "preview" : "stable");
                      }}>
                      <option value="stable">Стабильный</option><option value="preview">Предварительный</option>
                    </UI.Select></dd></div>
                    <div><dt className="text-textMuted">Статус</dt><dd role="status">{updateResult.message}</dd></div>
                    <div><dt className="text-textMuted">Последняя успешная проверка</dt><dd>{updateResult.checkedAt ? new Date(updateResult.checkedAt).toLocaleString("ru") : "Проверок пока не было"}</dd></div>
                  </dl>
                  <label className="flex items-center gap-2"><UI.Switch checked={Boolean(profile.app_update_auto_check)}
                    onChange={(event) => updateField("app_update_auto_check", event.target.checked)} /> Автоматическая проверка</label>
                  <UI.Button disabled={updateResult.checking || updateResult.downloading} onClick={() => void releaseCheck.run(updateChannel)}>Проверить обновления</UI.Button>
                  {updateResult.release && !updateResult.downloading && !updateResult.ready &&
                    <UI.Button onClick={() => void releaseCheck.download(updateChannel)}>Загрузить обновление</UI.Button>}
                  {updateResult.downloading && <>
                    <progress aria-label="Загрузка обновления" value={updateResult.progress?.[1] ? updateResult.progress[0] : undefined}
                      max={updateResult.progress?.[1] ?? undefined} />
                    <UI.Button onClick={() => void releaseCheck.cancel()}>Отменить загрузку</UI.Button>
                  </>}
                  {updateResult.ready && <UI.Button onClick={() => void releaseCheck.install()}>Подтвердить установку</UI.Button>}
                </section>
                <section className="sx-surface p-4 space-y-2">
                  <h4 className="font-semibold">Источник и история изменений</h4>
                  {appUpdateConfig.repository_published ? <BrowserLink url={appUpdateConfig.releasesUrl}>GitHub Releases</BrowserLink> : <UI.Button disabled>GitHub Releases</UI.Button>}
                  {updateResult.release && <>
                    <p className="whitespace-pre-wrap break-words">{updateResult.release.notes}</p>
                    {updateResult.release.assets.filter(asset => typeof asset.name === "string" && Number.isFinite(asset.size)).map(asset =>
                      <p key={asset.name}>{asset.name} · {(asset.size / 1048576).toFixed(1)} МиБ</p>)}
                  </>}
                </section>
              </div>}
              {tab === "about" && <div className="space-y-4">
                <UI.SettingsCard title={`SXUni ${appUpdateConfig.version}`} className="sx-surface">
                  <p>SX Group</p>
                  <p className="text-sm text-textMuted">Расписание занятий, заметки и учебный ассистент для Windows и Android.</p>
                </UI.SettingsCard>
                <UI.SettingsCard title="Полезные ссылки" className="sx-surface">
                  <div className="flex flex-wrap gap-2">
                    <UI.Button onClick={() => setShowPrivacy(true)}>Политика конфиденциальности</UI.Button>
                    <UI.Button disabled>Репозиторий GitHub</UI.Button>
                    <UI.Button disabled>GitHub Releases</UI.Button>
                    <UI.Button disabled>Сообщить об ошибке</UI.Button>
                    <UI.Button disabled>Предложить улучшение</UI.Button>
                  </div>
                  <p className="mt-2 text-sm text-textMuted">Разделы GitHub будут доступны после публикации.</p>
                </UI.SettingsCard>
                <UI.SettingsCard title="Лицензии и авторские права" className="sx-surface">
                  <p className="mb-2 text-sm">© SX Group. Лицензия SXUni находится на согласовании.</p>
                  <UI.Button onClick={() => setLegalDocument("inter")}>Лицензия шрифта Inter</UI.Button>
                  <UI.Button onClick={() => setLegalDocument("third-party")}>Сторонние компоненты</UI.Button>
                </UI.SettingsCard>
              </div>}
              {tab === "uni" && <UI.SettingsCard title="Обновление расписания" className="sx-surface mb-3 space-y-3">
                {universityUrl?.startsWith("https://") && <BrowserLink url={universityUrl}>Сайт расписания</BrowserLink>}
                <label className="flex items-center justify-between gap-2">Интервал
                  <UI.Select value={profile.schedule_refresh_minutes ?? 60} onChange={(event) =>
                    updateField("schedule_refresh_minutes", Number(event.target.value))}>
                    {[[15, "15 минут"], [30, "30 минут"], [60, "Каждый час"], [180, "3 часа"],
                      [360, "6 часов"], [720, "12 часов"], [1440, "Раз в сутки"], [0, "Только вручную"]].map(([value, name]) =>
                      <option key={value} value={value}>{name}</option>)}
                  </UI.Select>
                </label>
                <label className="flex items-center gap-2"><UI.Switch checked={Boolean(profile.schedule_refresh_focus)}
                  disabled={profile.schedule_refresh_minutes === 0} onChange={(event) =>
                    updateField("schedule_refresh_focus", event.target.checked)} /> Обновлять при возвращении в приложение</label>
              </UI.SettingsCard>}
              {tab === "uni" && (
                <div className="space-y-3.5 text-xs">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="text-textMuted block mb-1">Имя профиля</label>
                      <input
                        value={profile.user_name}
                        onChange={(e) => updateField("user_name", e.target.value)}
                        className="w-full bg-bgSecondary border border-borderSubtle rounded-2xl p-2.5"
                      />
                    </div>
                    <div>
                      <label className="text-textMuted block mb-1">Учебное заведение</label>
                      <UI.Select
                        value={
                          RUSSIAN_UNIVERSITIES.find((u) =>
                            u.name.startsWith(profile.uni_name)
                          )?.name || RUSSIAN_UNIVERSITIES[0].name
                        }
                        onChange={(e) => {
                          const found = RUSSIAN_UNIVERSITIES.find(
                            (u) => u.name === e.target.value
                          );
                          if (found) {
                            setProfile((prev) => ({
                              ...prev,
                              uni_name: found.name.split(" (")[0],
                              uni_provider: found.provider,
                              uni_endpoint: found.defaultUrl || prev.uni_endpoint,
                            }));
                          }
                        }}
                        className="w-full bg-bgSecondary border border-borderSubtle rounded-2xl p-2.5"
                      >
                        {RUSSIAN_UNIVERSITIES.map((u) => (
                          <option key={u.name} value={u.name}>
                            {u.name} · {["tsuab", "kuzstu"].includes(u.provider) ? "автоматически" : u.provider === "spbstu" ? "экспериментально" : "ручная настройка"}
                          </option>
                        ))}
                      </UI.Select>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div>
                      <label className="text-textMuted block mb-1">
                        Номер твоей группы (например: 101/1)
                      </label>
                      <input
                        value={profile.group_name}
                        onChange={(e) => setProfile((previous) => ({
                          ...previous,
                          group_name: e.target.value,
                          uni_endpoint: ["tsuab", "spbstu", "kuzstu"].includes(previous.uni_provider) ? "" : previous.uni_endpoint,
                        }))}
                        placeholder="Например: 101/1"
                        className="w-full bg-bgSecondary border border-borderSubtle rounded-2xl p-2.5 font-bold"
                      />
                    </div>
                    <div>
                      <label className="text-textMuted block mb-1">
                        Прямая ссылка на группу (UUID)
                      </label>
                      <input
                        value={profile.uni_endpoint}
                        onChange={(e) => updateField("uni_endpoint", e.target.value)}
                        placeholder="https://rasp.tsuab.ru/groups/..."
                        className="w-full bg-bgSecondary border border-borderSubtle rounded-2xl p-2.5 font-mono"
                      />
                    </div>
                  </div>

                  {groups.length > 0 && (
                    <div>
                      <div className="text-textMuted mb-1.5">Группы (кликни для выбора):</div>
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-36 overflow-y-auto pr-1">
                        {groups.slice(0, 18).map((g) => (
                          <button
                            key={`${g.id}-${g.name}`}
                            type="button"
                            onClick={() => {
                              Haptics.light();
                              setProfile((prev) => ({
                                ...prev,
                                group_name: g.name,
                                uni_endpoint: g.url,
                              }));
                            }}
                            className={`p-2 rounded-xl border text-left transition active:scale-95 ${
                              profile.group_name === g.name && profile.uni_endpoint === g.url
                                ? "border-accent bg-accent/20"
                                : "border-borderSubtle bg-bgSecondary"
                            }`}
                          >
                            <div className="font-extrabold text-textPrimary">{g.name}</div>
                            <div className="text-[10px] text-textMuted truncate">
                              {g.url.replace("https://rasp.tsuab.ru/groups/", "")}
                            </div>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Вкладка 2: ИИ, Длина ответов, Календарь и Погода */}
              {tab === "ai" && (
                <div className="space-y-4 text-xs">
                  <div className="liquid-pill p-3.5 rounded-2xl space-y-2">
                    <div className="font-extrabold text-textPrimary">
                      Объём ответов Арии
                    </div>
                    <UI.SegmentedControl<AiResponseLength> label="Объём ответов Арии" value={profile.ai_response_length === "short" || profile.ai_response_length === "detailed" ? profile.ai_response_length : "medium"}
                      options={[{ value: "short", label: "Кратко" }, { value: "medium", label: "Средне" },
                        { value: "detailed", label: "Подробно" }]}
                      onChange={(value) => { Haptics.light(); updateField("ai_response_length", value); }} />
                    <p className="text-[11px] text-textMuted">
                      {profile.ai_response_length === "short"
                        ? "Только суть, цифры, время и аудитории без лишних вступлений."
                        : profile.ai_response_length === "detailed"
                        ? "Развёрнутый разбор, детализация по дням/темам, логистика и советы."
                        : "Сбалансированный живой ответ (по умолчанию)."}
                    </p>
                  </div>

                  {/* Доступ ИИ к календарю */}
                  <div className="liquid-pill p-3.5 rounded-2xl space-y-2.5">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <div className="font-extrabold text-textPrimary flex items-center gap-1.5">
                          <Calendar className="w-4 h-4 text-emerald-400" />
                          Доступ ИИ к календарю (±1 месяц)
                        </div>
                        <div className="text-[11px] text-textMuted mt-0.5">
                          Ария читает встречи и события за месяц назад и вперёд
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={loadingCal}
                        onClick={handleToggleCalendar}
                        className={`w-12 h-6 rounded-full p-0.5 transition-colors shrink-0 ${
                          profile.ai_calendar_enabled ? "bg-accent" : "bg-white/15"
                        }`}
                      >
                        <div
                          className={`w-5 h-5 rounded-full bg-black transition-transform ${
                            profile.ai_calendar_enabled ? "translate-x-6" : "translate-x-0"
                          }`}
                        />
                      </button>
                    </div>

                    {profile.ai_calendar_enabled && !isAndroidCal && (
                      <div className="space-y-2 pt-1">
                        <div className="flex items-center gap-2">
                          <input
                            value={profile.calendar_ics_url}
                            onChange={(e) => updateField("calendar_ics_url", e.target.value)}
                            placeholder="Секретная .ics-ссылка (Google / Яндекс Календарь)"
                            className="flex-1 bg-bgCard border border-borderSubtle rounded-xl px-3 py-2 text-xs font-mono"
                          />
                          <button
                            type="button"
                            disabled={loadingCal || !profile.calendar_ics_url.trim()}
                            onClick={handleFetchIcsUrl}
                            className="px-3 py-2 rounded-xl bg-accent/20 border border-accent text-accent font-bold shrink-0 disabled:opacity-40 active:scale-95 transition"
                          >
                            Загрузить
                          </button>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[10px] text-textMuted">
                            Или загрузи локальный файл:
                          </span>
                          <label className="cursor-pointer liquid-pill px-2.5 py-1 rounded-full text-[11px] font-bold flex items-center gap-1 hover:border-accent">
                            <Upload className="w-3 h-3 text-accent" />
                            Файл .ics
                            <UI.FilePicker
                              accept=".ics"
                              onChange={handleUploadIcsFile}
                              className="hidden"
                            />
                          </label>
                        </div>
                      </div>
                    )}

                    {calStatus && (
                      <div className="text-[11px] text-emerald-300 font-semibold">
                        {calStatus}
                      </div>
                    )}
                  </div>

                  {/* Город для погоды */}
                  <div className="liquid-pill p-3.5 rounded-2xl space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="font-extrabold text-textPrimary flex items-center gap-1.5">
                        <CloudSun className="w-4 h-4 text-sky-400" />
                        Город для прогноза погоды (Open-Meteo)
                      </div>
                      {weather && profile.weather_city && (
                        <span className="text-[11px] font-bold text-sky-300">
                          {weather.current_temp > 0 ? `+${weather.current_temp}` : weather.current_temp}°C •{" "}
                          {weather.condition_text}
                        </span>
                      )}
                    </div>

                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-textMuted absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        value={cityQuery}
                        onChange={(e) => {
                          setCityQuery(e.target.value);
                          if (!e.target.value.trim()) {
                            setProfile((prev) => ({
                              ...prev,
                              weather_city: "",
                              weather_lat: null,
                              weather_lon: null,
                            }));
                          }
                        }}
                        placeholder="Начни вводить город (например: Томск, Москва)..."
                        className="w-full bg-bgCard border border-borderSubtle rounded-xl pl-8 pr-3 py-2 text-xs focus:outline-none focus:border-accent"
                      />
                    </div>

                    {searchingCity && (
                      <div className="text-[11px] text-textMuted">Поиск города в Open-Meteo...</div>
                    )}

                    {cityResults.length > 0 && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-32 overflow-y-auto">
                        {cityResults.map((c, idx) => (
                          <button
                            key={`${c.name}-${idx}`}
                            type="button"
                            onClick={() => {
                              Haptics.light();
                              setCityQuery(c.name);
                              setCityResults([]);
                              setProfile((prev) => ({
                                ...prev,
                                weather_city: c.name,
                                weather_lat: c.latitude,
                                weather_lon: c.longitude,
                              }));
                            }}
                            className="p-2 rounded-xl bg-bgCard border border-borderSubtle hover:border-accent text-left transition active:scale-95"
                          >
                            <div className="font-bold text-textPrimary">{c.name}</div>
                            <div className="text-[10px] text-textMuted truncate">
                              {[c.region, c.country].filter(Boolean).join(", ")}
                            </div>
                          </button>
                        ))}
                      </div>
                    )}

                    {profile.weather_city && profile.weather_lat !== null && (
                      <div className="text-[11px] text-emerald-300 font-semibold">
                        Выбран: {profile.weather_city} ({profile.weather_lat.toFixed(2)},{" "}
                        {profile.weather_lon?.toFixed(2)})
                      </div>
                    )}
                  </div>

                  {/* Провайдер ИИ */}
                  <div className="space-y-3">
                    <div>
                      <label className="text-textMuted block mb-1">
                        Провайдер ИИ (15 вариантов)
                      </label>
                      <UI.Select
                        value={profile.ai_provider}
                        onChange={(e) => handleProviderChange(e.target.value)}
                        className="w-full bg-bgSecondary border border-borderSubtle rounded-2xl p-2.5 font-semibold"
                      >
                        {AI_PROVIDERS.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name}
                          </option>
                        ))}
                      </UI.Select>
                      <p className="text-[11px] text-textMuted mt-1">{activeAiMeta.hint}</p>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="text-textMuted block mb-1">Модель</label>
                        <input
                          value={profile.ai_model}
                          onChange={(e) => updateField("ai_model", e.target.value)}
                          placeholder={activeAiMeta.defaultModel}
                          className="w-full bg-bgSecondary border border-borderSubtle rounded-2xl p-2.5 font-mono"
                        />
                      </div>
                      <div>
                        <label className="text-textMuted block mb-1">
                          API-ключ {!activeAiMeta.needsKey && "(не обязателен)"}
                        </label>
                        <input
                          type="password"
                          value={profile.ai_api_key}
                          onChange={(e) => updateField("ai_api_key", e.target.value)}
                          placeholder="sk-..."
                          className="w-full bg-bgSecondary border border-borderSubtle rounded-2xl p-2.5"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="text-textMuted block mb-1">Base URL</label>
                      <input
                        value={profile.ai_base_url}
                        onChange={(e) => updateField("ai_base_url", e.target.value)}
                        placeholder={activeAiMeta.baseUrl}
                        className="w-full bg-bgSecondary border border-borderSubtle rounded-2xl p-2.5 font-mono"
                      />
                    </div>

                    <button
                      type="button"
                      disabled={testingAi}
                      onClick={handleTestAi}
                      className="px-4 py-2 rounded-full bg-accent/20 border border-accent text-accent font-extrabold flex items-center gap-1.5 hover:bg-accent/30 transition active:scale-95"
                    >
                      <Activity className={`w-4 h-4 ${testingAi ? "animate-spin" : ""}`} />
                      {testingAi ? "Проверяем сервер..." : "Проверить соединение (Тест API)"}
                    </button>

                    {aiTestRes && (
                      <div
                        className={`p-3 rounded-2xl border text-xs leading-relaxed ${
                          aiTestRes.ok
                            ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-200"
                            : "bg-rose-500/15 border-rose-500/40 text-rose-200"
                        }`}
                      >
                        <div className="font-bold">{aiTestRes.message}</div>
                        <div className="text-[10px] font-mono opacity-75 mt-1 break-all">
                          Endpoint: {aiTestRes.endpoint}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Вкладка 3: Уведомления, Динамический остров (Live Alerts) и Виброотклик */}
              {tab === "alerts" && (
                <div className="space-y-3.5 text-xs">
                  <UI.SettingsCard title="Тихие часы для напоминаний" className="sx-surface">
                    <div className="flex flex-wrap gap-3">
                      <label>С <UI.TimePicker className="sx-field" value={profile.quiet_hours_start || ""}
                        onChange={(event) => updateField("quiet_hours_start", event.target.value || null)} /></label>
                      <label>До <UI.TimePicker className="sx-field" value={profile.quiet_hours_end || ""}
                        onChange={(event) => updateField("quiet_hours_end", event.target.value || null)} /></label>
                    </div>
                    <p className="mt-2 text-textMuted">Укажи оба времени. Одинаковое время отключает тихие часы.</p>
                  </UI.SettingsCard>
                  <label className="sx-surface flex items-center gap-2 p-4">
                    <UI.Checkbox checked={Boolean(profile.notify_windows)}
                      onChange={(event) => updateField("notify_windows", event.target.checked)} />
                    Системные уведомления об окнах от 45 минут
                  </label>
                  {/* Блок Динамического острова / Live Alerts */}
                  <div className="liquid-pill p-4 rounded-2xl border border-accent/30 space-y-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="font-extrabold text-accent flex items-center gap-1.5">
                        <Sparkles className="w-4 h-4" />
                        Динамический остров & Live-таймер (Android)
                      </div>
                      <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-accent/20 text-accent font-bold">
                        Live Alerts
                      </span>
                    </div>

                    {/* Тумблер 1: Live-уведомление в шторке */}
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <div className="font-bold text-textPrimary">
                          Live-уведомление с таймером в шторке
                        </div>
                        <div className="text-[11px] text-textMuted">
                          Постоянный обратный отсчёт до начала/конца пары + предмет и аудитория
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          handleToggleLive(
                            "live_notification_enabled",
                            !profile.live_notification_enabled
                          )
                        }
                        className={`w-12 h-6 rounded-full p-0.5 transition-colors shrink-0 ${
                          profile.live_notification_enabled ? "bg-accent" : "bg-white/15"
                        }`}
                      >
                        <div
                          className={`w-5 h-5 rounded-full bg-black transition-transform ${
                            profile.live_notification_enabled ? "translate-x-6" : "translate-x-0"
                          }`}
                        />
                      </button>
                    </div>

                    {/* Тумблер 2: Интеграция с Live Alerts (остров OnePlus / Android 16) */}
                    <div className="flex items-center justify-between gap-3 pt-2 border-t border-borderSubtle">
                      <div>
                        <div className="font-bold text-textPrimary">
                          Капсула Live Alerts (Динамический остров)
                        </div>
                        <div className="text-[11px] text-textMuted">
                          Свёрнуто: живой таймер в острове • Раскрыто: пара, время и корпус
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          handleToggleLive(
                            "live_alerts_island_enabled",
                            !profile.live_alerts_island_enabled
                          )
                        }
                        className={`w-12 h-6 rounded-full p-0.5 transition-colors shrink-0 ${
                          profile.live_alerts_island_enabled ? "bg-accent" : "bg-white/15"
                        }`}
                      >
                        <div
                          className={`w-5 h-5 rounded-full bg-black transition-transform ${
                            profile.live_alerts_island_enabled ? "translate-x-6" : "translate-x-0"
                          }`}
                        />
                      </button>
                    </div>

                    {/* Режим появления таймера */}
                    {(profile.live_notification_enabled || profile.live_alerts_island_enabled) && (
                      <div className="space-y-2 pt-2 border-t border-borderSubtle">
                        <div className="text-[11px] font-bold text-textMuted">
                          Режим появления таймера:
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {(
                            [
                              {
                                id: "10min",
                                title: "За 10 мин до начала / конца",
                                desc: "Выплывает за 10 мин до звонка и сам прячется",
                              },
                              {
                                id: "all_day",
                                title: "Весь учебный день",
                                desc: "Активен с утра (за 30 мин до 1-й пары) и до конца дня",
                              },
                            ] as { id: LiveTimerMode; title: string; desc: string }[]
                          ).map((mode) => {
                            const active = (profile.live_timer_mode || "10min") === mode.id;
                            return (
                              <button
                                key={mode.id}
                                type="button"
                                onClick={() => {
                                  Haptics.light();
                                  updateField("live_timer_mode", mode.id);
                                }}
                                className={`p-2.5 rounded-xl border text-left transition active:scale-[0.98] ${
                                  active
                                    ? "bg-accent/20 border-accent text-textPrimary"
                                    : "bg-bgCard border-borderSubtle text-textMuted"
                                }`}
                              >
                                <div className="font-extrabold text-textPrimary flex items-center justify-between gap-1">
                                  <span>{mode.title}</span>
                                  {active && <Check className="w-3.5 h-3.5 text-accent shrink-0" />}
                                </div>
                                <div className="text-[10px] opacity-80 mt-0.5">{mode.desc}</div>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* Кнопки проверки и системных настроек Live Alerts на Android */}
                    {isAndroidLive && (
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={handleTestLiveIsland}
                          className="px-3 py-1.5 rounded-full bg-accent text-black font-extrabold text-[11px] flex items-center gap-1 active:scale-95 transition"
                        >
                          <Play className="w-3 h-3" />
                          Тест острова
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            Haptics.light();
                            dismissLiveIslandNow();
                            setLiveHint("Тестовый остров скрыт.");
                          }}
                          className="px-3 py-1.5 rounded-full bg-bgCard border border-borderSubtle text-textMuted hover:text-textPrimary font-bold text-[11px] flex items-center gap-1 active:scale-95 transition"
                        >
                          <EyeOff className="w-3 h-3" />
                          Скрыть
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            Haptics.light();
                            openLiveAlertsSystemSettings();
                          }}
                          className="px-3 py-1.5 rounded-full bg-accent/15 border border-accent/40 text-accent font-bold text-[11px] flex items-center gap-1 active:scale-95 transition"
                        >
                          <ExternalLink className="w-3 h-3" />
                          Разрешения Live Alerts
                        </button>
                      </div>
                    )}

                    {liveHint && (
                      <div className="text-[11px] text-accent font-semibold">{liveHint}</div>
                    )}
                  </div>

                  {/* Обычное напоминание до начала пары */}
                  <div className="liquid-pill p-4 rounded-2xl space-y-3">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <div className="font-extrabold text-textPrimary flex items-center gap-1.5">
                          <Bell className="w-4 h-4 text-accent" />
                          Напоминать до начала пары
                        </div>
                        <div className="text-[11px] text-textMuted mt-0.5">
                          Работает локально даже при закрытом приложении на Android
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          handleToggleNotification(
                            "notify_before_start",
                            !profile.notify_before_start
                          )
                        }
                        className={`w-12 h-6 rounded-full p-0.5 transition-colors shrink-0 ${
                          profile.notify_before_start ? "bg-accent" : "bg-white/15"
                        }`}
                      >
                        <div
                          className={`w-5 h-5 rounded-full bg-black transition-transform ${
                            profile.notify_before_start ? "translate-x-6" : "translate-x-0"
                          }`}
                        />
                      </button>
                    </div>

                    {profile.notify_before_start && (
                      <div className="grid grid-cols-4 gap-1.5 pt-1">
                        {[5, 10, 15, 30].map((m) => (
                          <button
                            key={m}
                            type="button"
                            onClick={() => {
                              Haptics.light();
                              updateField("notify_start_mins", m);
                            }}
                            className={`py-1.5 rounded-xl font-bold border transition active:scale-95 ${
                              profile.notify_start_mins === m
                                ? "bg-accent text-black border-accent"
                                : "bg-bgCard border-borderSubtle text-textMuted"
                            }`}
                          >
                            За {m} мин
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Обычное напоминание до конца пары */}
                  <div className="liquid-pill p-4 rounded-2xl space-y-3">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <div className="font-extrabold text-textPrimary flex items-center gap-1.5">
                          <Bell className="w-4 h-4 text-amber-400" />
                          Напоминать до конца пары
                        </div>
                        <div className="text-[11px] text-textMuted mt-0.5">
                          Тихий сигнал перед звонком на перерыв
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          handleToggleNotification(
                            "notify_before_end",
                            !profile.notify_before_end
                          )
                        }
                        className={`w-12 h-6 rounded-full p-0.5 transition-colors shrink-0 ${
                          profile.notify_before_end ? "bg-accent" : "bg-white/15"
                        }`}
                      >
                        <div
                          className={`w-5 h-5 rounded-full bg-black transition-transform ${
                            profile.notify_before_end ? "translate-x-6" : "translate-x-0"
                          }`}
                        />
                      </button>
                    </div>

                    {profile.notify_before_end && (
                      <div className="grid grid-cols-2 gap-2 pt-1">
                        {[5, 10].map((m) => (
                          <button
                            key={m}
                            type="button"
                            onClick={() => {
                              Haptics.light();
                              updateField("notify_end_mins", m);
                            }}
                            className={`py-1.5 rounded-xl font-bold border transition active:scale-95 ${
                              profile.notify_end_mins === m
                                ? "bg-accent text-black border-accent"
                                : "bg-bgCard border-borderSubtle text-textMuted"
                            }`}
                          >
                            За {m} минут до конца
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  {notifHint && (
                    <div className="p-2.5 rounded-xl bg-accent/15 border border-accent/30 text-accent text-[11px] font-semibold">
                      {notifHint}
                    </div>
                  )}

                  {/* Виброотклик */}
                  <div className="liquid-pill p-4 rounded-2xl flex items-center justify-between gap-3">
                    <div>
                      <div className="font-extrabold text-textPrimary flex items-center gap-1.5">
                        <Vibrate className="w-4 h-4 text-accent" />
                        Виброотклик (Haptics на Android)
                      </div>
                      <div className="text-[11px] text-textMuted mt-0.5">
                        Лёгкие щелчки при свайпах/вкладках и средний импульс при действиях
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const next = !profile.haptics_enabled;
                        Haptics.setEnabled(next);
                        if (next) Haptics.medium();
                        updateField("haptics_enabled", next);
                      }}
                      className={`w-12 h-6 rounded-full p-0.5 transition-colors shrink-0 ${
                        profile.haptics_enabled ? "bg-accent" : "bg-white/15"
                      }`}
                    >
                      <div
                        className={`w-5 h-5 rounded-full bg-black transition-transform ${
                          profile.haptics_enabled ? "translate-x-6" : "translate-x-0"
                        }`}
                      />
                    </button>
                  </div>
                </div>
              )}

              {/* Вкладка 4: Темы, Material You и Пресеты */}
              {tab === "theme" && (
                <div className="space-y-4 text-xs">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {[
                      {
                        id: "lavender_glass",
                        title: "SX Lavender Glass",
                        desc: "Фирменное лавандовое жидкое стекло",
                      },
                      {
                        id: "material_you",
                        title: "Material You · системный режим",
                        desc: `Динамика: ${sysThemeLabel}`,
                        isDynamic: true,
                      },
                      {
                        id: "material_you_light",
                        title: "Material You · светлая",
                        desc: "Светлая палитра с системным акцентом",
                      },
                      {
                        id: "material_you_dark",
                        title: "Material You · тёмная",
                        desc: "Тёмная палитра с системным акцентом",
                      },
                      {
                        id: "amoled",
                        title: "AMOLED Deep Purple",
                        desc: "Абсолютно чёрный фон + фиолетовый",
                      },
                      {
                        id: "cyber_mint",
                        title: "Cyber Mint Glass",
                        desc: "Изумрудно-нефритовое стекло",
                      },
                      {
                        id: "custom",
                        title: "Свой HEX-цвет (Конструктор)",
                        desc: "Выбирай цвета и сохраняй в пресеты ниже",
                      },
                    ].map((t) => {
                      const selected = normalizeThemeId(profile.theme_id) === t.id;
                      return (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => {
                            Haptics.light();
                            updateField("theme_id", t.id);
                          }}
                          className={`p-3 rounded-2xl border text-left transition active:scale-[0.98] ${
                            selected
                              ? "border-accent bg-accent/20"
                              : "border-borderSubtle bg-bgSecondary hover:border-accent/40"
                          }`}
                        >
                          <div className="font-extrabold text-textPrimary flex items-center justify-between gap-1">
                            <span className="flex items-center gap-1.5">
                              {t.isDynamic && <Smartphone className="w-3.5 h-3.5 text-accent" />}
                              {t.title}
                            </span>
                            {selected && <Check className="w-4 h-4 text-accent shrink-0" />}
                          </div>
                          <div className="text-[11px] text-textMuted mt-0.5 truncate">
                            {t.desc}
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  <div className="grid grid-cols-2 gap-4 liquid-pill p-3.5 rounded-2xl">
                    <div>
                      <label className="text-textMuted block mb-1">
                        Свечение таймера: {Math.round(profile.glow_intensity * 100)}%
                      </label>
                      <UI.Slider
                        min="0"
                        max="1"
                        step="0.05"
                        value={profile.glow_intensity}
                        onChange={(e) =>
                          updateField("glow_intensity", parseFloat(e.target.value))
                        }
                        className="w-full accent-accent"
                      />
                    </div>
                    <div>
                      <label className="text-textMuted block mb-1">
                        Скругление карточек: {profile.card_radius}px
                      </label>
                      <UI.Slider
                        min="8"
                        max="28"
                        step="2"
                        value={profile.card_radius}
                        onChange={(e) =>
                          updateField("card_radius", parseInt(e.target.value, 10))
                        }
                        className="w-full accent-accent"
                      />
                    </div>
                  </div>

                  {normalizeThemeId(profile.theme_id) === "custom" && (
                    <div className="liquid-pill p-3.5 rounded-2xl space-y-3">
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="text-textMuted block mb-1">HEX акцента</label>
                          <input
                            type="color"
                            value={profile.custom_accent}
                            onChange={(e) => updateField("custom_accent", e.target.value)}
                            className="w-full h-9 rounded-xl cursor-pointer bg-bgCard"
                          />
                        </div>
                        <div>
                          <label className="text-textMuted block mb-1">HEX фона</label>
                          <input
                            type="color"
                            value={profile.custom_bg}
                            onChange={(e) => updateField("custom_bg", e.target.value)}
                            className="w-full h-9 rounded-xl cursor-pointer bg-bgCard"
                          />
                        </div>
                      </div>

                      <div className="flex items-center gap-2 pt-1">
                        <input
                          value={presetName}
                          onChange={(e) => setPresetName(e.target.value)}
                          placeholder="Название пресета (например: Ночной неон)"
                          className="flex-1 bg-bgCard border border-borderSubtle rounded-xl px-3 py-2 text-xs"
                        />
                        <button
                          type="button"
                          onClick={handleSaveThemePreset}
                          className="px-3.5 py-2 rounded-xl bg-accent text-black font-extrabold flex items-center gap-1 shrink-0 active:scale-95 transition"
                        >
                          <BookmarkPlus className="w-3.5 h-3.5" />
                          Сохранить
                        </button>
                      </div>
                    </div>
                  )}

                  {(profile.saved_theme_presets || []).length > 0 && (
                    <div className="space-y-2">
                      <div className="text-textMuted font-bold uppercase text-[11px]">
                        Сохранённые пресеты тем
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {(profile.saved_theme_presets || []).map((preset) => (
                          <div
                            key={preset.id}
                            className="liquid-pill pl-2.5 pr-1.5 py-1.5 rounded-full flex items-center gap-2 border border-borderSubtle"
                          >
                            <button
                              type="button"
                              onClick={() => handleApplyThemePreset(preset)}
                              className="flex items-center gap-2 text-xs font-bold text-textPrimary hover:text-accent"
                            >
                              <span
                                className="w-3.5 h-3.5 rounded-full border border-white/30 shrink-0"
                                style={{
                                  background: `linear-gradient(135deg, ${preset.accent}, ${preset.bg})`,
                                }}
                              />
                              {preset.name}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteThemePreset(preset.id)}
                              className="p-1 text-textMuted hover:text-rose-400"
                              title="Удалить пресет"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Вкладка 5: Парсеры */}
              {tab === "parser" && (
                <div className="space-y-3 text-xs">
                  <div className="grid grid-cols-2 gap-2.5">
                    <input
                      value={parserCfg.uni_title}
                      onChange={(e) =>
                        setParserCfg({ ...parserCfg, uni_title: e.target.value })
                      }
                      placeholder="Название вуза"
                      className="bg-bgSecondary border border-borderSubtle rounded-2xl p-2.5"
                    />
                    <input
                      value={parserCfg.schedule_url_template}
                      onChange={(e) =>
                        setParserCfg({
                          ...parserCfg,
                          schedule_url_template: e.target.value,
                        })
                      }
                      placeholder="URL шаблон"
                      className="bg-bgSecondary border border-borderSubtle rounded-2xl p-2.5 font-mono"
                    />
                  </div>
                  <button
                    onClick={handleSaveParser}
                    className="px-4 py-2 rounded-full bg-accent/20 border border-accent text-accent font-bold flex items-center gap-1.5 active:scale-95 transition"
                  >
                    <Check className="w-4 h-4" />
                    Сохранить кастомный парсер
                  </button>
                  {parserSavedMsg && (
                    <div className="text-emerald-400 font-semibold">{parserSavedMsg}</div>
                  )}
                </div>
              )}
            </Motion.Reveal>
          </AnimatePresence>

          {/* Политика конфиденциальности */}
          <div className="flex items-center justify-between pt-2 border-t border-borderSubtle">
            <button
              type="button"
              onClick={() => {
                Haptics.light();
                setShowPrivacy(true);
              }}
              className="text-xs text-textMuted hover:text-accent flex items-center gap-1.5 font-semibold transition"
            >
              <ShieldCheck className="w-4 h-4 text-accent" />
              Политика конфиденциальности SX-Group
            </button>
            <span className="text-[11px] text-textMuted font-mono">SXUni v4.0</span>
          </div>

          {/* Нижняя панель кнопок */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <button
              type="button"
              disabled={resetting}
              onClick={handleFullReset}
              className={`px-3.5 py-2 rounded-full text-xs font-extrabold flex items-center gap-1.5 border transition active:scale-95 ${
                confirmReset
                  ? "bg-rose-600 text-white border-rose-400 animate-pulse"
                  : "bg-rose-500/15 text-rose-300 border-rose-500/40 hover:bg-rose-500/25"
              }`}
            >
              <RotateCcw className="w-3.5 h-3.5" />
              {resetting
                ? "Сброс..."
                : confirmReset
                ? "Подтвердить сброс"
                : "Полный сброс"}
            </button>

            <div className="flex items-center gap-2">
              <button
                onClick={requestClose}
                className="liquid-pill px-4 py-2 rounded-full text-xs font-semibold active:scale-95 transition"
              >
                Отмена
              </button>
              <button
                onClick={handleSaveAll}
                disabled={saving}
                className="px-5 py-2 rounded-full bg-accent text-black text-xs font-extrabold flex items-center gap-1.5 shadow-md active:scale-95 transition"
              >
                <Save className="w-4 h-4" />
                {saving ? "Сохранение..." : "Сохранить"}
              </button>
            </div>
          </div>
        </div>
  );

  return (
    <>
      {inline ? settings : <SpringModal origin="top-right" maxWidthClass="max-w-2xl" onClose={requestClose}>
        {settings}
      </SpringModal>}
      {saveError && !confirmClose && <p role="alert">{saveError}</p>}
      {legalDocument && <UI.Dialog label={legalDocument === "inter" ? "Лицензия шрифта Inter" : "Сторонние компоненты"} onClose={() => setLegalDocument(null)}>
        <Motion.Reveal className="sx-surface space-y-3 p-4">
          <h2 className="font-semibold">{legalDocument === "inter" ? "Лицензия шрифта Inter" : "Сторонние компоненты"}</h2>
          <pre tabIndex={0} className="sx-legal-text">{legalDocument === "inter" ? interLicense : thirdPartyNotices}</pre>
          <UI.Button onClick={() => setLegalDocument(null)}>Закрыть</UI.Button>
        </Motion.Reveal>
      </UI.Dialog>}
      {confirmClose && <UI.ConfirmDialog title="Сохранить изменения?" onClose={() => { if (!saving) setConfirmClose(false); }}
        actions={[
          { label: "Продолжить редактирование", run: () => setConfirmClose(false), disabled: saving },
          { label: "Не сохранять", run: handleCloseWithoutSave, disabled: saving },
          { label: "Сохранить", run: handleSaveAll, disabled: saving },
        ]}>
        {saveError && <p role="alert">{saveError}</p>}
      </UI.ConfirmDialog>}
      <AnimatePresence>
        {showPrivacy && (
          <PrivacyPolicyModal
            key="privacy-modal"
            onClose={() => setShowPrivacy(false)}
          />
        )}
      </AnimatePresence>
    </>
  );
};
