import { UI } from "@sx-group/design-system";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Calendar,
  RefreshCw,
  Plus,
  StickyNote,
  AlertTriangle,
  MapPin,
  User,
  Trash2,
  Upload,
  Check,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Layers,
  Clock,
  Coffee,
  WifiOff,
  CheckCircle2,
} from "lucide-react";
import { CacheMetadata, Lesson } from "../types";
import { SxApi } from "../lib/api";
import { Haptics } from "../lib/haptics";
import { SpringModal } from "./SpringModal";
import { civilDayDifference, localDateKey as toIsoDate } from "../../sx-modules/sx-calendar/index";

interface Props {
  lessons: Lesson[];
  cacheMeta: CacheMetadata;
  groupName: string;
  initialDate?: string;
  onLessonsUpdated: (next: Lesson[], meta?: CacheMetadata) => void;
  onEditNote: (lesson: Lesson) => void;
}

const DAYS = [
  { num: 1, short: "Пн", full: "Понедельник" },
  { num: 2, short: "Вт", full: "Вторник" },
  { num: 3, short: "Ср", full: "Среда" },
  { num: 4, short: "Чт", full: "Четверг" },
  { num: 5, short: "Пт", full: "Пятница" },
  { num: 6, short: "Сб", full: "Суббота" },
  { num: 7, short: "Вс", full: "Воскресенье" },
];

const MONTHS_SHORT = [
  "янв", "фев", "мар", "апр", "мая", "июн",
  "июл", "авг", "сен", "окт", "ноя", "дек",
];

function getMondayOfWeek(baseDate: Date, weekOffset: number): Date {
  const d = new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate());
  const day = d.getDay();
  const diffToMonday = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diffToMonday + weekOffset * 7);
  return d;
}

function getAcademicWeekInfo(monday: Date): { weekNum: number; isEven: boolean } {
  const year = monday.getMonth() >= 8 ? monday.getFullYear() : monday.getFullYear() - 1;
  const septFirst = new Date(year, 8, 1);
  const sDay = septFirst.getDay();
  const diffToMon = sDay === 0 ? -6 : 1 - sDay;
  const firstMonday = new Date(year, 8, 1 + diffToMon);
  const weekNum = Math.max(1, Math.floor(civilDayDifference(monday, firstMonday) / 7) + 1);
  return { weekNum, isEven: weekNum % 2 === 0 };
}

function extractSubgroupNumber(subject: string): number {
  const match = subject.match(/\(подгр\.\s*(\d+)\)/i);
  return match ? parseInt(match[1], 10) : 999;
}

function stripSubgroupSuffix(subject: string): string {
  return subject.replace(/\s*\(подгр\.\s*[^)]+\)\s*/gi, "").trim();
}

function parseTimeToMins(hhmm: string): number {
  const [h, m] = hhmm.trim().split(":").map((v) => parseInt(v, 10));
  if (Number.isNaN(h) || Number.isNaN(m)) return 0;
  return h * 60 + m;
}

function formatBreakDuration(mins: number): { label: string; isWindow: boolean } {
  if (mins <= 25) {
    return { label: `Перерыв ${mins} мин`, isWindow: false };
  }
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  const text =
    h > 0 && m > 0
      ? `Окно ${h} ч ${m} мин`
      : h > 0
      ? `Окно ${h} ч`
      : `Окно ${m} мин`;
  return { label: text, isWindow: true };
}

function formatCacheFreshness(meta: CacheMetadata): { label: string; isOffline: boolean } {
  if (meta.last_sync_timestamp && meta.last_sync_timestamp > 0) {
    const dt = new Date(meta.last_sync_timestamp * 1000);
    const dd = String(dt.getDate()).padStart(2, "0");
    const mm = String(dt.getMonth() + 1).padStart(2, "0");
    const hh = String(dt.getHours()).padStart(2, "0");
    const min = String(dt.getMinutes()).padStart(2, "0");
    if (meta.is_offline_fallback) {
      return { label: `Сохранённое расписание от ${dd}.${mm}, ${hh}:${min}`, isOffline: true };
    }
    return { label: `Обновлено: ${dd}.${mm} в ${hh}:${min}`, isOffline: false };
  }
  return {
    label: meta.is_offline_fallback ? "Источник расписания недоступен" : "Локальное расписание",
    isOffline: meta.is_offline_fallback,
  };
}

function getLessonStyle(lessonType: string): { color: string; label: string } {
  if (lessonType === "lab") return { color: "#EC4899", label: "Лабораторная" };
  if (lessonType === "practice") return { color: "#F59E0B", label: "Практика" };
  if (lessonType === "exam") return { color: "#FB7185", label: "Зачёт / Экзамен" };
  return { color: "var(--accent-color)", label: "Лекция" };
}

export const ScheduleView: React.FC<Props> = ({
  lessons,
  cacheMeta,
  groupName,
  initialDate,
  onLessonsUpdated,
  onEditNote,
}) => {
  const [today, setToday] = useState(() => toIsoDate(new Date()));
  const todayDow = new Date(`${today}T12:00:00`).getDay() || 7;

  const focusedDate = initialDate ? new Date(initialDate + "T12:00:00") : null;
  const [weekOffset, setWeekOffset] = useState(() => focusedDate
    ? civilDayDifference(getMondayOfWeek(focusedDate, 0), getMondayOfWeek(new Date(), 0)) / 7 : 0);
  const [selectedDow, setSelectedDow] = useState(() => focusedDate ? focusedDate.getDay() || 7 : todayDow);
  useEffect(() => {
    if (!initialDate) return;
    const date = new Date(initialDate + "T12:00:00");
    setWeekOffset(civilDayDifference(getMondayOfWeek(date, 0), getMondayOfWeek(new Date(), 0)) / 7);
    setSelectedDow(date.getDay() || 7);
  }, [initialDate]);
  useEffect(() => {
    const update = () => setToday(toIsoDate(new Date()));
    const interval = window.setInterval(update, 30_000);
    document.addEventListener("visibilitychange", update);
    window.addEventListener("focus", update);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", update);
      window.removeEventListener("focus", update);
    };
  }, []);
  const [swipeDir, setSwipeDir] = useState<number>(0);
  const [syncError, setSyncError] = useState("");
  const [syncing, setSyncing] = useState(false);
  const [expandedStacks, setExpandedStacks] = useState<Record<string, boolean>>({});

  const [showAddModal, setShowAddModal] = useState(false);
  const [newSubject, setNewSubject] = useState("");
  const [newStart, setNewStart] = useState("10:15");
  const [newEnd, setNewEnd] = useState("11:50");
  const [newType, setNewType] = useState("lecture");
  const [newRoom, setNewRoom] = useState("301");
  const [newBuilding, setNewBuilding] = useState("Корпус 1");
  const [newTeacher, setNewTeacher] = useState("Преподаватель");


  // Глобальный пассивный свайп по всей главной области (.sx-main-feed):
  // работает и на таймере, и на панели недели, и на списке пар, не мешая вертикальному скроллу
  const selectedDowRef = useRef<number>(selectedDow);
  selectedDowRef.current = selectedDow;
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    const feedEl = document.querySelector(".sx-main-feed") as HTMLElement | null;
    if (!feedEl) return;

    const shouldIgnoreTouch = (node: EventTarget | null): boolean => {
      let el = node as HTMLElement | null;
      while (el && el !== feedEl) {
        const tag = el.tagName;
        if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
        const style = window.getComputedStyle(el);
        if (
          (style.overflowX === "auto" || style.overflowX === "scroll") &&
          el.scrollWidth > el.clientWidth + 4
        ) {
          return true;
        }
        el = el.parentElement;
      }
      return false;
    };

    const onTouchStart = (e: TouchEvent) => {
      if (document.querySelector("dialog:modal")) return;
      if (e.touches.length !== 1 || shouldIgnoreTouch(e.target)) {
        touchStartRef.current = null;
        return;
      }
      touchStartRef.current = {
        x: e.touches[0].clientX,
        y: e.touches[0].clientY,
      };
    };

    const onTouchCancel = () => {
      touchStartRef.current = null;
    };

    const onTouchEnd = (e: TouchEvent) => {
      if (!touchStartRef.current || e.changedTouches.length !== 1) return;
      const dx = e.changedTouches[0].clientX - touchStartRef.current.x;
      const dy = e.changedTouches[0].clientY - touchStartRef.current.y;
      touchStartRef.current = null;

      if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) {
        Haptics.light();
        if (dx > 0) {
          setSwipeDir(-1);
          if (selectedDowRef.current > 1) {
            setSelectedDow((d) => d - 1);
          } else {
            setWeekOffset((w) => w - 1);
            setSelectedDow(DAYS.length);
          }
        } else {
          setSwipeDir(1);
          if (selectedDowRef.current < DAYS.length) {
            setSelectedDow((d) => d + 1);
          } else {
            setWeekOffset((w) => w + 1);
            setSelectedDow(1);
          }
        }
      }
    };

    feedEl.addEventListener("touchstart", onTouchStart, { passive: true });
    feedEl.addEventListener("touchend", onTouchEnd, { passive: true });
    feedEl.addEventListener("touchcancel", onTouchCancel, { passive: true });

    return () => {
      feedEl.removeEventListener("touchstart", onTouchStart);
      feedEl.removeEventListener("touchend", onTouchEnd);
      feedEl.removeEventListener("touchcancel", onTouchCancel);
    };
  }, []);

  const weekInfo = useMemo(() => {
    const monday = getMondayOfWeek(new Date(`${today}T12:00:00`), weekOffset);
    const sunday = new Date(monday);
    sunday.setDate(monday.getDate() + 6);

    const { weekNum, isEven } = getAcademicWeekInfo(monday);

    const daysWithDates = DAYS.map((d, idx) => {
      const dt = new Date(monday);
      dt.setDate(monday.getDate() + idx);
      return {
        ...d,
        iso: toIsoDate(dt),
        dayNum: String(dt.getDate()),
        dayMonth: `${dt.getDate()} ${MONTHS_SHORT[dt.getMonth()]}`,
      };
    });

    const rangeLabel = `${monday.getDate()} ${MONTHS_SHORT[monday.getMonth()]} — ${sunday.getDate()} ${MONTHS_SHORT[sunday.getMonth()]}`;

    return { monday, weekNum, isEven, rangeLabel, daysWithDates };
  }, [today, weekOffset]);

  const activeDayObj =
    weekInfo.daysWithDates.find((d) => d.num === selectedDow) ||
    weekInfo.daysWithDates[0];

  const dayLessons = useMemo(() => {
    return lessons
      .filter((lesson) => lesson.date === activeDayObj.iso && lesson.group_name === groupName)
      .sort((a, b) => a.start_time.localeCompare(b.start_time));
  }, [lessons, activeDayObj.iso, groupName]);

  const groupedSlots = useMemo(() => {
    const map = new Map<string, Lesson[]>();
    for (const lesson of dayLessons) {
      const slotKey = `${lesson.start_time}-${lesson.end_time}`;
      const list = map.get(slotKey) || [];
      list.push(lesson);
      map.set(slotKey, list);
    }

    return Array.from(map.entries()).map(([slotKey, items]) => {
      const sortedItems = [...items].sort((a, b) => {
        const numA = extractSubgroupNumber(a.subject);
        const numB = extractSubgroupNumber(b.subject);
        if (numA !== numB) return numA - numB;
        return a.subject.localeCompare(b.subject, "ru");
      });
      return {
        stackId: `${activeDayObj.iso}-${slotKey}`,
        startTime: sortedItems[0].start_time,
        endTime: sortedItems[0].end_time,
        items: sortedItems,
      };
    });
  }, [dayLessons, activeDayObj.iso]);

  const freshness = useMemo(() => formatCacheFreshness(cacheMeta), [cacheMeta]);

  const toggleStack = (stackId: string) => {
    Haptics.light();
    setExpandedStacks((prev) => ({
      ...prev,
      [stackId]: !prev[stackId],
    }));
  };

  const handleSync = async () => {
    Haptics.medium();
    setSyncError("");
    if (!navigator.onLine) { setSyncError("Нет подключения к интернету"); return; }
    setSyncing(true);
    try {
      const [updated, meta] = await SxApi.syncSchedule();
      onLessonsUpdated(updated, meta);
      if (meta.is_offline_fallback) setSyncError(meta.last_sync_timestamp ? "Часть расписания сохранена локально" : "Источник расписания недоступен");
      else Haptics.success();
    } catch {
      setSyncError("Не удалось обновить расписание");
    } finally {
      setSyncing(false);
    }
  };

  const handleAddManualLesson = async () => {
    if (!newSubject.trim()) return;
    Haptics.medium();
    const created: Lesson = {
      id: `manual-${Date.now()}`,
      date: activeDayObj.iso,
      day_of_week: selectedDow,
      lesson_number: dayLessons.length + 1,
      start_time: newStart,
      end_time: newEnd,
      subject: newSubject.trim(),
      lesson_type: newType,
      classroom: newRoom,
      building: newBuilding,
      teacher: newTeacher,
      group_name: groupName,
      subgroup: 0,
      week_parity: weekInfo.isEven ? "even" : "odd",
      is_changed: false,
      diff_details: null,
      note: null,
      deadline: null,
      updated_at: Math.floor(Date.now() / 1000),
    };
    const updated = await SxApi.upsertManualLesson(created);
    onLessonsUpdated(updated);
    setNewSubject("");
    setShowAddModal(false);
  };

  const handleQuickFileImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const ext = file.name.endsWith(".ics") ? "ics" : "csv";
    const updated = await SxApi.importScheduleFile(text, ext, groupName);
    onLessonsUpdated(updated);
    Haptics.success();
  };

  const renderSingleLessonCard = (lesson: Lesson, compact = false) => {
    const { color: typeColor, label: typeLabel } = getLessonStyle(lesson.lesson_type);
    const isCssVar = typeColor.startsWith("var(");

    return (
      <div
        key={lesson.id}
        className={`liquid-glass rounded-card ${
          compact ? "p-3.5" : "p-4"
        } transition-colors duration-200 hover:border-accent/40 relative overflow-clip`}
        style={{
          borderLeft: `5px solid ${typeColor}`,
        }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-xs font-mono font-extrabold px-2.5 py-0.5 rounded-full liquid-pill text-textPrimary">
              {lesson.lesson_number} пара • {lesson.start_time}–{lesson.end_time}
            </span>

            <span
              className="text-[11px] font-bold px-2.5 py-0.5 rounded-full"
              style={
                isCssVar
                  ? {
                      backgroundColor: "rgba(184, 146, 255, 0.16)",
                      color: typeColor,
                      border: "1px solid var(--border-subtle)",
                    }
                  : {
                      backgroundColor: `${typeColor}22`,
                      color: typeColor,
                      border: `1px solid ${typeColor}45`,
                    }
              }
            >
              {typeLabel}
            </span>

            {lesson.is_changed && (
              <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/40 flex items-center gap-1">
                <AlertTriangle className="w-3 h-3" />
                {lesson.diff_details}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1">
            <button
              aria-label={lesson.note || lesson.deadline ? "Открыть заметку к паре" : "Добавить заметку к паре"}
              onClick={(e) => {
                e.stopPropagation();
                Haptics.light();
                onEditNote(lesson);
              }}
              className="liquid-pill px-2.5 py-1 rounded-full text-[11px] font-semibold flex items-center gap-1 hover:border-accent transition active:scale-95"
            >
              <StickyNote className="w-3 h-3 text-accent" />
              <span className="hidden sm:inline">
                {lesson.note || lesson.deadline ? "Заметка" : "+ Заметка"}
              </span>
            </button>

            <button
              onClick={async (e) => {
                e.stopPropagation();
                Haptics.light();
                const next = await SxApi.deleteLesson(lesson.id);
                onLessonsUpdated(next);
              }}
              title="Удалить пару"
              className="liquid-pill p-1.5 rounded-full text-textMuted hover:text-rose-400 transition active:scale-95"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <h3 className="text-sm sm:text-base font-extrabold text-textPrimary tracking-tight leading-snug">
          {lesson.subject}
        </h3>

        <div className="flex flex-wrap items-center gap-1.5 text-xs mt-2.5">
          <span className="liquid-pill px-2.5 py-1 rounded-full flex items-center gap-1.5 text-textPrimary font-semibold">
            <MapPin className="w-3.5 h-3.5" style={{ color: typeColor }} />
            <span>
              Ауд. {lesson.classroom}
              {lesson.building && lesson.building !== "ТГАСУ"
                ? ` • ${lesson.building}`
                : ""}
            </span>
          </span>
          <span className="liquid-pill px-2.5 py-1 rounded-full flex items-center gap-1.5 text-textMuted font-medium">
            <User className="w-3.5 h-3.5 text-accent" />
            <span className="text-textPrimary">{lesson.teacher}</span>
          </span>
        </div>

        {(lesson.note || lesson.deadline) && (
          <div className="mt-2.5 pt-2 border-t border-borderSubtle flex flex-wrap items-center justify-between gap-2 text-xs">
            {lesson.note && (
              <div className="text-textPrimary">
                <span className="text-accent font-bold">Заметка: </span>
                {lesson.note}
              </div>
            )}
            {lesson.deadline && (
              <span className="px-2.5 py-0.5 rounded-full bg-rose-500/20 border border-rose-500/40 text-rose-300 font-bold">
                Дедлайн: {lesson.deadline}
              </span>
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-3">
      {/* Компактная полоса недели + бейдж актуальности кэша */}
      <div className="liquid-glass rounded-card px-3 py-2.5 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
            <button
              onClick={() => {
                Haptics.light();
                setWeekOffset((w) => w - 1);
              }}
              className="liquid-pill p-1.5 rounded-full hover:border-accent text-textPrimary transition active:scale-90 shrink-0"
              title="На неделю назад"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>

            <span className="text-xs sm:text-sm font-extrabold text-textPrimary whitespace-nowrap">
              {weekInfo.rangeLabel}
            </span>

            <button
              onClick={() => {
                Haptics.light();
                setWeekOffset((w) => w + 1);
              }}
              className="liquid-pill p-1.5 rounded-full hover:border-accent text-textPrimary transition active:scale-90 shrink-0"
              title="На неделю вперёд"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>

            <span
              className={`px-2 py-0.5 rounded-full text-[10px] sm:text-[11px] font-extrabold border whitespace-nowrap ${
                weekInfo.isEven
                  ? "bg-purple-500/20 text-purple-200 border-purple-400/40"
                  : "bg-amber-500/20 text-amber-200 border-amber-400/40"
              }`}
            >
              {weekInfo.isEven ? "Чётная" : "Нечётная"} • {weekInfo.weekNum} нед.
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <label
              title="Импорт .ICS / .CSV"
              onClick={() => Haptics.light()}
              className="cursor-pointer liquid-pill p-1.5 sm:px-2.5 sm:py-1 rounded-full text-[11px] font-semibold flex items-center gap-1 hover:border-accent transition active:scale-95"
            >
              <Upload className="w-3.5 h-3.5 text-accent" />
              <span className="hidden md:inline">.ICS/.CSV</span>
              <UI.FilePicker
                accept=".ics,.csv"
                onChange={handleQuickFileImport}
                className="hidden"
              />
            </label>

            <button
              onClick={() => {
                Haptics.light();
                setShowAddModal(true);
              }}
              title="Добавить пару вручную"
              className="liquid-pill p-1.5 sm:px-2.5 sm:py-1 rounded-full text-[11px] font-semibold flex items-center gap-1 hover:border-accent transition active:scale-95"
            >
              <Plus className="w-3.5 h-3.5 text-accent" />
              <span className="hidden md:inline">Пара</span>
            </button>

            <button
              onClick={handleSync}
              disabled={syncing}
              title={cacheMeta.status_message}
              className="p-1.5 sm:px-3 sm:py-1 rounded-full bg-accent text-black text-[11px] font-extrabold flex items-center gap-1 hover:opacity-90 transition active:scale-95 shadow-sm"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncing ? "animate-spin" : ""}`} />
              <span className="hidden sm:inline">Обновить</span>
            </button>
          </div>
        </div>

        {/* Прошлая / Текущая / Будущая */}
        <UI.SegmentedControl label="Неделя" value={weekOffset} options={[
          { value: -1, label: "Прошлая" }, { value: 0, label: "Сегодня" }, { value: 1, label: "Будущая" },
        ]} onChange={(offset) => {
          Haptics.light();
          setSwipeDir(0);
          setWeekOffset(offset);
          if (offset === 0) {
            const now = new Date();
            setToday(toIsoDate(now));
            setSelectedDow(now.getDay() || 7);
          }
        }} />

        {cacheMeta.status_message && <details className="sx-disclosure text-xs">
          <summary>Сведения об обновлении</summary>
          <p>{cacheMeta.status_message}</p>
          {cacheMeta.last_sync_timestamp > 0 && <p>Последнее сохранение {new Date(cacheMeta.last_sync_timestamp * 1000).toLocaleString("ru")}</p>}
        </details>}
        {/* Бейдж актуальности кэша */}
        <div className="flex items-center justify-between gap-2 px-1 text-[11px]">
          <span
            className={`inline-flex items-center gap-1.5 font-semibold ${
              freshness.isOffline ? "text-amber-300" : "text-textMuted"
            }`}
          >
            {freshness.isOffline ? (
              <WifiOff className="w-3.5 h-3.5 shrink-0 text-amber-400" />
            ) : (
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-emerald-400" />
            )}
            <span aria-live="polite">{syncing ? "Обновление расписания" : syncError || freshness.label}</span>
          </span>
          <span className="text-[10px] text-textMuted/75 hidden sm:inline">
            Свайп влево/вправо для смены дня
          </span>
        </div>
      </div>

      {/* Дни недели */}
      <div className="grid grid-cols-7 gap-1.5 sm:gap-2">
        {weekInfo.daysWithDates.map((d) => {
          const isSelected = selectedDow === d.num;
          const isToday = d.iso === today;

          return (
            <button
              key={d.num}
              onClick={() => {
                Haptics.light();
                setSwipeDir(d.num > selectedDow ? 1 : -1);
                setSelectedDow(d.num);
              }}
              className={`py-2 px-1 sm:px-2.5 rounded-2xl transition active:scale-95 flex flex-col items-center justify-center border ${
                isSelected
                  ? "bg-accent text-black border-accent shadow-lg"
                  : "liquid-glass text-textPrimary border-borderSubtle hover:border-accent/50"
              }`}
            >
              <div className="text-[11px] sm:text-xs font-black tracking-wide flex items-center gap-1">
                <span className="sm:hidden">{d.short}</span>
                <span className="hidden sm:inline">{d.full}</span>
                {isToday && (
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      isSelected ? "bg-black" : "bg-accent"
                    }`}
                  />
                )}
              </div>
              <div
                className={`text-[10px] sm:text-[11px] font-mono mt-0.5 ${
                  isSelected ? "text-black/80 font-bold" : "text-textMuted"
                }`}
              >
                <span className="sm:hidden">{d.dayNum}</span>
                <span className="hidden sm:inline">{d.dayMonth}</span>
              </div>
            </button>
          );
        })}
      </div>

      {/* Область расписания с поддержкой горизонтальных свайпов */}
      <div className="min-h-[240px]">
        <motion.div
          key={`${activeDayObj.iso}-${weekOffset}`}
          initial={{ opacity: 0, x: swipeDir * 22 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
          className="space-y-2.5"
        >
          {groupedSlots.length === 0 ? (
            <div className="liquid-glass rounded-card p-8 text-center">
              <Calendar className="w-8 h-8 text-accent mx-auto mb-2 opacity-80" />
              <div className="text-sm sm:text-base font-extrabold">
                На {activeDayObj.full.toLowerCase()} ({activeDayObj.dayMonth}) пар нет
              </div>
              <div className="text-xs text-textMuted mt-1">
                Свободный день! Свайпни на соседний день или добавь пару вручную.
              </div>
            </div>
          ) : (
            groupedSlots.map(({ stackId, items, endTime }, idx) => {
              const nextSlot = groupedSlots[idx + 1];
              const gapMins = nextSlot
                ? parseTimeToMins(nextSlot.startTime) - parseTimeToMins(endTime)
                : 0;
              const breakInfo = gapMins > 0 ? formatBreakDuration(gapMins) : null;

              let cardNode: React.ReactNode;
              if (items.length === 1) {
                cardNode = renderSingleLessonCard(items[0]);
              } else {
                const first = items[0];
                const isExpanded = !!expandedStacks[stackId];
                const { color: typeColor, label: typeLabel } = getLessonStyle(first.lesson_type);
                const isCssVar = typeColor.startsWith("var(");

                const baseTitles = Array.from(
                  new Set(items.map((it) => stripSubgroupSuffix(it.subject)))
                );
                const stackTitle =
                  baseTitles.length === 1
                    ? baseTitles[0]
                    : `${baseTitles[0]} и ещё ${items.length - 1}`;

                const hasAnyNote = items.some((it) => it.note || it.deadline);
                const hasAnyChange = items.some((it) => it.is_changed);

                cardNode = (
                  <div
                    className={`relative transition-all duration-200 ${
                      isExpanded ? "" : "pb-3"
                    }`}
                  >
                    {!isExpanded && (
                      <>
                        <div
                          aria-hidden="true"
                          className="pointer-events-none absolute bottom-0 inset-x-5 h-7 rounded-card liquid-glass opacity-45"
                          style={{ borderLeft: `4px solid ${typeColor}` }}
                        />
                        <div
                          aria-hidden="true"
                          className="pointer-events-none absolute bottom-1.5 inset-x-2.5 h-8 rounded-card liquid-glass opacity-75"
                          style={{ borderLeft: `4px solid ${typeColor}` }}
                        />
                      </>
                    )}

                    <div
                      role="button"
                      tabIndex={0}
                      onClick={() => toggleStack(stackId)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          toggleStack(stackId);
                        }
                      }}
                      className="relative z-10 liquid-glass rounded-card p-4 cursor-pointer select-none transition-colors duration-200 hover:border-accent/60 active:scale-[0.99]"
                      style={{
                        borderLeft: `5px solid ${typeColor}`,
                      }}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-xs font-mono font-extrabold px-2.5 py-0.5 rounded-full liquid-pill text-textPrimary">
                            {first.lesson_number} пара • {first.start_time}–{first.end_time}
                          </span>

                          <span
                            className="text-[11px] font-bold px-2.5 py-0.5 rounded-full"
                            style={
                              isCssVar
                                ? {
                                    backgroundColor: "rgba(184, 146, 255, 0.16)",
                                    color: typeColor,
                                    border: "1px solid var(--border-subtle)",
                                  }
                                : {
                                    backgroundColor: `${typeColor}22`,
                                    color: typeColor,
                                    border: `1px solid ${typeColor}45`,
                                  }
                            }
                          >
                            {typeLabel}
                          </span>

                          <span className="text-[11px] font-extrabold px-2.5 py-0.5 rounded-full bg-accent/20 text-accent border border-accent/40 flex items-center gap-1">
                            <Layers className="w-3 h-3" />
                            Стопка • {items.length}
                          </span>

                          {hasAnyNote && (
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-purple-500/20 text-purple-200 border border-purple-400/40 flex items-center gap-1">
                              <StickyNote className="w-3 h-3" />
                            </span>
                          )}

                          {hasAnyChange && (
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/40 flex items-center gap-1">
                              <AlertTriangle className="w-3 h-3" />
                            </span>
                          )}
                        </div>

                        <div className="liquid-pill px-2.5 py-1 rounded-full text-[11px] font-bold text-accent flex items-center gap-1">
                          <span>{isExpanded ? "Свернуть" : "Открыть"}</span>
                          <ChevronDown
                            className={`w-3.5 h-3.5 transition-transform duration-300 ${
                              isExpanded ? "rotate-180" : ""
                            }`}
                          />
                        </div>
                      </div>

                      <h3 className="text-sm sm:text-base font-extrabold text-textPrimary tracking-tight leading-snug">
                        {stackTitle}
                      </h3>

                      {!isExpanded && (
                        <div className="flex flex-wrap items-center gap-1.5 mt-2.5">
                          {items.map((sub) => {
                            const subMatch = sub.subject.match(/\((подгр\.\s*[^)]+)\)/i);
                            const shortTag = subMatch ? subMatch[1] : sub.classroom;
                            return (
                              <span
                                key={sub.id}
                                className="liquid-pill px-2.5 py-0.5 rounded-full text-[11px] text-textMuted flex items-center gap-1.5"
                              >
                                <span
                                  className="w-1.5 h-1.5 rounded-full shrink-0"
                                  style={{ backgroundColor: typeColor }}
                                />
                                <span className="text-textPrimary font-bold">{shortTag}</span>
                                <span className="opacity-75">• {sub.teacher}</span>
                              </span>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    <div className="sx-stack-grid" data-open={isExpanded ? "true" : "false"}>
                      <div className="sx-stack-inner">
                        <div className="sx-stack-content mt-2 pl-2.5 sm:pl-4 border-l-2 border-accent/35 space-y-2 pb-0.5">
                          {items.map((subLesson) => renderSingleLessonCard(subLesson, true))}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              }

              return (
                <React.Fragment key={stackId}>
                  <div className="sx-timeline-row"><span aria-hidden="true" className="sx-timeline-dot" />{cardNode}</div>
                  {breakInfo && (
                    <div className="sx-timeline-break flex items-center gap-2 px-2 py-1 select-none">
                      <div className="flex-1 h-[1px] bg-borderSubtle" />
                      <span
                        className={`inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full text-[11px] font-bold border ${
                          breakInfo.isWindow
                            ? "bg-amber-500/15 text-amber-300 border-amber-400/35"
                            : "liquid-pill text-textMuted"
                        }`}
                      >
                        {breakInfo.isWindow ? (
                          <Coffee className="w-3 h-3 text-amber-400" />
                        ) : (
                          <Clock className="w-3 h-3 text-accent" />
                        )}
                        {breakInfo.label}
                      </span>
                      <div className="flex-1 h-[1px] bg-borderSubtle" />
                    </div>
                  )}
                </React.Fragment>
              );
            })
          )}
        </motion.div>
      </div>

      {/* Модальное окно добавления пары (120/200 Гц пружина) */}
      <AnimatePresence>
        {showAddModal && (
          <SpringModal
            key="add-lesson-modal"
            origin="center"
            maxWidthClass="max-w-md"
            onClose={() => {
              Haptics.light();
              setShowAddModal(false);
            }}
          >
            <div className="liquid-glass rounded-card p-5 w-full space-y-3 shadow-2xl">
              <h4 className="font-extrabold text-sm sm:text-base">
                Добавить пару на {activeDayObj.full} ({activeDayObj.dayMonth})
              </h4>
              <input
                value={newSubject}
                onChange={(e) => setNewSubject(e.target.value)}
                placeholder="Название предмета"
                className="w-full bg-bgSecondary border border-borderSubtle rounded-2xl px-3.5 py-2.5 text-xs"
              />
              <div className="grid grid-cols-3 gap-2">
                <input
                  value={newStart}
                  onChange={(e) => setNewStart(e.target.value)}
                  placeholder="08:30"
                  className="bg-bgSecondary border border-borderSubtle rounded-2xl p-2.5 text-xs"
                />
                <input
                  value={newEnd}
                  onChange={(e) => setNewEnd(e.target.value)}
                  placeholder="10:05"
                  className="bg-bgSecondary border border-borderSubtle rounded-2xl p-2.5 text-xs"
                />
                <UI.Select
                  value={newType}
                  onChange={(e) => setNewType(e.target.value)}
                  className="bg-bgSecondary border border-borderSubtle rounded-2xl p-2.5 text-xs"
                >
                  <option value="lecture">Лекция</option>
                  <option value="practice">Практика</option>
                  <option value="lab">Лаба</option>
                  <option value="exam">Экзамен</option>
                </UI.Select>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <input
                  value={newRoom}
                  onChange={(e) => setNewRoom(e.target.value)}
                  placeholder="Аудитория"
                  className="bg-bgSecondary border border-borderSubtle rounded-2xl p-2.5 text-xs"
                />
                <input
                  value={newBuilding}
                  onChange={(e) => setNewBuilding(e.target.value)}
                  placeholder="Корпус"
                  className="bg-bgSecondary border border-borderSubtle rounded-2xl p-2.5 text-xs"
                />
                <input
                  value={newTeacher}
                  onChange={(e) => setNewTeacher(e.target.value)}
                  placeholder="Преподаватель"
                  className="bg-bgSecondary border border-borderSubtle rounded-2xl p-2.5 text-xs"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  onClick={() => {
                    Haptics.light();
                    setShowAddModal(false);
                  }}
                  className="liquid-pill px-4 py-2 rounded-full text-xs font-semibold active:scale-95 transition"
                >
                  Отмена
                </button>
                <button
                  onClick={handleAddManualLesson}
                  className="px-5 py-2 rounded-full bg-accent text-black text-xs font-extrabold active:scale-95 transition"
                >
                  Добавить
                </button>
              </div>
            </div>
          </SpringModal>
        )}
      </AnimatePresence>
    </div>
  );
};
