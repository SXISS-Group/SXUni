import { useEffect, useRef } from "react";

interface BackEntry {
  id: symbol;
  handler: () => void;
}

const backStack: BackEntry[] = [];

declare global {
  interface Window {
    __SXUNI_HANDLE_BACK__?: () => boolean;
  }
}

if (typeof window !== "undefined") {
  window.__SXUNI_HANDLE_BACK__ = () => {
    const dialogs = document.querySelectorAll("dialog:modal");
    const dialog = dialogs.item(dialogs.length - 1);
    if (dialog) {
      dialog.dispatchEvent(new Event("cancel", { cancelable: true }));
      return true;
    }
    if (backStack.length === 0) return false;
    const top = backStack[backStack.length - 1];
    try {
      top.handler();
    } catch {
      // ignore
    }
    return true;
  };
}

export function useBackHandler(active: boolean, onBack: () => void) {
  const cbRef = useRef(onBack);
  cbRef.current = onBack;

  useEffect(() => {
    if (!active) return;
    const id = Symbol("sx-back-entry");
    backStack.push({
      id,
      handler: () => cbRef.current(),
    });
    return () => {
      const idx = backStack.findIndex((item) => item.id === id);
      if (idx !== -1) backStack.splice(idx, 1);
    };
  }, [active]);
}
