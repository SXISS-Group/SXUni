import { createElement as h, useId, useRef, useLayoutEffect, type ComponentPropsWithRef, type ReactNode } from "react";
import { createPortal } from "react-dom";


type InputProps = ComponentPropsWithRef<"input">;
type ButtonProps = ComponentPropsWithRef<"button">;
const classes = (base: string, extra?: string) => extra ? base + " " + extra : base;

export function Button({ className, type = "button", ...props }: ButtonProps) {
  return h("button", { ...props, type, className: classes("sx-action", className) });
}

export function Input({ className, ...props }: InputProps) {
  return h("input", { ...props, className: classes("sx-field", className) });
}

export function Checkbox({ className, ...props }: Omit<InputProps, "type">) {
  return h("input", { ...props, type: "checkbox", className: classes("sx-choice", className) });
}

export function Radio({ className, ...props }: Omit<InputProps, "type">) {
  return h("input", { ...props, type: "radio", className: classes("sx-choice", className) });
}

export function Switch({ className, ...props }: Omit<InputProps, "type" | "role">) {
  return h("input", { ...props, type: "checkbox", role: "switch", className: classes("sx-switch", className) });
}

export function Slider({ className, ...props }: Omit<InputProps, "type">) {
  return h("input", { ...props, type: "range", className: classes("sx-slider", className) });
}

export function FilePicker({ className, ...props }: Omit<InputProps, "type">) {
  return h("input", { ...props, type: "file", className: classes("sx-file-picker", className) });
}

export function Select({ className, ...props }: ComponentPropsWithRef<"select">) {
  return h("select", { ...props, className: classes("sx-select", className) });
}

export function DatePicker(props: Omit<InputProps, "type">) { return h(Input, { ...props, type: "date" }); }
export function TimePicker(props: Omit<InputProps, "type">) { return h(Input, { ...props, type: "time" }); }

export function SegmentedControl<T extends string | number>({ label, options, value, onChange, className,
}: { label: string; className?: string; options: readonly { value: T; label: ReactNode }[]; value: T; onChange: (value: T) => void }) {
  const group = useRef<HTMLDivElement>(null);
  const marker = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const root = group.current;
    const indicator = marker.current;
    if (!root || !indicator) return;
    const position = () => {
      const active = root.querySelector<HTMLButtonElement>('[aria-pressed="true"]');
      indicator.hidden = !active;
      if (!active) return;
      indicator.style.width = active.offsetWidth + "px";
      indicator.style.height = active.offsetHeight + "px";
      indicator.style.transform = "translate(" + active.offsetLeft + "px, " + active.offsetTop + "px)";
    };
    position();
    const observer = new ResizeObserver(position);
    observer.observe(root);
    return () => observer.disconnect();
  }, [value, options]);
  return h("div", { ref: group, className: classes("sx-segments", className), role: "group", "aria-label": label },
    h("span", { ref: marker, "aria-hidden": true, className: "sx-segment-marker" }),
    options.map((option) => h("button", {
      type: "button", key: option.value, className: "sx-segment", "aria-pressed": option.value === value,
      onClick: () => onChange(option.value),
    }, option.label)));
}

export function Dialog({ children, onClose, className, label, align = "center",
}: { children?: ReactNode; onClose: () => void; className?: string; label?: string; align?: "center" | "end" }) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  if (typeof document === "undefined") return null;
  return createPortal(h("dialog", {
    ref, className: classes("sx-dialog", className), "aria-label": label, "data-align": align,
    onCancel: (event: React.SyntheticEvent<HTMLDialogElement>) => { event.preventDefault(); onClose(); },
    onClick: (event) => { event.stopPropagation(); if (event.target === event.currentTarget) onClose(); },
  }, h("div", { className: "sx-dialog-panel" }, children)), document.body);
}

export function SettingsCard({ title, children, className }: { title: string; children?: ReactNode; className?: string }) {
  const label = useId();
  return h("section", { className: classes("sx-settings-card", className), "aria-labelledby": label },
    h("h3", { id: label }, title), children);
}

export function ConfirmDialog({ title, children, onClose, actions }: {
  title: string; children?: ReactNode; onClose: () => void;
  actions: readonly { label: string; run: () => void; disabled?: boolean }[];
}) {
  return h(Dialog, { label: title, onClose, className: "sx-confirm" },
    h("header", null, h("h2", null, title)), children,
    h("footer", null, actions.map(action => h(Button, {
      key: action.label, onClick: action.run, disabled: action.disabled, autoFocus: action.run === onClose,
    }, action.label))));
}

export function AlertDialog({ title, children, onClose }: { title: string; children?: ReactNode; onClose: () => void }) {
  return h(ConfirmDialog, { title, onClose, actions: [{ label: "Закрыть", run: onClose }] }, children);
}

export function PromptDialog({ title, fieldLabel, value, onChange, onSubmit, onClose }: {
  title: string; fieldLabel: string; value: string; onChange: (value: string) => void; onSubmit: () => void; onClose: () => void;
}) {
  return h(Dialog, { label: title, onClose, className: "sx-confirm" },
    h("form", { onSubmit: (event) => { event.preventDefault(); onSubmit(); } },
      h("h2", null, title),
      h("label", null, fieldLabel, h(Input, { autoFocus: true, required: true, value, onChange: event => onChange(event.target.value) })),
      h("footer", null, h(Button, { onClick: onClose }, "Отмена"), h(Button, { type: "submit" }, "Подтвердить"))));
}
