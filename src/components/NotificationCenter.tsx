import { Bell, Settings, X } from "lucide-react";
import { SpringModal } from "./SpringModal";
import { writeNotices, type Notice } from "../lib/notificationHistory";

interface Props {
  items: Notice[];
  onClose: () => void;
  onSettings: () => void;
  onOpen: (notice: Notice) => void;
}

export function NotificationCenter({ items, onClose, onSettings, onOpen }: Props) {
  return <SpringModal origin="top-right" maxWidthClass="max-w-md" onClose={onClose}>
    <section className="sx-surface sx-overlay-surface p-4 space-y-3 max-h-[75dvh] overflow-y-auto" aria-label="Центр уведомлений">
      <header className="flex items-center justify-between gap-2">
        <h2 className="font-bold">Уведомления</h2>
        <div className="flex gap-2">
          <button type="button" className="sx-icon-action" aria-label="Настройки уведомлений" onClick={onSettings}><Settings size={17} /></button>
          <button type="button" className="sx-icon-action" aria-label="Закрыть уведомления" onClick={onClose}><X size={17} /></button>
        </div>
      </header>
      {!items.length ? <div className="sx-empty"><Bell size={24} /><p>Новых уведомлений пока нет</p></div> : <>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="sx-action" onClick={() => writeNotices(items.map((item) => ({ ...item, read: true })))}>Прочитать все</button>
          <button type="button" className="sx-action" onClick={() => writeNotices([])}>Очистить всё</button>
        </div>
        <ul className="space-y-2">{items.map((item) => <li key={item.id} className="flex gap-2 items-center">
          <button type="button" className="sx-action flex-1 text-left" onClick={() => {
            writeNotices(items.map((row) => row.id === item.id ? { ...row, read: true } : row));
            onOpen(item);
          }}>
            <span>{item.read ? "" : "• "}{item.title}<small className="block text-textMuted">{new Date(item.at).toLocaleString("ru")}</small></span>
          </button>
          <button type="button" className="sx-icon-action" aria-label={"Удалить уведомление " + item.title}
            onClick={() => writeNotices(items.filter((row) => row.id !== item.id))}><X size={15} /></button>
        </li>)}</ul>
      </>}
    </section>
  </SpringModal>;
}
