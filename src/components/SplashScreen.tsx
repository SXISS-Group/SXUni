import React from "react";
import { motion } from "framer-motion";

export const SplashScreen: React.FC = () => {
  return (
    <motion.div
      initial={{ opacity: 1 }}
      exit={{ opacity: 0, scale: 1.04 }}
      transition={{ duration: 0.34, ease: [0.22, 1, 0.36, 1] }}
      className="fixed inset-0 z-[100] flex flex-col items-center justify-center bg-bgPrimary select-none"
    >
      <div
        className="absolute w-72 h-72 rounded-full blur-3xl opacity-45"
        style={{
          background:
            "radial-gradient(circle, var(--accent-color) 0%, transparent 70%)",
        }}
      />

      <motion.div
        initial={{ opacity: 0, scale: 0.88, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.38, ease: [0.22, 1, 0.36, 1] }}
        className="relative flex flex-col items-center gap-2.5"
      >
        <div className="text-4xl font-black tracking-tight bg-gradient-to-r from-white via-purple-200 to-accent bg-clip-text text-transparent">
          SXUni
        </div>
        <div className="text-[11px] uppercase tracking-[0.26em] text-textMuted font-bold">
          SX-GROUP • v4.0
        </div>

        <div className="w-32 h-1 rounded-full bg-white/10 overflow-hidden mt-2">
          <motion.div
            initial={{ x: "-100%" }}
            animate={{ x: "100%" }}
            transition={{ repeat: Infinity, duration: 0.9, ease: "easeInOut" }}
            className="w-1/2 h-full rounded-full bg-accent"
          />
        </div>
      </motion.div>
    </motion.div>
  );
};