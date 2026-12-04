import { Motion, UI } from "@sx-group/design-system";
import React, { useEffect, useState } from "react";
import { AnimatePresence } from "framer-motion";
import {
  Wifi,
  Sparkles,
  GraduationCap,
  Palette,
  KeyRound,
  ArrowRight,
  ArrowLeft,
  Search,
  Link2,
  AlertCircle,
  ShieldCheck,
} from "lucide-react";
import { UniGroupItem, UserProfile } from "../types";
import {
  AI_PROVIDERS,
  applyThemeVariables,
  RUSSIAN_UNIVERSITIES,
  SxApi,
} from "../lib/api";
import { Haptics } from "../lib/haptics";
import { PrivacyPolicyModal } from "./PrivacyPolicyModal";

interface Props {
  onComplete: () => void;
  onOpenWifiSync: () => void;
}

export const OnboardingWizard: React.FC<Props> = ({
  onComplete,
  onOpenWifiSync,
}) => {
  const [step, setStep] = useState<number>(1);
  const [loading, setLoading] = useState(false);
  const [showPrivacy, setShowPrivacy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string>("");
  const [groupQuery, setGroupQuery] = useState("");
  const [foundGroups, setFoundGroups] = useState<UniGroupItem[]>([]);
  const [searchingGroups, setSearchingGroups] = useState(false);

  const [profile, setProfile] = useState<UserProfile>({
    id: "default",
    user_name: "",
    user_gender: "Не указывать",
    address_mode: "на ты",
    ai_persona: "akriya",
    custom_system_prompt: "",
    uni_provider: "tsuab",
    uni_name: "ТГАСУ",
    uni_endpoint: "",
    group_name: "",
    subgroup: 0,
    theme_id: "lavender_glass",
    custom_accent: "#B892FF",
    custom_bg: "#09080F",
    glow_intensity: 0.85,
    card_radius: 22,
    saved_theme_presets: [],
    ai_provider: "openrouter",
    ai_api_key: "",
    ai_model: "deepseek/deepseek-chat",
    ai_base_url: "https://openrouter.ai/api/v1",
    ai_response_length: "medium",
    ai_calendar_enabled: false,
    calendar_ics_url: "",
    weather_city: "",
    weather_lat: null,
    weather_lon: null,
    notify_before_start: false,
    notify_start_mins: 10,
    notify_before_end: false,
    notify_end_mins: 5,
    live_notification_enabled: false,
    live_alerts_island_enabled: false,
    live_timer_mode: "10min",
    haptics_enabled: true,
    custom_presets: [],
    updated_at: Math.floor(Date.now() / 1000),
  });

  const updateField = <K extends keyof UserProfile>(
    key: K,
    val: UserProfile[K]
  ) => {
    const next = { ...profile, [key]: val };
    setProfile(next);
    applyThemeVariables(next);
  };

  useEffect(() => {
    if (step !== 3) return;
    let active = true;
    const timer = window.setTimeout(() => {
      setSearchingGroups(true);
      SxApi.fetchUniGroups(profile.uni_provider, groupQuery)
        .then((res) => {
          if (active) setFoundGroups(res);
        })
        .catch(() => {
          if (active) setFoundGroups([]);
        })
        .finally(() => {
          if (active) setSearchingGroups(false);
        });
    }, 250);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [step, profile.uni_provider, groupQuery]);

  const finishOnboarding = async () => {
    Haptics.tap();
    setLoading(true);
    setErrorMsg("");
    try {
      const cleanProfile: UserProfile = {
        ...profile,
        user_name: profile.user_name.trim() || "Студент",
        group_name: profile.group_name.trim() || "Не выбрана",
        updated_at: Math.floor(Date.now() / 1000),
      };
      await SxApi.saveProfile(cleanProfile, cleanProfile.uni_provider !== "manual");
      Haptics.success();
      onComplete();
    } catch (err) {
      setErrorMsg(`Ошибка сохранения: ${String(err)}`);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-[calc(100vh-56px)] flex items-center justify-center p-4">
      <div className="w-full max-w-xl liquid-glass rounded-card p-6 md:p-8">
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-accent animate-pulse" />
            <span className="text-xs font-bold uppercase tracking-wider text-textMuted">
              SXUni • Настройка (Шаг {step} из 5)
            </span>
          </div>
          <div className="flex gap-1.5">
            {[1, 2, 3, 4, 5].map((n) => (
              <div
                key={n}
                className={`h-1.5 w-6 rounded-full transition-all ${
                  n <= step ? "bg-accent" : "bg-white/10"
                }`}
              />
            ))}
          </div>
        </div>

        <AnimatePresence mode="wait">
          {step === 1 && (
            <Motion.Reveal key="s1" className="space-y-5">
              <div>
                <h1 className="text-2xl font-black tracking-tight">
                  Добро пожаловать в <span className="text-accent">SXUni</span>
                </h1>
                <p className="text-sm text-textMuted mt-1">
                  Оффлайн-расписание учебных заведений России от SX-Group с живым таймером пар и ИИ-ассистентом Арией.
                </p>
              </div>

              <div className="grid gap-3 pt-2">
                <button
                  onClick={() => {
                    Haptics.tap();
                    setStep(2);
                  }}
                  className="w-full py-3.5 px-5 rounded-2xl bg-accent text-black font-extrabold flex items-center justify-between hover:opacity-90 transition shadow-lg active:scale-[0.98]"
                >
                  <span className="flex items-center gap-2.5">
                    <Sparkles className="w-5 h-5" />
                    Создать новый профиль
                  </span>
                  <ArrowRight className="w-5 h-5" />
                </button>

                <button
                  onClick={() => {
                    Haptics.tap();
                    onOpenWifiSync();
                  }}
                  className="w-full py-3.5 px-5 rounded-2xl liquid-pill text-textPrimary font-semibold flex items-center justify-between hover:border-accent transition active:scale-[0.98]"
                >
                  <span className="flex items-center gap-2.5">
                    <Wifi className="w-5 h-5 text-accent" />
                    Перенести профиль по Wi-Fi с другого устройства
                  </span>
                  <span className="text-xs text-accent font-mono">1 клик</span>
                </button>
              </div>

              <div className="pt-2 flex justify-center">
                <button
                  type="button"
                  onClick={() => {
                    Haptics.tap();
                    setShowPrivacy(true);
                  }}
                  className="text-[11px] text-textMuted hover:text-accent flex items-center gap-1.5 transition"
                >
                  <ShieldCheck className="w-3.5 h-3.5 text-accent" />
                  Политика конфиденциальности SX-Group
                </button>
              </div>
            </Motion.Reveal>
          )}

          {step === 2 && (
            <Motion.Reveal key="s2" className="space-y-4">
              <div className="flex items-center gap-2 text-accent font-extrabold">
                <Sparkles className="w-5 h-5" />
                <h2>Знакомство и настройка ИИ</h2>
              </div>

              <div>
                <label className="text-xs text-textMuted block mb-1">
                  Как к тебе обращаться?
                </label>
                <input
                  value={profile.user_name}
                  onChange={(e) => updateField("user_name", e.target.value)}
                  placeholder="Введи имя или никнейм"
                  className="w-full bg-bgSecondary border border-borderSubtle rounded-2xl px-4 py-2.5 text-sm focus:outline-none focus:border-accent"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-textMuted block mb-1">Пол</label>
                  <UI.Select
                    value={profile.user_gender}
                    onChange={(e) => updateField("user_gender", e.target.value)}
                    className="w-full bg-bgSecondary border border-borderSubtle rounded-2xl px-3.5 py-2.5 text-sm"
                  >
                    <option value="Мужской">Мужской</option>
                    <option value="Женский">Женский</option>
                    <option value="Не указывать">Не указывать</option>
                  </UI.Select>
                </div>

                <div>
                  <label className="text-xs text-textMuted block mb-1">Обращение</label>
                  <UI.Select
                    value={profile.address_mode}
                    onChange={(e) => updateField("address_mode", e.target.value)}
                    className="w-full bg-bgSecondary border border-borderSubtle rounded-2xl px-3.5 py-2.5 text-sm"
                  >
                    <option value="на ты">На ты (свой вайб)</option>
                    <option value="на вы">На вы (деловой)</option>
                  </UI.Select>
                </div>
              </div>
            </Motion.Reveal>
          )}

          {step === 3 && (
            <Motion.Reveal key="s3" className="space-y-4">
              <div className="flex items-center gap-2 text-accent font-extrabold">
                <GraduationCap className="w-5 h-5" />
                <h2>Учебное заведение и группа</h2>
              </div>

              <div>
                <label className="text-xs text-textMuted block mb-1">
                  Учебное заведение (ВУЗ / СПО)
                </label>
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
                      setProfile({
                        ...profile,
                        uni_name: found.name.split(" (")[0],
                        uni_provider: found.provider,
                        uni_endpoint: "",
                      });
                    }
                  }}
                  className="w-full bg-bgSecondary border border-borderSubtle rounded-2xl px-3.5 py-2.5 text-xs md:text-sm"
                >
                  {RUSSIAN_UNIVERSITIES.map((u) => (
                    <option key={u.name} value={u.name}>
                      {u.name}
                    </option>
                  ))}
                </UI.Select>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-textMuted block mb-1 flex items-center gap-1">
                    <Search className="w-3.5 h-3.5 text-accent" />
                    Поиск группы
                  </label>
                  <input
                    value={profile.group_name}
                    onChange={(e) => {
                      setProfile((previous) => ({
                        ...previous,
                        group_name: e.target.value,
                        uni_endpoint: previous.uni_provider === "tsuab" ? "" : previous.uni_endpoint,
                      }));
                      setGroupQuery(e.target.value);
                    }}
                    placeholder="Например: 101/1"
                    className="w-full bg-bgSecondary border border-borderSubtle rounded-2xl px-3.5 py-2 text-sm font-bold"
                  />
                </div>

                <div>
                  <label className="text-xs text-textMuted block mb-1 flex items-center gap-1">
                    <Link2 className="w-3.5 h-3.5 text-accent" />
                    Прямая ссылка (опционально)
                  </label>
                  <input
                    value={profile.uni_endpoint}
                    onChange={(e) => updateField("uni_endpoint", e.target.value)}
                    placeholder="https://rasp.tsuab.ru/groups/..."
                    className="w-full bg-bgSecondary border border-borderSubtle rounded-2xl px-3.5 py-2 text-xs font-mono"
                  />
                </div>
              </div>

              <div>
                <div className="text-[11px] text-textMuted mb-1.5">
                  {searchingGroups
                    ? "Загрузка списка групп..."
                    : foundGroups.length > 0
                    ? `Найдено групп: ${foundGroups.length} — кликни для выбора:`
                    : "Введи номер своей группы или вставь прямую ссылку."}
                </div>
                {foundGroups.length > 0 && (
                  <div className="max-h-36 overflow-y-auto grid grid-cols-2 sm:grid-cols-3 gap-1.5 pr-1">
                    {foundGroups.slice(0, 24).map((g) => (
                      <button
                        key={`${g.id}-${g.name}`}
                        type="button"
                        onClick={() => {
                          Haptics.tap();
                          setProfile({
                            ...profile,
                            group_name: g.name,
                            uni_endpoint: g.url,
                          });
                        }}
                        className={`p-2 rounded-xl border text-left text-xs transition ${
                          profile.group_name === g.name && profile.uni_endpoint === g.url
                            ? "border-accent bg-accent/20 text-textPrimary"
                            : "border-borderSubtle bg-bgSecondary text-textMuted hover:text-textPrimary"
                        }`}
                      >
                        <div className="font-extrabold text-textPrimary">{g.name}</div>
                        <div className="text-[10px] truncate opacity-75">{g.faculty}</div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </Motion.Reveal>
          )}

          {step === 4 && (
            <Motion.Reveal key="s4" className="space-y-4">
              <div className="flex items-center gap-2 text-accent font-extrabold">
                <Palette className="w-5 h-5" />
                <h2>Стиль оформления</h2>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                {[
                  { id: "lavender_glass", name: "SX Lavender Glass", desc: "Лавандовое стекло" },
                  { id: "material_you", name: "Material You", desc: "Динамика цветов устройства" },
                  { id: "amoled", name: "AMOLED Lavender", desc: "Чёрный фон + пурпур" },
                  { id: "cyber_mint", name: "Cyber Mint Glass", desc: "Изумрудное стекло" },
                ].map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      Haptics.tap();
                      updateField("theme_id", t.id);
                    }}
                    className={`p-3 rounded-2xl border text-left transition ${
                      profile.theme_id === t.id
                        ? "border-accent bg-accent/20"
                        : "border-borderSubtle bg-bgSecondary"
                    }`}
                  >
                    <div className="text-sm font-extrabold">{t.name}</div>
                    <div className="text-[11px] text-textMuted">{t.desc}</div>
                  </button>
                ))}
              </div>
            </Motion.Reveal>
          )}

          {step === 5 && (
            <Motion.Reveal key="s5" className="space-y-3">
              <div className="flex items-center gap-2 text-accent font-extrabold">
                <KeyRound className="w-5 h-5" />
                <h2>Подключение ИИ (опционально)</h2>
              </div>
              <UI.Select
                value={profile.ai_provider}
                onChange={(e) => {
                  const meta = AI_PROVIDERS.find((p) => p.id === e.target.value);
                  setProfile({
                    ...profile,
                    ai_provider: e.target.value,
                    ai_model: meta ? meta.defaultModel : profile.ai_model,
                    ai_base_url: meta ? meta.baseUrl : profile.ai_base_url,
                  });
                }}
                className="w-full bg-bgSecondary border border-borderSubtle rounded-2xl px-3.5 py-2.5 text-xs"
              >
                {AI_PROVIDERS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </UI.Select>
              <input
                type="password"
                value={profile.ai_api_key}
                onChange={(e) => updateField("ai_api_key", e.target.value)}
                placeholder="API Key (можно пропустить и настроить позже)"
                className="w-full bg-bgSecondary border border-borderSubtle rounded-2xl px-4 py-2.5 text-sm"
              />
              {errorMsg && (
                <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-300 text-xs flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{errorMsg}</span>
                </div>
              )}
            </Motion.Reveal>
          )}
        </AnimatePresence>

        {step > 1 && (
          <div className="flex items-center justify-between mt-7 pt-4 border-t border-borderSubtle">
            <button
              type="button"
              onClick={() => {
                Haptics.tap();
                setStep((s) => Math.max(1, s - 1));
              }}
              className="liquid-pill px-4 py-2 rounded-full text-xs font-semibold flex items-center gap-1.5"
            >
              <ArrowLeft className="w-4 h-4" />
              Назад
            </button>

            {step < 5 ? (
              <button
                type="button"
                onClick={() => {
                  Haptics.tap();
                  setStep((s) => s + 1);
                }}
                className="px-5 py-2.5 rounded-full bg-accent text-black text-xs font-extrabold flex items-center gap-1.5"
              >
                Далее
                <ArrowRight className="w-4 h-4" />
              </button>
            ) : (
              <button
                type="button"
                disabled={loading}
                onClick={finishOnboarding}
                className="px-6 py-2.5 rounded-full bg-accent text-black text-xs font-black shadow-lg disabled:opacity-60"
              >
                {loading ? "Загружаем расписание..." : "Открыть SXUni"}
              </button>
            )}
          </div>
        )}
      </div>

      <AnimatePresence>{showPrivacy && <PrivacyPolicyModal key="onb-privacy" onClose={() => setShowPrivacy(false)} />}</AnimatePresence>
    </div>
  );
};