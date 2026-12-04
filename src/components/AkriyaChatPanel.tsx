import { Motion, UI } from "@sx-group/design-system";
import React, { useState, useRef, useEffect } from "react";
import {
  Sparkles,
  Send,
  Plus,
  Trash2,
  Zap,
  Coffee,
  AlertCircle,
  BookOpen,
  MessageSquarePlus,
  ListChecks,
  History,
  X,
  CloudSun,
  Calendar,
  Copy,
  Check,
  Pencil,
} from "lucide-react";
import { AiChatMessage, AiPreset, UserProfile } from "../types";
import { SxApi } from "../lib/api";
import {
  hasAndroidCalendarBridge,
  hasAndroidCalendarPermission,
  readAndroidCalendarEvents,
} from "../lib/calendar";
import { Haptics } from "../lib/haptics";
import { SpringModal } from "./SpringModal";
import { MarkdownMessage } from "./MarkdownMessage";

interface Props {
  profile: UserProfile;
  avatarUrl: string;
  onProfileUpdate: (next: UserProfile) => void;
  onAssistantSummary?: (snippet: string) => void;
}

const DEFAULT_PRESETS = [
  {
    id: "summary",
    title: "Выжимка дня",
    icon: "zap",
    prompt:
      "Сделай выжимку моего расписания на сегодня: во сколько вставать, сколько пар, аудитории, учти события календаря и погоду, если они подключены.",
  },
  {
    id: "calendar",
    title: "Календарь",
    icon: "calendar",
    prompt:
      "Посмотри мои события из календаря на ближайшую неделю и проверь, нет ли накладок с парами.",
  },
  {
    id: "windows",
    title: "Окна",
    icon: "coffee",
    prompt:
      "Найди все окна и перерывы между парами на сегодня: как их лучше провести?",
  },
  {
    id: "weather",
    title: "Погода",
    icon: "weather",
    prompt: "Какая сейчас погода и как лучше одеться на пары сегодня и завтра?",
  },
  {
    id: "deadlines",
    title: "Дедлайны",
    icon: "alert",
    prompt:
      "Проверь все мои заметки и дедлайны по парам: сделай чёткую сводку по лабам и хвостам.",
  },
  {
    id: "study",
    title: "Шпора",
    icon: "book",
    prompt:
      "Посмотри, какая у меня сейчас или следующая пара, и сделай быструю шпору с ключевыми понятиями.",
  },
];

export const AkriyaChatPanel: React.FC<Props> = ({
  profile,
  avatarUrl,
  onProfileUpdate,
  onAssistantSummary,
}) => {
  const greeting = (): AiChatMessage[] => [{
    role: "assistant", content: "Привет! Выбери быстрый запрос или напиши свой.",
  }];
  const contextOptions = [
    ["schedule", "Расписание"], ["notes", "Заметки"], ["deadlines", "Дедлайны"],
    ["weather", "Погода"], ["calendar", "Календарь"],
  ] as const;
  const [context, setContext] = useState<Record<string, boolean>>({});
  const [partial, setPartial] = useState("");
  const activeRequest = useRef<string | null>(null);
  const [messages, setMessages] = useState<AiChatMessage[]>(greeting);
  const [threads, setThreads] = useState<import("../types").ChatThread[]>([]);
  const [threadId, setThreadId] = useState<string>(() => crypto.randomUUID());
  const [historyStatus, setHistoryStatus] = useState("");

  const composer = useRef<HTMLTextAreaElement>(null);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [showAddPreset, setShowAddPreset] = useState(false);
  const [presetId, setPresetId] = useState<string | null>(null);
  const [confirmDeleteChat, setConfirmDeleteChat] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  const [historyQuery, setHistoryQuery] = useState("");
  const [rename, setRename] = useState("");
  const [showAvatar, setShowAvatar] = useState(false);
  const [presetTitle, setPresetTitle] = useState("");
  const [presetPrompt, setPresetPrompt] = useState("");
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, loading]);

  useEffect(() => {
    let active = true;
    SxApi.listChatThreads().then((items) => {
      if (!active) return;
      setThreads(items);
      if (items[0]) { setThreadId(items[0].id); setMessages(items[0].messages); }
    }).catch((error) => { if (active) setHistoryStatus(String(error)); });
    return () => { active = false; };
  }, []);

  const persist = async (id: string, items: AiChatMessage[]) => {
    try {
      await SxApi.saveChatThread({ id, messages: items });
      setThreads((previous) => [{ ...previous.find((thread) => thread.id === id), id, messages: items }, ...previous.filter((thread) => thread.id !== id)]);
    } catch (error) {
      setHistoryStatus(String(error));
    }
  };

  const startThread = () => {
    setThreadId(crypto.randomUUID());
    setMessages(greeting());
    setInput("");
  };

  const sendMessage = async (textToSend: string, fromPreset = false, previous = messages) => {
    const clean = textToSend.trim();
    if (!clean || activeRequest.current) return;
    const requestId = crypto.randomUUID();
    activeRequest.current = requestId;

    if (fromPreset) {
      Haptics.light();
    } else {
      Haptics.medium();
    }

    const nextHistory: AiChatMessage[] = [
      ...previous,
      { role: "user", content: clean },
    ];
    setMessages(nextHistory);
    setInput("");
    setPartial("");
    setLoading(true);
    try {
      const freshCalendar =
        context.calendar && profile.ai_calendar_enabled &&
        hasAndroidCalendarBridge() &&
        hasAndroidCalendarPermission()
          ? readAndroidCalendarEvents()
          : undefined;

      const pending = SxApi.askAkriya(
        previous[0]?.role === "assistant" ? previous.slice(1) : previous,
        clean, context, requestId, (text) => {
          if (activeRequest.current === requestId) setPartial((answer) => answer + text);
        }, freshCalendar,
      );
      const saved = persist(threadId, nextHistory);
      const reply = await pending;
      await saved;
      if (activeRequest.current !== requestId) return;
      const completed: AiChatMessage[] = [...nextHistory, { role: "assistant", content: reply }];
      setMessages(completed);
      await persist(threadId, completed);
      if (onAssistantSummary && reply && !reply.startsWith("⚠️")) {
        const plain = reply
          .replace(/[*_`>#-]/g, " ")
          .replace(/\s+/g, " ")
          .trim()
          .slice(0, 110);
        if (plain) onAssistantSummary(plain);
      }
    } catch (err) {
      if (activeRequest.current !== requestId) return;
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content: `⚠️ Ошибка при запросе:\n> ${String(err)}`,
        },
      ]);
    } finally {
      if (activeRequest.current === requestId) {
        activeRequest.current = null;
        setLoading(false);
      }
    }
  };

  const handleAddCustomPreset = async () => {
    if (!presetTitle.trim() || !presetPrompt.trim()) return;
    Haptics.medium();
    const newPreset: AiPreset = {
      id: presetId ?? `custom-${crypto.randomUUID()}`,
      title: presetTitle.trim(),
      prompt: presetPrompt.trim(),
    };
    const updatedProfile: UserProfile = {
      ...profile,
      custom_presets: presetId
        ? (profile.custom_presets || []).map((item) => item.id === presetId ? newPreset : item)
        : [...(profile.custom_presets || []), newPreset],
      updated_at: Math.floor(Date.now() / 1000),
    };
    try { await SxApi.saveProfile(updatedProfile, false); } catch (error) { setHistoryStatus(String(error)); return; }
    onProfileUpdate(updatedProfile);
    setPresetTitle("");
    setPresetPrompt("");
    setShowAddPreset(false);
  };

  const handleRemoveCustomPreset = async (id: string) => {
    Haptics.light();
    const updatedProfile: UserProfile = {
      ...profile,
      custom_presets: (profile.custom_presets || []).filter((p) => p.id !== id),
      updated_at: Math.floor(Date.now() / 1000),
    };
    try { await SxApi.saveProfile(updatedProfile, false); } catch (error) { setHistoryStatus(String(error)); return; }
    onProfileUpdate(updatedProfile);
  };

  return (
    <div className="sx-chat-shell flex flex-col h-full overflow-hidden">
      {/* Шапка чата */}
      <div className="px-3.5 py-2.5 border-b border-borderSubtle flex items-center justify-between gap-2 bg-bgSecondary/85">
        <div className="flex items-center gap-2.5 min-w-0">
          <button type="button" className="shrink-0 rounded-full" aria-label="Увеличить аватар Арии" onClick={() => setShowAvatar(true)}>
            <img src={avatarUrl} alt="" className="w-9 h-9 rounded-full object-cover" />
          </button>
          <div className="min-w-0">
            <h1 className="text-sm font-bold">Ария</h1>
            <p className="text-xs text-textMuted truncate" title={profile.ai_model}>
              {profile.ai_api_key || ["ollama", "lmstudio"].includes(profile.ai_provider)
                ? [profile.ai_provider, profile.ai_model].filter(Boolean).join(" · ") : "Локальный режим"}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button type="button" className="sx-icon-action" aria-label="История чатов" onClick={() => setShowHistory(true)}><History size={17} /></button>
          <button
            onClick={() => {
              Haptics.light();
              setPresetId(null);
              setPresetTitle("");
              setPresetPrompt("");
              setShowAddPreset(true);
            }}
            title="Шаблоны запросов" aria-label="Шаблоны запросов"
            className="liquid-pill p-1.5 rounded-full text-accent hover:border-accent transition active:scale-90"
          >
            <ListChecks className="w-4 h-4" />
          </button>
          <button
            onClick={() => {
              Haptics.light();
              if (!loading) startThread();
            }}
            title="Новый чат"
            className="liquid-pill p-1.5 rounded-full text-textMuted hover:text-textPrimary transition active:scale-90"
          >
            <MessageSquarePlus className="w-4 h-4" />
          </button>
        </div>
      </div>

      {showAvatar && <SpringModal maxWidthClass="max-w-md" onClose={() => setShowAvatar(false)}>
        <div className="sx-surface sx-overlay-surface p-3">
          <button type="button" className="sx-icon-action mb-2" aria-label="Закрыть аватар" onClick={() => setShowAvatar(false)}><X size={17} /></button>
          <img src={avatarUrl} alt="Ария" className="w-full max-h-[72dvh] object-contain" />
        </div>
      </SpringModal>}
      {showHistory && <SpringModal maxWidthClass="max-w-lg" onClose={() => setShowHistory(false)}>
        <section className="sx-surface sx-overlay-surface p-4 space-y-3 max-h-[78dvh] overflow-y-auto" aria-label="История чатов">
          <header className="flex justify-between items-center"><h2 className="font-bold">История чатов</h2>
            <button type="button" className="sx-icon-action" aria-label="Закрыть историю" onClick={() => setShowHistory(false)}><X size={17} /></button></header>
          <input className="sx-field block w-full" aria-label="Поиск по чатам" value={historyQuery}
            placeholder="Найти чат" onChange={(event) => setHistoryQuery(event.target.value)} />
          <ul className="space-y-1">
            {threads.filter((thread) => [thread.title, ...thread.messages.map((message) => message.content)].some((value) =>
              value?.toLocaleLowerCase("ru").includes(historyQuery.trim().toLocaleLowerCase("ru")))).map((thread) => (
              <li key={thread.id}><button type="button" aria-pressed={thread.id === threadId}
                className="sx-action w-full text-left break-all" disabled={loading} onClick={() => {
                  setThreadId(thread.id); setMessages(thread.messages); setRename(""); setShowHistory(false);
                }}>{thread.title || thread.messages.find((message) => message.role === "user")?.content.slice(0, 70) || "Диалог"}</button></li>
            ))}
          </ul>
          {threads.some((thread) => thread.id === threadId) && <div className="flex flex-wrap gap-2">
            <input aria-label="Новое название чата" className="sx-field flex-1 min-w-0" maxLength={100} value={rename}
              placeholder="Название активного чата" onChange={(event) => setRename(event.target.value)} />
            <button type="button" className="sx-action" disabled={loading || !rename.trim()} onClick={async () => {
              const thread = threads.find((item) => item.id === threadId);
              if (!thread) return;
              const next = { ...thread, title: rename.trim() };
              try {
                await SxApi.saveChatThread(next);
                setThreads((items) => items.map((item) => item.id === next.id ? next : item));
                setRename("");
              } catch (error) { setHistoryStatus(String(error)); }
            }}>Переименовать</button>
            <button type="button" className="sx-action" disabled={loading} onClick={() => setConfirmDeleteChat(true)}>Удалить чат</button>
          </div>}
      <button type="button" className="sx-action self-start mx-3 my-1" disabled={loading} onClick={async () => {
        try {
          const savedThreads = await SxApi.listChatThreads();
          const url = URL.createObjectURL(new Blob([JSON.stringify({ version: 1, threads: savedThreads }, null, 2)],
            { type: "application/json" }));
          const link = document.createElement("a");
          link.href = url;
          link.download = "sxuni-aria-history.json";
          link.click();
          window.setTimeout(() => URL.revokeObjectURL(url), 1000);
        } catch (error) { setHistoryStatus(String(error)); }
      }}>Экспорт истории</button>
        </section>
      </SpringModal>}
      {confirmDeleteChat && <UI.ConfirmDialog title="Удалить чат?" onClose={() => setConfirmDeleteChat(false)} actions={[
        { label: "Отмена", run: () => setConfirmDeleteChat(false) },
        { label: "Удалить", run: async () => {
          try {
            await SxApi.deleteChatThread(threadId);
            setThreads((items) => items.filter((item) => item.id !== threadId));
            setConfirmDeleteChat(false);
            startThread();
          } catch (error) { setHistoryStatus(String(error)); }
        } },
      ]} />}
      {historyStatus && <p role="status" className="px-3 py-1 text-xs">{historyStatus}</p>}
      <details className="sx-disclosure px-3 py-2 text-xs text-textMuted">
        <summary>Доступ к данным</summary>
        <p className="my-1">Подключённый провайдер получит сообщения диалога и отмеченные данные.</p>
        <div className="flex flex-wrap gap-3">
          {contextOptions.map(([id, label]) => (
            <label key={id} className="flex items-center gap-1">
              <UI.Checkbox checked={Boolean(context[id])}
                disabled={loading || id === "calendar" && !profile.ai_calendar_enabled}
                onChange={(event) => setContext({ ...context, [id]: event.target.checked })} />
              {label}
            </label>
          ))}
        </div>
      </details>
      {showAddPreset && (
        <SpringModal onClose={() => setShowAddPreset(false)} maxWidthClass="max-w-md">
        <section className="sx-surface sx-overlay-surface p-4 space-y-3" aria-label="Шаблоны запросов">
          <h2 className="font-bold">{presetId ? "Редактировать шаблон" : "Создать шаблон"}</h2>
          <input
            value={presetTitle}
            onChange={(e) => setPresetTitle(e.target.value)}
            placeholder="Название кнопки пресета"
            className="w-full bg-bgCard border border-borderSubtle rounded-xl px-3 py-1.5 text-xs"
          />
          <textarea
            rows={2}
            value={presetPrompt}
            onChange={(e) => setPresetPrompt(e.target.value)}
            placeholder="Промпт для Арии..."
            className="w-full bg-bgCard border border-borderSubtle rounded-xl p-2 text-xs"
          />
          <div className="flex justify-end gap-2">
            <button
              onClick={() => {
                Haptics.light();
                setShowAddPreset(false);
              }}
              className="px-3 py-1 rounded-full liquid-pill text-xs"
            >
              Отмена
            </button>
            <button
              onClick={handleAddCustomPreset}
              className="px-3.5 py-1 rounded-full bg-accent text-black text-xs font-bold"
            >
              Сохранить
            </button>
          </div>
        </section>
        </SpringModal>
      )}

      {/* Быстрые пресеты */}
      <div className="px-2.5 py-2 border-b border-borderSubtle flex items-center gap-1.5 overflow-x-auto shrink-0">
        {DEFAULT_PRESETS.map((p) => (
          <button
            key={p.id}
            onClick={() => { setInput(p.prompt); composer.current?.focus(); }}
            disabled={loading}
            className="liquid-pill px-2.5 py-1 rounded-full hover:border-accent text-[11px] font-bold whitespace-nowrap flex items-center gap-1 transition active:scale-95 shrink-0"
          >
            {p.icon === "zap" && <Zap className="w-3 h-3 text-accent" />}
            {p.icon === "calendar" && <Calendar className="w-3 h-3 text-emerald-400" />}
            {p.icon === "coffee" && <Coffee className="w-3 h-3 text-amber-400" />}
            {p.icon === "weather" && <CloudSun className="w-3 h-3 text-sky-400" />}
            {p.icon === "alert" && <AlertCircle className="w-3 h-3 text-rose-400" />}
            {p.icon === "book" && <BookOpen className="w-3 h-3 text-purple-300" />}
            {p.title}
          </button>
        ))}

        {(profile.custom_presets || []).map((cp) => (
          <div
            key={cp.id}
            className="flex items-center rounded-full bg-accent/15 border border-accent/30 shrink-0"
          >
            <button
              onClick={() => { setInput(cp.prompt); composer.current?.focus(); }}
              disabled={loading}
              className="px-2.5 py-1 text-[11px] font-bold text-accent whitespace-nowrap flex items-center gap-1"
            >
              <Sparkles className="w-3 h-3" />
              {cp.title}
            </button>
            <button
              type="button"
              onClick={() => {
                setPresetId(cp.id);
                setPresetTitle(cp.title);
                setPresetPrompt(cp.prompt);
                setShowAddPreset(true);
              }}
              className="sx-icon-action" title="Редактировать шаблон" aria-label={`Редактировать шаблон ${cp.title}`}
            ><Pencil size={14} /></button>
            <button
              onClick={() => handleRemoveCustomPreset(cp.id)}
              className="sx-icon-action" title="Удалить шаблон" aria-label={`Удалить шаблон ${cp.title}`}
            >
              <Trash2 className="w-3 h-3" />
            </button>
          </div>
        ))}
      </div>

      {/* Сообщения */}
      <div className="flex-1 overflow-y-auto p-3 overscroll-contain">
        <Motion.Reveal key={threadId} className="space-y-2.5">
        {messages.map((m, i) => (
          <div
            key={i}
            className={`flex items-end gap-2 ${
              m.role === "user" ? "justify-end" : "justify-start"
            }`}
          >
            {m.role !== "user" && (
              <img
                src={avatarUrl}
                alt="АК"
                className="w-6 h-6 rounded-full object-cover border border-accent/40 shrink-0"
              />
            )}
            <div
              className={`max-w-[86%] rounded-2xl px-3.5 py-2.5 ${
                m.role === "user"
                  ? "bg-accent text-black font-semibold text-xs leading-relaxed whitespace-pre-wrap rounded-br-sm"
                  : "liquid-pill text-textPrimary rounded-bl-sm"
              }`}
            >
              {m.role === "user" ? (
                m.content
              ) : (
                <>
                  <MarkdownMessage content={m.content} />
                  <button type="button" className="sx-icon-action" title="Копировать ответ" aria-label="Копировать ответ" onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(m.content);
                      const key = `${threadId}:${i}`;
                      setCopied(key);
                      window.setTimeout(() => setCopied((current) => current === key ? null : current), 1400);
                      setHistoryStatus("Ответ скопирован");
                    } catch { setHistoryStatus("Не удалось скопировать ответ"); }
                  }}>{copied === `${threadId}:${i}` ? <Check size={17} /> : <Copy size={17} />}</button>
                </>
              )}
            </div>
          </div>
        ))}
        {loading && (
          <div className="flex justify-start">
            <div className="liquid-pill rounded-2xl px-3.5 py-2 text-xs text-textMuted flex items-center gap-2">
              <Sparkles className="w-3.5 h-3.5 text-accent animate-spin" />
              {partial ? <MarkdownMessage content={partial} /> : "Ария печатает…"}
            </div>
          </div>
        )}
        <div ref={bottomRef} />
        </Motion.Reveal>
      </div>

      <div className="flex gap-2 px-3">
        {loading ? <button type="button" className="sx-action" onClick={async () => {
          const id = activeRequest.current;
          if (!id) return;
          try {
            await SxApi.stopAkriya(id);
            if (activeRequest.current === id) {
              activeRequest.current = null;
              setLoading(false);
            }
          } catch (error) { setHistoryStatus(String(error)); }
        }}>Остановить</button> : messages.some((message) => message.role === "user") &&
          <button type="button" className="sx-action" onClick={() => {
            const last = messages.map((message) => message.role).lastIndexOf("user");
            void sendMessage(messages[last].content, false, messages.slice(0, last));
          }}>Повторить запрос</button>}
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          sendMessage(input, false);
        }}
        className="p-2.5 border-t border-borderSubtle bg-bgSecondary/75 flex items-center gap-2"
      >
        <textarea
          ref={composer}
          rows={1}
          aria-label="Сообщение Арии"
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault();
              void sendMessage(input);
            }
          }}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Напиши Арии..."
          className="sx-field sx-chat-composer flex-1 min-w-0"
        />
        <button
          type="submit"
          disabled={loading || !input.trim()}
          className="p-2 rounded-full bg-accent text-black font-bold disabled:opacity-40 transition active:scale-95 shrink-0"
        >
          <Send className="w-3.5 h-3.5" />
        </button>
      </form>
    </div>
  );
};
