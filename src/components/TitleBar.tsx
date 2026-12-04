import React, { useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import {
  Minus,
  Square,
  Copy,
  X,
  Settings,
  GraduationCap,
  Bell,
} from "lucide-react";
import { isAndroidDevice } from "../lib/api";
import { Haptics } from "../lib/haptics";

interface Props {
  uniName: string;
  groupName: string;
  showActions?: boolean;
  onOpenSettings: () => void;
  hasUnreadNotices?: boolean;
  onOpenNotifications?: () => void;
}

export const TitleBar: React.FC<Props> = ({
  uniName,
  groupName,
  showActions = true,
  onOpenSettings,
  onOpenNotifications,
  hasUnreadNotices,
}) => {
  const [isMaximized, setIsMaximized] = useState(false);
  const isAndroid = isAndroidDevice();

  const handleMinimize = async () => {
    try {
      await getCurrentWindow().minimize();
    } catch {
      // ignore
    }
  };

  const handleToggleMaximize = async () => {
    try {
      const win = getCurrentWindow();
      await win.toggleMaximize();
      setIsMaximized(await win.isMaximized());
    } catch {
      // ignore
    }
  };

  const handleClose = async () => {
    try {
      await getCurrentWindow().close();
    } catch {
      // ignore
    }
  };

  return (
    <header
      data-tauri-drag-region
      className="sticky top-0 z-40 sx-safe-top sx-header-surface select-none"
    >
      <div
        data-tauri-drag-region
        className="sx-title-layout"
      >
        <div data-tauri-drag-region className="sx-brand min-w-0">
          <span data-tauri-drag-region>SXUni</span>
        </div>
        {showActions && <span className="sx-campus" title={`${uniName} — ${groupName}`}>
          <GraduationCap size={16} aria-hidden="true" /><span className="sx-campus-name">{uniName}</span><span className="sx-campus-group">— {groupName}</span>
        </span>}

        <div className="sx-title-actions flex items-center gap-1.5 shrink-0">
          {showActions && (
            <>
              {onOpenNotifications && <button className="sx-icon-action" onClick={onOpenNotifications} title="Уведомления" aria-label={hasUnreadNotices ? "Уведомления, есть непрочитанные" : "Уведомления"}>
                <Bell size={17} />{hasUnreadNotices && <span className="sx-notice-dot" aria-hidden="true" />}
              </button>}
              <button
                onClick={() => {
                  Haptics.light();
                  onOpenSettings();
                }}
                className="liquid-pill p-2 rounded-full text-textPrimary hover:border-accent transition active:scale-95"
                title="Настройки SXUni"
              >
                <Settings className="w-4 h-4 text-accent" />
              </button>
            </>
          )}

          {!isAndroid && (
            <>
              <div className="h-5 w-[1px] bg-white/10 mx-1 hidden sm:block" />
              <div className="flex items-center gap-1">
                <button
                  onClick={handleMinimize}
                  title="Свернуть"
                  className="w-8 h-8 rounded-full flex items-center justify-center text-textMuted hover:bg-white/10 hover:text-textPrimary transition"
                >
                  <Minus className="w-4 h-4" />
                </button>
                <button
                  onClick={handleToggleMaximize}
                  title="Развернуть / Восстановить"
                  className="w-8 h-8 rounded-full flex items-center justify-center text-textMuted hover:bg-white/10 hover:text-textPrimary transition"
                >
                  {isMaximized ? (
                    <Copy className="w-3.5 h-3.5" />
                  ) : (
                    <Square className="w-3.5 h-3.5" />
                  )}
                </button>
                <button
                  onClick={handleClose}
                  title="Закрыть SXUni"
                  className="w-8 h-8 rounded-full flex items-center justify-center text-textMuted hover:bg-rose-500 hover:text-white transition"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </header>
  );
};