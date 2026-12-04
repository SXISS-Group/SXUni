import React from "react";
import {
  ShieldCheck,
  Database,
  Sparkles,
  Trash2,
  Globe,
  Bell,
  CloudSun,
  LayoutGrid,
  Calendar,
  X,
  CheckCircle2,
} from "lucide-react";
import { Haptics } from "../lib/haptics";
import { SpringModal } from "./SpringModal";

interface Props {
  onClose: () => void;
}

export const PrivacyPolicyModal: React.FC<Props> = ({ onClose }) => {
  return (
    <SpringModal
      origin="center"
      zIndexClass="z-[60]"
      maxWidthClass="max-w-2xl"
      onClose={() => {
        Haptics.light();
        onClose();
      }}
    >
      <div className="liquid-glass rounded-card w-full max-h-[88vh] flex flex-col overflow-hidden border border-accent/35 shadow-2xl">
        <div className="px-5 sm:px-6 py-4 border-b border-borderSubtle flex items-center justify-between bg-bgSecondary/85">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-accent/20 border border-accent/40 flex items-center justify-center text-accent shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-black tracking-tight text-textPrimary">
                Политика конфиденциальности SXUni
              </h3>
              <p className="text-[11px] text-textMuted">
                SX-Group (SX / SXISS) • Редакция v4.0 • Без мелкого шрифта и слежки
              </p>
            </div>
          </div>

          <button
            onClick={() => {
              Haptics.light();
              onClose();
            }}
            className="liquid-pill p-2 rounded-full text-textMuted hover:text-textPrimary active:scale-90 transition"
            title="Закрыть"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 sm:p-6 overflow-y-auto overscroll-contain space-y-3.5 text-xs sm:text-sm leading-relaxed text-textMuted">
          <div className="liquid-pill rounded-2xl p-4 border border-accent/25 text-textPrimary">
            <span className="font-extrabold text-accent">Коротко и честно: </span>
            команда <span className="font-bold">SX-Group (SX / SXISS)</span>{" "}
            создала SXUni как инструмент, который уважает твоё время и приватность.
            Мы не собираем досье, не продаём данные рекламодателям и не привязываем
            расписание к облачным аккаунтам. Твои данные принадлежат только тебе.
          </div>

          <div className="grid gap-3">
            <div className="liquid-pill rounded-2xl p-4 space-y-1.5">
              <div className="flex items-center gap-2 font-extrabold text-textPrimary">
                <Database className="w-4 h-4 text-accent shrink-0" />
                <span>1. Принцип Local-First — всё хранится у тебя</span>
              </div>
              <p className="text-xs leading-relaxed">
                Профиль, вуз, номер группы, кэш расписания, заметки к парам,
                дедлайны и пресеты тем хранятся в SQLite. Приложение использует
                локальный снимок для быстрого запуска, а Android хранит отдельный
                снимок для виджетов и напоминаний.
              </p>
            </div>

            <div className="liquid-pill rounded-2xl p-4 space-y-1.5">
              <div className="flex items-center gap-2 font-extrabold text-textPrimary">
                <Globe className="w-4 h-4 text-accent shrink-0" />
                <span>2. Прямые запросы к порталам вузов</span>
              </div>
              <p className="text-xs leading-relaxed">
                Для обновления сетки пар приложение напрямую обращается к открытым
                страницам твоего учебного заведения и кэширует расписание для
                мгновенной работы без интернета.
              </p>
            </div>

            <div className="liquid-pill rounded-2xl p-4 space-y-1.5">
              <div className="flex items-center gap-2 font-extrabold text-textPrimary">
                <Bell className="w-4 h-4 text-accent shrink-0" />
                <span>3. Локальные уведомления и Live Alerts (Динамический остров)</span>
              </div>
              <p className="text-xs leading-relaxed">
                Напоминания о парах и живой таймер в шторке / Live Alerts работают
                исключительно локально на устройстве через системный AlarmManager и
                NotificationManager без push-серверов и отправки данных наружу.
              </p>
            </div>

            <div className="liquid-pill rounded-2xl p-4 space-y-1.5">
              <div className="flex items-center gap-2 font-extrabold text-textPrimary">
                <CloudSun className="w-4 h-4 text-sky-400 shrink-0" />
                <span>4. Погодный модуль (Open-Meteo)</span>
              </div>
              <p className="text-xs leading-relaxed">
                При выборе города в открытый погодный API (Open-Meteo) передаётся
                только название города и координаты — строго для прогноза, без
                привязки к профилю или устройству.
              </p>
            </div>

            <div className="liquid-pill rounded-2xl p-4 space-y-1.5">
              <div className="flex items-center gap-2 font-extrabold text-textPrimary">
                <Calendar className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>5. Доступ ИИ к календарю (±1 месяц, опционально)</span>
              </div>
              <p className="text-xs leading-relaxed">
                Только при включённом тумблере и твоём разрешении приложение читает
                события календаря в окне 1 месяц назад и вперёд, чтобы ИИ учитывал
                встречи и планы. При облачном запросе часть событий передаётся
                выбранному тобой провайдеру.
              </p>
            </div>

            <div className="liquid-pill rounded-2xl p-4 space-y-1.5">
              <div className="flex items-center gap-2 font-extrabold text-textPrimary">
                <LayoutGrid className="w-4 h-4 text-accent shrink-0" />
                <span>6. Виджеты рабочего стола Android</span>
              </div>
              <p className="text-xs leading-relaxed">
                Виджеты («Следующая пара», «Сводка от Арии», «День и таймер»)
                читают данные строго из локального кэша приложения.
              </p>
            </div>

            <div className="liquid-pill rounded-2xl p-4 space-y-1.5">
              <div className="flex items-center gap-2 font-extrabold text-textPrimary">
                <Sparkles className="w-4 h-4 text-accent shrink-0" />
                <span>7. ИИ-ассистент и P2P Wi-Fi синхронизация</span>
              </div>
              <p className="text-xs leading-relaxed">
                Запрос к выбранному ИИ-провайдеру может включать сообщения,
                расписание, заметки, сроки, погоду и, при включённом доступе,
                календарь. API-ключ используется для авторизации у этого провайдера.
                В копию .sxuni и Wi-Fi обмен ключ и ссылка ICS не включаются.
                Входящий обмен открывается вручную. Передача идёт по TLS после сверки сертификата через доверенный канал.
              </p>
            </div>

            <div className="liquid-pill rounded-2xl p-4 space-y-1.5">
              <div className="flex items-center gap-2 font-extrabold text-textPrimary">
                <Trash2 className="w-4 h-4 text-rose-400 shrink-0" />
                <span>8. Полный контроль</span>
              </div>
              <p className="text-xs leading-relaxed">
                В любой момент можно выгрузить бэкап <span className="font-mono text-textPrimary">.sxuni</span> или
                полностью стереть базу через кнопку <span className="font-bold text-textPrimary">«Полный сброс»</span>.
              </p>
            </div>
          </div>

          <div className="pt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-textMuted border-t border-borderSubtle">
            <span>Разработка и поддержка: SX-Group (SX / SXISS)</span>
            <span>Версия продукта: SXUni 4.0</span>
          </div>
        </div>

        <div className="px-5 sm:px-6 py-3.5 border-t border-borderSubtle bg-bgSecondary/85 flex justify-end">
          <button
            onClick={() => {
              Haptics.light();
              onClose();
            }}
            className="px-6 py-2 rounded-full bg-accent text-black text-xs font-extrabold flex items-center gap-1.5 hover:opacity-90 transition shadow-md active:scale-95"
          >
            <CheckCircle2 className="w-4 h-4" />
            Всё понятно, супер
          </button>
        </div>
      </div>
    </SpringModal>
  );
};
