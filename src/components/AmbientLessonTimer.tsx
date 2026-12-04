import { TSUAB_CANCELLATION } from "../lib/scheduleStatus";
import React, { useEffect, useMemo, useState } from "react";
import { MapPin, User } from "lucide-react";
import { Lesson } from "../types";

interface Props {
  lessons: Lesson[];
  groupName: string;
}

const TYPES: Record<string, string> = { lecture: "Лекция", practice: "Практика", lab: "Лабораторная", exam: "Экзамен / зачёт" };

function parseDateTime(dateStr: string, timeStr: string): Date {
  const [y, m, d] = dateStr.split("-").map(Number);
  const [hh, mm] = timeStr.split(":").map(Number);
  return new Date(y, (m || 1) - 1, d || 1, hh || 0, mm || 0, 0, 0);
}

function formatHMS(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  return [h, m, s].map((v) => String(v).padStart(2, "0")).join(":");
}

export const AmbientLessonTimer: React.FC<Props> = ({ lessons, groupName }) => {
  const [now, setNow] = useState<Date>(() => new Date());

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const timerState = useMemo(() => {
    let activeLesson: Lesson | null = null;
    let activeStart = new Date();
    let activeEnd = new Date();

    let nextLesson: Lesson | null = null;
    let nextStart = new Date(8640000000000000);

    for (const item of lessons) {
      if (item.diff_details === TSUAB_CANCELLATION || item.group_name !== groupName) continue;
      const st = parseDateTime(item.date, item.start_time);
      const et = parseDateTime(item.date, item.end_time);

      if (now >= st && now < et) {
        activeLesson = item;
        activeStart = st;
        activeEnd = et;
        break;
      }

      if (st > now && st < nextStart) {
        nextStart = st;
        nextLesson = item;
      }
    }

    if (activeLesson) {
      const totalSec = (activeEnd.getTime() - activeStart.getTime()) / 1000;
      const elapsedSec = (now.getTime() - activeStart.getTime()) / 1000;
      const remainSec = Math.max(0, (activeEnd.getTime() - now.getTime()) / 1000);
      const progress = Math.min(100, Math.max(0, (elapsedSec / Math.max(1, totalSec)) * 100));

      return {
        mode: "active" as const,
        lesson: activeLesson,
        remainSec,
        progress,
        isUrgent: remainSec <= 300,
      };
    }

    if (nextLesson) {
      const remainSec = Math.max(0, (nextStart.getTime() - now.getTime()) / 1000);
      return {
        mode: "upcoming" as const,
        lesson: nextLesson,
        remainSec,
        progress: 0,
        isUrgent: remainSec <= 300,
      };
    }

    return {
      mode: "idle" as const,
      lesson: null,
      remainSec: 0,
      progress: 0,
      isUrgent: false,
    };
  }, [lessons, groupName, now]);

  const lesson = timerState.lesson;
  if (!lesson) return null;
  const active = timerState.mode === "active";
  const progress = Math.max(0, Math.min(100, timerState.progress));
  return (
    <section className="sx-surface sx-current-lesson" aria-label="Ближайшее занятие">
      <div className="sx-current-content">
        <div className="flex items-center flex-wrap gap-2 text-xs text-textMuted">
          <span className="sx-current-status">{active ? "Сейчас" : "Следующая"}</span>
          <span>{TYPES[lesson.lesson_type] || lesson.lesson_type} · {lesson.lesson_number} пара</span>
        </div>
        <h2>{lesson.subject}</h2>
        {(lesson.classroom || lesson.building) && <p><MapPin size={16} aria-hidden="true" />
          <span>{[lesson.classroom, lesson.building].filter(Boolean).join(" · ")}</span></p>}
        {lesson.teacher && <p><User size={16} aria-hidden="true" /><span>{lesson.teacher}</span></p>}
        <p className="sx-current-time">{lesson.start_time}–{lesson.end_time}</p>
      </div>
      <div className="sx-countdown">
        <svg viewBox="0 0 100 100" aria-hidden="true">
          <circle className="sx-countdown-track" cx="50" cy="50" r="44" />
          <circle className="sx-countdown-progress" cx="50" cy="50" r="44" pathLength="100"
            strokeDasharray={progress + " 100"} transform="rotate(-90 50 50)" />
        </svg>
        <div><small>{active ? "до конца" : "до начала"}</small><strong>{formatHMS(timerState.remainSec)}</strong></div>
      </div>
    </section>
  );
};
