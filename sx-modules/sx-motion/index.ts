import { createElement, type ReactNode } from "react";
import { MotionConfig, motion, useReducedMotion } from "framer-motion";

export const motionTokens = {
  spring: { type: "spring", stiffness: 420, damping: 36 },
  easing: [0.22, 1, 0.36, 1],
  staggerMs: 34,
  maxStaggerItems: 5,
} as const;

export function staggerIndex(index: number) {
  return Math.min(motionTokens.maxStaggerItems - 1, Math.max(0, Math.trunc(index) || 0));
}

export function MotionProvider({ children }: { children?: ReactNode }) {
  return createElement(MotionConfig, { reducedMotion: "user" }, children);
}

export function ActiveIndicator({ layoutId, className }: { layoutId: string; className?: string }) {
  const reduced = useReducedMotion();
  return createElement(motion.span, {
    "aria-hidden": true, layoutId: reduced ? undefined : layoutId, className,
    transition: reduced ? { duration: 0 } : motionTokens.spring,
  });
}

export function Reveal({ children, className }: { children?: ReactNode; className?: string }) {
  const reduced = useReducedMotion();
  return createElement(motion.div, {
    className: [className, "sx-reveal"].filter(Boolean).join(" "),
    initial: reduced ? false : { opacity: 0 },
    animate: { opacity: 1 },
    exit: reduced ? undefined : { opacity: 0 },
    transition: { duration: reduced ? 0 : .16 },
  }, children);
}
