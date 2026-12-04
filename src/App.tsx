import { Motion } from "@sx-group/design-system";
import { releaseCheck } from "./lib/updateConfig";
import { NotificationCenter } from "./components/NotificationCenter";
import { importAndroidNotices, readNotices, recordNotice } from "./lib/notificationHistory";
import React, { useEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { CalendarDays, NotebookPen, Sparkles } from "lucide-react";
import {
  BootstrapState,
  CacheMetadata,
  CustomMediaAssets,
  Lesson,
  UserProfile,
  WeatherForecast,
} from "./types";
import {
  applyThemeVariables,
  isAndroidDevice,
  setCachedSystemTheme,
  SxApi,
} from "./lib/api";
import { syncCalendarContext } from "./lib/calendar";
import { Haptics } from "./lib/haptics";
import { useBackHandler } from "./lib/backHandler";
import {
  startDesktopNotificationTicker,
  inQuietHours,
  syncToAndroidNative,
} from "./lib/notifications";
import { AmbientBackground } from "./components/AmbientBackground";
import { SplashScreen } from "./components/SplashScreen";
import { TitleBar } from "./components/TitleBar";
import { AmbientLessonTimer } from "./components/AmbientLessonTimer";
import { OnboardingWizard } from "./components/OnboardingWizard";
import { ScheduleView } from "./components/ScheduleView";
import { AkriyaChatPanel } from "./components/AkriyaChatPanel";
import { WifiSyncModal } from "./components/WifiSyncModal";
import { SettingsModal } from "./components/SettingsModal";
import { Notebook } from "./components/Notebook";

const FAST_CACHE_KEY = "sxuni_instant_snapshot_v3";

function cacheSnapshot(state: BootstrapState): BootstrapState {
  return {
    ...state,
    profile: state.profile && {
      ...state.profile,
      ai_api_key: "",
      calendar_ics_url: "",
    },
  };
}

export const App: React.FC = () => {
  const [bootState, setBootState] = useState<BootstrapState | null>(() => {
    try {
      const raw =
        localStorage.getItem(FAST_CACHE_KEY) ||
        localStorage.getItem("sxuni_instant_snapshot_v2");
      if (raw) {
        const parsed = cacheSnapshot(JSON.parse(raw) as BootstrapState);
        if (parsed.profile) {
          Haptics.setEnabled(parsed.profile.haptics_enabled !== false);
        }
        applyThemeVariables(parsed.profile);
        return parsed;
      }
    } catch {
      // ignore
    }
    return null;
  });

  const [showSplash, setShowSplash] = useState(true);
  const [customMedia, setCustomMedia] = useState<CustomMediaAssets | null>(null);
  const [weather, setWeather] = useState<WeatherForecast | null>(null);
  const [calendarCount, setCalendarCount] = useState<number>(0);
  const [akriyaSnippet, setAkriyaSnippet] = useState<string>("");

  const [scheduleDate, setScheduleDate] = useState<string>();
  const [screen, setScreen] = useState<"schedule" | "notes" | "aria">("schedule");
  const [noteLesson, setNoteLesson] = useState<Lesson | null>(null);
  const [showWifiModal, setShowWifiModal] = useState(false);
  const [showNotices, setShowNotices] = useState(false);
  const [notices, setNotices] = useState(readNotices);
  useEffect(() => {
    const refresh = () => setNotices(readNotices());
    window.addEventListener("sxuni-notices", refresh);
    return () => window.removeEventListener("sxuni-notices", refresh);
  }, []);
  const [settingsCloseRequest, setSettingsCloseRequest] = useState(0);
  const [settingsSection, setSettingsSection] = useState<"uni" | "alerts" | null>(null);

  useEffect(() => {
    if (!settingsSection) return;
    const close = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented && !document.querySelector("dialog[open]")) {
        setSettingsCloseRequest((current) => current + 1);
      }
    };
    document.addEventListener("keydown", close);
    return () => document.removeEventListener("keydown", close);
  }, [settingsSection]);
  useBackHandler(screen !== "schedule" && !settingsSection, () => setScreen("schedule"));

  const commitState = (next: BootstrapState) => {
    if (next.profile) {
      Haptics.setEnabled(next.profile.haptics_enabled !== false);
    }
    applyThemeVariables(next.profile);
    setBootState(next);
    try {
      localStorage.setItem(FAST_CACHE_KEY, JSON.stringify(cacheSnapshot(next)));
      localStorage.removeItem("sxuni_instant_snapshot_v1");
      localStorage.removeItem("sxuni_instant_snapshot_v2");
    } catch {
      // ignore
    }
  };

  const refreshBootstrap = async () => {
    try {
      const media = SxApi.getCustomMedia().catch(() => null);
      const [sysTheme, fresh] = await Promise.all([
        SxApi.getSystemTheme().catch(() => null),
        SxApi.getBootstrapState(),
      ]);
      if (sysTheme) setCachedSystemTheme(sysTheme);
      commitState(fresh);
      void media.then(setCustomMedia);
    } catch (err) {
      console.error("Bootstrap error:", err);
    }
  };

  useEffect(() => {
    void refreshBootstrap().finally(() => setShowSplash(false));

    const onDeviceTheme = (ev: Event) => {
      const detail = (ev as CustomEvent).detail;
      if (detail?.accent) {
        setCachedSystemTheme({
          accent_hex: detail.accent,
          is_dark: Boolean(detail.isDark),
          source: detail.source || "Android Material You",
        });
        setBootState((prev) => {
          if (prev) applyThemeVariables(prev.profile);
          return prev;
        });
      }
    };
    window.addEventListener("sxuni-device-theme", onDeviceTheme);

    return () => {
      window.removeEventListener("sxuni-device-theme", onDeviceTheme);
    };
  }, []);

  const refreshScope = bootState?.profile
    ? JSON.stringify([bootState.profile.uni_provider, bootState.profile.group_name, bootState.profile.uni_endpoint])
    : "";
  const refreshVersion = useRef(refreshScope);
  refreshVersion.current = refreshScope;
  const refreshInterval = bootState?.profile?.schedule_refresh_minutes ?? 60;
  const refreshOnFocus = bootState?.profile?.schedule_refresh_focus ?? false;
  const refreshProvider = bootState?.profile?.uni_provider;
  const checkAppUpdates = bootState?.profile?.app_update_auto_check;
  const previewUpdates = bootState?.profile?.app_update_preview;
  useEffect(() => {
    if (!checkAppUpdates) return;
    const channel = previewUpdates ? "preview" : "stable";
    void releaseCheck.run(channel);
    const timer = window.setInterval(() => void releaseCheck.run(channel), 24 * 60 * 60 * 1000);
    return () => window.clearInterval(timer);
  }, [checkAppUpdates, previewUpdates]);
  useEffect(() => {
    if (!isAndroidDevice()) return;
    const readBackgroundSchedule = () => {
      if (document.hidden) return;
      void SxApi.getBootstrapState().then((fresh) => {
        setBootState((previous) => previous
          && previous.profile?.group_name === fresh.profile?.group_name
          && previous.profile?.uni_provider === fresh.profile?.uni_provider
          && previous.profile?.uni_endpoint === fresh.profile?.uni_endpoint
          ? { ...previous, lessons: fresh.lessons, cache_meta: fresh.cache_meta } : previous);
      }).catch(() => {});
    };
    document.addEventListener("visibilitychange", readBackgroundSchedule);
    return () => document.removeEventListener("visibilitychange", readBackgroundSchedule);
  }, []);
  useEffect(() => {
    if (!refreshScope || !["tsuab", "spbstu", "custom_css", "kuzstu"].includes(refreshProvider ?? "") || refreshInterval <= 0) return;
    let active = true;
    let lastAttempt = 0;
    const run = () => {
      if (!navigator.onLine || document.hidden || Date.now() - lastAttempt < 30_000) return;
      lastAttempt = Date.now();
      void SxApi.syncSchedule(true).then(([lessons, cache_meta]) => {
        if (!active || refreshVersion.current !== refreshScope) return;
        setBootState((current) => current && { ...current, lessons, cache_meta });
      }).catch(() => {});
    };
    run();
    const timer = window.setInterval(run, Math.max(15, refreshInterval) * 60_000);
    window.addEventListener("online", run);
    if (refreshOnFocus) window.addEventListener("focus", run);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener("online", run);
      window.removeEventListener("focus", run);
    };
  }, [refreshScope, refreshProvider, refreshInterval, refreshOnFocus]);

  // Подгрузка погоды
  const weatherCity = bootState?.profile?.weather_city || "";
  const weatherLat = bootState?.profile?.weather_lat ?? null;
  const weatherLon = bootState?.profile?.weather_lon ?? null;

  useEffect(() => {
    if (!weatherCity || weatherLat === null || weatherLon === null) {
      setWeather(null);
      return;
    }
    let active = true;
    SxApi.getWeatherForecast(weatherCity, weatherLat, weatherLon, false)
      .then((w) => {
        if (active) setWeather(w);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [weatherCity, weatherLat, weatherLon]);

  // Синхронизация событий календаря (±1 месяц) в контекст Акрии
  const calEnabled = Boolean(bootState?.profile?.ai_calendar_enabled);
  const calIcsUrl = bootState?.profile?.calendar_ics_url || "";

  useEffect(() => {
    if (!bootState?.profile) return;
    let active = true;
    syncCalendarContext(bootState.profile)
      .then((events) => {
        if (active) setCalendarCount(events.length);
      })
      .catch(() => {
        if (active) setCalendarCount(0);
      });
    return () => {
      active = false;
    };
  }, [calEnabled, calIcsUrl]);

  const [deadlines, setDeadlines] = useState<string[]>([]);
  const [systemReminders, setSystemReminders] = useState(false);
  useEffect(() => {
    let active = true;
    if (!bootState?.profile) { setDeadlines([]); return; }
    SxApi.listNotebook().then((items) => {
      if (active) setDeadlines([...new Set(items.flatMap((note) => note.deadline ? [note.deadline] : []))].sort());
    }).catch(() => {});
    return () => { active = false; };
  }, [bootState]);

  // Синхронизация с нативным Android (будильники + виджеты)
  useEffect(() => {
    if (!bootState) return;
    syncToAndroidNative(bootState.profile, bootState.lessons, weather, akriyaSnippet, deadlines);
  }, [bootState?.profile, bootState?.lessons, weather, akriyaSnippet, deadlines]);

  useEffect(() => {
    if (!bootState || isAndroidDevice()) return;
    let active = true;
    void SxApi.rescheduleWindowsNotifications().then((scheduled) => {
      if (active) setSystemReminders(scheduled);
    }).catch(() => { if (active) setSystemReminders(false); });
    return () => { active = false; };
  }, [bootState, deadlines]);

  useEffect(() => {
    if (!bootState?.profile) return;
    const profile = bootState.profile;
    for (const lesson of bootState.lessons) {
      if (lesson.group_name !== profile.group_name || !lesson.is_changed || !lesson.diff_details) continue;
      if (Date.now() - lesson.updated_at * 1000 > 7 * 86400_000) continue;
      const title = lesson.subject + " · " + lesson.diff_details;
      if (recordNotice({
        id: "change-" + lesson.id + "-" + lesson.diff_details, title,
        target: "schedule", date: lesson.date,
      }) && !window.SXUniNative && typeof Notification !== "undefined" && Notification.permission === "granted") {
        const now = new Date();
        if (!inQuietHours(now.getHours() * 60 + now.getMinutes(), profile.quiet_hours_start, profile.quiet_hours_end)) {
          new Notification(title, { tag: "change-" + lesson.id });
        }
      }
    }
  }, [bootState?.lessons, bootState?.profile?.group_name]);

  // Локальные уведомления для Windows/Desktop
  useEffect(() => {
    if (!bootState?.profile) return;
    return startDesktopNotificationTicker(bootState.profile, bootState.lessons, deadlines, systemReminders);
  }, [bootState?.profile, bootState?.lessons, deadlines, systemReminders]);

  const akriyaAvatarUrl = customMedia?.akriya_data_url || "/aria-avatar.png";

  if (!bootState) {
    return (
      <>
        <AmbientBackground />
        <SplashScreen />
      </>
    );
  }

  if (!bootState.has_profile || !bootState.profile) {
    return (
      <div className="sx-app-shell min-h-screen text-textPrimary relative">
        <AmbientBackground />
        <AnimatePresence>{showSplash && <SplashScreen />}</AnimatePresence>

        <div className="relative z-10">
          <TitleBar
            uniName="SXUni"
            showActions={false}
            groupName=""
            onOpenSettings={() => {}}
          />
          <OnboardingWizard
            onComplete={refreshBootstrap}
            onOpenWifiSync={() => setShowWifiModal(true)}
          />
        </div>

        <AnimatePresence>
          {showWifiModal && (
            <WifiSyncModal
              key="onb-wifi-modal"
              localIp={bootState.local_ip}
              syncPort={bootState.sync_port}
              onClose={() => setShowWifiModal(false)}
              onStateReplaced={(next) => {
                commitState(next);
                setShowWifiModal(false);
              }}
            />
          )}
        </AnimatePresence>
      </div>
    );
  }

  const profile: UserProfile = bootState.profile;

  const handleLessonsUpdated = (nextLessons: Lesson[], nextMeta?: CacheMetadata) => {
    commitState({
      ...bootState,
      lessons: nextLessons,
      cache_meta: nextMeta || bootState.cache_meta,
    });
  };

  const tabs = [
    { id: "schedule", label: "Расписание", Icon: CalendarDays },
    { id: "notes", label: "Заметки", Icon: NotebookPen },
    { id: "aria", label: "Ария", Icon: Sparkles },
  ] as const;

  return (
    <Motion.MotionProvider>
    <div className="sx-app-shell sx-four min-h-screen text-textPrimary">
      <AnimatePresence>{showSplash && <SplashScreen />}</AnimatePresence>
      <TitleBar
        uniName={profile.uni_name}
        groupName={profile.group_name}
        onOpenSettings={() => settingsSection ? setSettingsCloseRequest((current) => current + 1) : setSettingsSection("uni")}
        hasUnreadNotices={notices.some((notice) => !notice.read)}
        onOpenNotifications={() => { importAndroidNotices(); setShowNotices(true); }}
      />
      <main className="sx-content sx-main-feed">
        {settingsSection && <div className="sx-reveal"><SettingsModal
            inline initialTab={settingsSection}
            profile={profile} customParsers={bootState.custom_parsers} customMedia={customMedia}
            weather={weather} calendarCount={calendarCount}
            onClose={() => setSettingsSection(null)}
            onSaved={(fresh) => fresh ? commitState(fresh) : void refreshBootstrap()}
            onFullResetDone={refreshBootstrap}
            closeRequest={settingsCloseRequest}
            syncContent={<WifiSyncModal inline deviceName={profile.user_name}
              localIp={bootState.local_ip} syncPort={bootState.sync_port} onStateReplaced={commitState} />}
          /></div>}
        <section hidden={!!settingsSection || screen !== "schedule"} className={screen === "schedule" && !settingsSection ? "sx-reveal" : undefined}>
            <div className="sx-page-heading">
              <div><h1>Расписание</h1><p>{profile.user_name}</p></div>
            </div>
            <AmbientLessonTimer lessons={bootState.lessons} groupName={profile.group_name} />
            <ScheduleView lessons={bootState.lessons} cacheMeta={bootState.cache_meta}
              groupName={profile.group_name} initialDate={scheduleDate} onLessonsUpdated={handleLessonsUpdated} onEditNote={setNoteLesson} />
        </section>
        <section hidden={!!settingsSection || screen !== "notes"} className={screen === "notes" && !settingsSection ? "sx-reveal" : undefined}><Notebook lessons={bootState.lessons}
          selectedLesson={noteLesson} onCloseLesson={() => setNoteLesson(null)}
          onOpenLesson={(lesson) => { setScheduleDate(lesson.date); setScreen("schedule"); }} onSave={() => void refreshBootstrap()} /></section>
        <section hidden={!!settingsSection || screen !== "aria"} className={screen === "aria" && !settingsSection ? "sx-chat-page sx-reveal" : "sx-chat-page"}>
              <AkriyaChatPanel profile={profile} avatarUrl={akriyaAvatarUrl}
                onAssistantSummary={setAkriyaSnippet}
                onProfileUpdate={(next) => commitState({ ...bootState, profile: next })} />
        </section>
      </main>
      {!settingsSection && <nav className="sx-bottom-nav" aria-label="Разделы SXUni">
        {tabs.map(({ id, label, Icon }) => <button key={id} type="button" aria-current={screen === id ? "page" : undefined}
          onClick={() => { Haptics.light(); setScreen(id); }}>
          {screen === id && <Motion.ActiveIndicator className="sx-nav-indicator" layoutId="sx-nav-indicator" />}
          <Icon size={20} aria-hidden="true" /><span>{label}</span>
        </button>)}
      </nav>}
      <AnimatePresence>
        {showNotices && <NotificationCenter items={notices} onClose={() => setShowNotices(false)}
          onSettings={() => { setShowNotices(false); setSettingsSection("alerts"); }}
          onOpen={(notice) => {
            setShowNotices(false);
            setSettingsSection(null);
            if (notice.date) setScheduleDate(notice.date);
            setScreen(notice.target);
          }} />}
      </AnimatePresence>

    </div>
    </Motion.MotionProvider>
  );
};

export default App;
