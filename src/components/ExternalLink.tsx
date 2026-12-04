import { useState, type ReactNode } from "react";
import { invoke } from "@tauri-apps/api/core";

export function ExternalLink({ url, children }: { url: string; children?: ReactNode }) {
  const [failed, setFailed] = useState(false);
  return <span>
    <button type="button" className="text-accent underline break-all text-left"
      onClick={() => {
        setFailed(false);
        void invoke("open_external_https", { url }).catch(() => setFailed(true));
      }}>{children ?? url}</button>
    {failed && <span role="status" className="text-textMuted"> Не удалось открыть ссылку</span>}
  </span>;
}
