import { UI } from "@sx-group/design-system";
import { useEffect, useMemo, useRef, useState } from "react";
import { NotebookPen, Plus, Search, CalendarDays, PencilLine, Trash2, X } from "lucide-react";
import { SxApi } from "../lib/api";
import { ExternalLink } from "./ExternalLink";
import type { Lesson, NotebookDetails, NotebookNote } from "../types";

type Draft = { id: string; isNew?: boolean; body: string; deadline: string; details: NotebookDetails; tags: string };
const defaults = (): NotebookDetails => ({ pinned: false, favorite: false, tags: [], tasks: [] });
type Filter = "all" | "linked" | "deadlines" | "favorites" | "tasks";

export function Notebook({ lessons, onSave, onOpenLesson, selectedLesson, onCloseLesson }: {
  lessons: Lesson[]; onSave: () => void; onOpenLesson: (lesson: Lesson) => void;
  selectedLesson: Lesson | null; onCloseLesson: () => void;
}) {
  const [notes, setNotes] = useState<NotebookNote[]>([]);
  const [term, setTerm] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [byDeadline, setByDeadline] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saveStatus, setSaveStatus] = useState("");
  const [confirmation, setConfirmation] = useState<"discard" | "delete" | null>(null);
  const latest = useRef<Draft | null>(null);
  const persisted = useRef<Draft | null>(null);
  const queue = useRef<Promise<void>>(Promise.resolve());
  const refresh = useRef(onSave);
  refresh.current = onSave;
  const mounted = useRef(false);

  const updateDraft = (next: Draft | null) => {
    latest.current = next;
    setDraft(next);
    if (next) setSaveStatus("");
  };
  const openDraft = (next: Draft) => {
    setError("");
    persisted.current = next;
    setSaveStatus("");
    updateDraft(next);
  };
  useEffect(() => {
    let active = true;
    SxApi.listNotebook().then((items) => { if (active) setNotes(items); })
      .catch((error) => { if (active) setError(String(error)); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);
  useEffect(() => {
    if (!selectedLesson) return;
    let active = true;
    SxApi.listNotebook().then((items) => {
      if (!active) return;
      const note = items.find((item) => item.lesson_id === selectedLesson.id);
      openDraft({
        id: selectedLesson.id, isNew: !note, body: note?.note ?? "",
        deadline: note?.deadline ?? "", details: note?.details ?? defaults(),
        tags: note?.details?.tags.join(", ") ?? "",
      });
    }).catch((error) => { if (active) { setError(String(error)); onCloseLesson(); } });
    return () => { active = false; };
  }, [selectedLesson]);
  const lessonById = useMemo(() => new Map(lessons.map((lesson) => [lesson.id, lesson])), [lessons]);
  const visible = notes.filter((note) => {
    const linked = !note.lesson_id.startsWith("notebook:");
    if (filter === "linked" && !linked || filter === "deadlines" && !note.deadline) return false;
    if (filter === "favorites" && !note.details?.favorite || filter === "tasks" && !note.details?.tasks.some((task) => !task.done)) return false;
    return [note.details?.title, note.note, note.deadline, lessonById.get(note.lesson_id)?.subject, ...(note.details?.tags ?? []),
      ...(note.details?.tasks.map((task) => task.text) ?? [])].join(" ")
      .toLocaleLowerCase("ru").includes(term.trim().toLocaleLowerCase("ru"));
  }).sort((a, b) => Number(Boolean(b.details?.pinned)) - Number(Boolean(a.details?.pinned))
    || (byDeadline ? (a.deadline || "9999").localeCompare(b.deadline || "9999") : 0)
    || b.updated_at - a.updated_at);
  const persistDraft = (item: Draft | null) => {
    if (!item) return queue.current;
    const saved = queue.current.then(async () => {
      if (persisted.current === item) return;
      const tasks = item.details.tasks.filter((task) => task.text.trim());
      if (item.isNew && !item.body.trim() && !item.details.title?.trim() && !item.deadline
        && !item.tags.trim() && !tasks.length) return;
      await SxApi.saveNotebookNote(item.id, item.body, item.deadline || null, {
        ...item.details, tasks,
        tags: [...new Set(item.tags.split(",").map((tag) => tag.trim()).filter(Boolean))],
      });
      persisted.current = item;
      if (mounted.current) {
        setNotes(await SxApi.listNotebook());
        setSaveStatus("Сохранено");
      }
      refresh.current();
    });
    queue.current = saved.catch((error) => { if (mounted.current) setError(String(error)); });
    return saved;
  };

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (!latest.current?.isNew) void persistDraft(latest.current).catch(() => {});
    };
  }, []);

  useEffect(() => {
    if (!draft || draft.isNew || draft === persisted.current || confirmation) return;
    const timer = window.setTimeout(() => {
      void persistDraft(draft).catch(() => {});
    }, 750);
    return () => window.clearTimeout(timer);
  }, [draft, confirmation]);

  const closeEditor = () => {
    updateDraft(null);
    setConfirmation(null);
    setError("");
    onCloseLesson();
  };
  const requestClose = () => {
    if (saving) return;
    if (latest.current !== persisted.current) setConfirmation("discard");
    else closeEditor();
  };
  const save = async () => {
    if (!draft || saving) return;
    setSaving(true);
    setError("");
    try {
      await persistDraft(draft);
      if (latest.current === draft) closeEditor();
    } catch (problem) {
      setError(String(problem));
    } finally { setSaving(false); }
  };
  const remove = async () => {
    if (!draft || saving) return;
    setSaving(true);
    try {
      await queue.current;
      await SxApi.deleteNotebookNote(draft.id);
      closeEditor();
      setNotes(await SxApi.listNotebook());
      refresh.current();
    } catch (problem) {
      setError(String(problem));
    } finally { setSaving(false); }
  };
  return (
    <section className="sx-notebook space-y-5">
      <div className="sx-page-heading">
        <div><h1>Заметки</h1><p>Записи к парам и личные заметки</p></div>
        <button className="sx-action sx-primary" disabled={!!draft} onClick={() => openDraft({ id: "notebook:" + crypto.randomUUID(), isNew: true, body: "", deadline: "", details: defaults(), tags: "" })}><Plus size={18} /> Новая</button>
      </div>
      <label className="sx-field sx-search"><Search size={18} /><input placeholder="Поиск заметок" value={term} onChange={(event) => setTerm(event.target.value)} /></label>
      <div className="flex flex-wrap gap-2" aria-label="Фильтр заметок">
        {([["all", "Все"], ["linked", "По парам"], ["deadlines", "С дедлайном"], ["favorites", "Избранное"], ["tasks", "Открытые задачи"]] as const).map(([id, label]) => (
          <button key={id} className="sx-action" aria-pressed={filter === id} onClick={() => setFilter(id)}>{label}</button>
        ))}
      </div>
      <label className="flex items-center gap-2 text-sm"><UI.Checkbox checked={byDeadline}
        onChange={(event) => setByDeadline(event.target.checked)} /> Сначала ближайшие дедлайны</label>
      {draft && <UI.Dialog label="Редактор заметки" onClose={requestClose}>
        <form className="sx-surface p-4 space-y-4" onSubmit={(event) => { event.preventDefault(); void save(); }}>
        <header className="flex items-center justify-between gap-2">
          <h2 className="font-bold">{draft.isNew ? "Новая заметка" : "Редактирование заметки"}</h2>
          <button type="button" className="sx-icon-action" aria-label="Закрыть редактор" onClick={requestClose}><X size={18} /></button>
        </header>
        {lessonById.get(draft.id) && <p className="text-sm">{lessonById.get(draft.id)?.subject}</p>}
        <label className="block text-sm">Название
          <UI.Input maxLength={200} value={draft.details.title ?? ""} onChange={(event) =>
            updateDraft({ ...draft, details: { ...draft.details, title: event.target.value } })} className="block w-full" />
        </label>
        <label className="block text-sm">Текст
          <textarea autoFocus maxLength={16000} rows={5} value={draft.body} onChange={(event) => updateDraft({ ...draft, body: event.target.value })} className="sx-field block w-full" />
        </label>
        <div className="text-sm">
          {draft.deadline && !/^\d{4}-\d{2}-\d{2}$/.test(draft.deadline) && <span className="block">{draft.deadline}
            <UI.Button onClick={() => updateDraft({ ...draft, deadline: "" })}>Очистить прежний дедлайн</UI.Button>
          </span>}
          <label className="block">Дедлайн
            <UI.DatePicker value={/^\d{4}-\d{2}-\d{2}$/.test(draft.deadline) ? draft.deadline : ""} onChange={(event) => updateDraft({ ...draft, deadline: event.target.value })} className="block" />
          </label>
        </div>
        <div className="flex flex-wrap gap-4">
          {([["pinned", "Закрепить"], ["favorite", "В избранное"]] as const).map(([field, label]) => (
            <label key={field} className="flex items-center gap-1">
              <UI.Checkbox checked={draft.details[field]} onChange={(event) =>
                updateDraft({ ...draft, details: { ...draft.details, [field]: event.target.checked } })} />
              {label}
            </label>
          ))}
        </div>
        <label className="block text-sm">Теги через запятую
          <input className="sx-field block w-full" value={draft.tags} onChange={(event) => updateDraft({ ...draft, tags: event.target.value })} />
        </label>
        <fieldset className="space-y-2">
          <legend className="text-sm">Задачи</legend>
          {draft.details.tasks.map((task, index) => (
            <div className="flex items-center gap-2" key={index}>
              <UI.Checkbox checked={task.done} aria-label={"Отметить выполнение задачи " + (index + 1)} onChange={(event) =>
                updateDraft({ ...draft, details: { ...draft.details, tasks: draft.details.tasks.map((item, i) =>
                  i === index ? { ...item, done: event.target.checked } : item) } })} />
              <input className="sx-field flex-1 min-w-0" aria-label={"Задача " + (index + 1)} maxLength={500}
                value={task.text} onChange={(event) => updateDraft({ ...draft, details: { ...draft.details,
                  tasks: draft.details.tasks.map((item, i) => i === index ? { ...item, text: event.target.value } : item),
                } })} />
              <button type="button" className="sx-action" aria-label={"Удалить задачу " + (index + 1)} onClick={() =>
                updateDraft({ ...draft, details: { ...draft.details, tasks: draft.details.tasks.filter((_, i) => i !== index) } })}>×</button>
            </div>
          ))}
          <button type="button" className="sx-action" disabled={draft.details.tasks.length >= 50} onClick={() =>
            updateDraft({ ...draft, details: { ...draft.details, tasks: [...draft.details.tasks, { text: "", done: false }] } })}>
            Добавить задачу
          </button>
        </fieldset>
        <div className="flex flex-wrap gap-2">
          <button className="sx-action sx-primary" disabled={saving}>{saving ? "Сохраняю…" : "Сохранить"}</button>
          <UI.Button onClick={requestClose} disabled={saving}>Отмена</UI.Button>
          {!draft.isNew && <UI.Button onClick={() => setConfirmation("delete")} disabled={saving}><Trash2 size={17} /> Удалить</UI.Button>}
        </div>
        {error && <p role="alert">{error}</p>}
      </form>
      </UI.Dialog>}
      {confirmation && <UI.ConfirmDialog title={confirmation === "delete" ? "Удалить заметку?" : "Сохранить изменения?"}
        onClose={() => { if (!saving) setConfirmation(null); }}
        actions={[
          { label: "Продолжить редактирование", run: () => setConfirmation(null), disabled: saving },
          ...(confirmation === "delete" ? [{ label: "Удалить", run: remove, disabled: saving }] : [
            { label: "Не сохранять", run: closeEditor, disabled: saving },
            { label: "Сохранить", run: save, disabled: saving },
          ]),
        ]}>
        {error && <p role="alert">{error}</p>}
      </UI.ConfirmDialog>}
      {saveStatus && <p role="status" className="text-sm">{saveStatus}</p>}
      {error && <p role="alert" className="text-sm">{error}</p>}
      {loading ? <p role="status">Загружаю заметки…</p> : visible.length === 0 ? (
        <div className="sx-empty sx-surface"><NotebookPen size={26} /><p>{term || filter !== "all" ? "Заметки не найдены" : "Здесь будут твои заметки"}</p></div>
      ) : <ul className="sx-surface sx-note-list">
        {visible.map((note) => {
          const lesson = lessonById.get(note.lesson_id);
          const subject = lesson?.subject;
          return <li key={note.lesson_id}>
            <button type="button" disabled={!!draft} onClick={() => openDraft({ id: note.lesson_id, body: note.note || "", deadline: note.deadline || "", details: note.details ?? defaults(), tags: note.details?.tags.join(", ") ?? "" })}>
              <span className="sx-note-copy">
                <strong>{note.details?.title || subject || (note.lesson_id.startsWith("notebook:") ? note.note?.split("\n").find(Boolean) || "Заметка" : "Заметка к прошедшей паре")}</strong>
                <span>{note.note}</span>
                {note.details?.pinned && <small>Закреплена</small>}
                {note.details?.favorite && <small>В избранном</small>}
                {!!note.details?.tags.length && <small>{note.details.tags.join(" · ")}</small>}
                {!!note.details?.tasks.length && <small>{note.details.tasks.filter((task) => task.done).length} из {note.details.tasks.length} задач выполнено</small>}
                {note.deadline && <small><CalendarDays size={14} /> {note.deadline}</small>}
              </span>
              <PencilLine size={17} aria-label="Редактировать" />
            </button>
            {Array.from(new Set(note.note?.match(/https:\/\/[^\s<>]+/g) ?? [])).map((url) =>
              <ExternalLink key={url} url={url.replace(/[.,!?;:，。]+$/, "")} />)}
            {lesson && <button className="sx-action" type="button" onClick={() => onOpenLesson(lesson)}>Перейти к паре</button>}
          </li>;
        })}
      </ul>}
    </section>
  );
}
