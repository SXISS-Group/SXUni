import type { ReactNode } from "react";
import { UI } from "@sx-group/design-system";

interface Props {
  onClose: () => void;
  origin?: "top-right" | "center";
  zIndexClass?: string;
  maxWidthClass?: string;
  children: ReactNode;
}

export function SpringModal({ onClose, origin, maxWidthClass = "max-w-2xl", children }: Props) {
  return <UI.Dialog onClose={onClose} align={origin === "top-right" ? "end" : "center"} className={maxWidthClass}>{children}</UI.Dialog>;
}
