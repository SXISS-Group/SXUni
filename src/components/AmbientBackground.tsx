import React from "react";

export const AmbientBackground: React.FC = () => {
  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 z-0 pointer-events-none select-none"
      style={{
        contain: "strict",
        backgroundColor: "var(--bg-primary)",
        backgroundImage: [
          "radial-gradient(520px circle at 12% 8%, var(--orb-1), transparent 72%)",
          "radial-gradient(560px circle at 88% 90%, var(--orb-2), transparent 72%)",
          "radial-gradient(480px ellipse at 50% 42%, var(--orb-1), transparent 75%)",
          "radial-gradient(rgba(196, 181, 253, 0.11) 1px, transparent 1px)",
        ].join(", "),
        backgroundSize: "auto, auto, auto, 28px 28px",
      }}
    />
  );
};