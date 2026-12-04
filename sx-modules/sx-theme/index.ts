export function hexToHsl(hex: string): { h: number; s: number; l: number } {
  const clean = hex.replace("#", "").trim();
  const full =
    clean.length === 3
      ? clean
          .split("")
          .map((c) => c + c)
          .join("")
      : clean.padEnd(6, "0").slice(0, 6);
  const r = parseInt(full.slice(0, 2), 16) / 255;
  const g = parseInt(full.slice(2, 4), 16) / 255;
  const b = parseInt(full.slice(4, 6), 16) / 255;

  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  let h = 265;
  let s = 0;
  const l = (max + min) / 2;

  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r:
        h = ((g - b) / d + (g < b ? 6 : 0)) * 60;
        break;
      case g:
        h = ((b - r) / d + 2) * 60;
        break;
      case b:
        h = ((r - g) / d + 4) * 60;
        break;
    }
  }
  return { h: Math.round(h), s: Math.round(s * 100), l: Math.round(l * 100) };
}

export function buildMaterialYouPalette(accent: string, dark: boolean) {
  const { h, s } = hexToHsl(accent);
  const sat = Math.max(22, Math.min(s, 72));
  const bgSat = Math.max(12, Math.min(s, 28));

  if (dark) {
    return {
      bgPrimary: `hsl(${h}, ${bgSat}%, 6%)`,
      barHex: "#0B0914",
      isLight: false,
      bgSecondary: `hsla(${h}, ${bgSat}%, 14%, 0.85)`,
      bgCard: `hsla(${h}, ${bgSat}%, 17%, 0.72)`,
      textPrimary: `hsl(${h}, 32%, 96%)`,
      textMuted: `hsl(${h}, 18%, 72%)`,
      accent: `hsl(${h}, ${Math.max(sat, 62)}%, 76%)`,
      border: `hsla(${h}, 55%, 82%, 0.18)`,
      orb1: `hsla(${h}, ${Math.max(sat, 65)}%, 65%, 0.24)`,
      orb2: `hsla(${(h + 38) % 360}, ${Math.max(sat, 55)}%, 58%, 0.18)`,
    };
  }

  return {
    bgPrimary: `hsl(${h}, 36%, 96%)`,
    barHex: "#F4F2FA",
    isLight: true,
    bgSecondary: `hsla(${h}, 30%, 90%, 0.90)`,
    bgCard: `hsla(0, 0%, 100%, 0.88)`,
    textPrimary: `hsl(${h}, 42%, 14%)`,
    textMuted: `hsl(${h}, 22%, 40%)`,
    accent: `hsl(${h}, ${Math.max(sat, 64)}%, 46%)`,
    border: `hsla(${h}, 35%, 35%, 0.18)`,
    orb1: `hsla(${h}, ${Math.max(sat, 65)}%, 62%, 0.22)`,
    orb2: `hsla(${(h + 42) % 360}, ${Math.max(sat, 55)}%, 64%, 0.16)`,
  };
}

export type ThemePalette = ReturnType<typeof buildMaterialYouPalette>;

export function applyThemeTokens(root: HTMLElement, palette: ThemePalette,
  { id, radius = 22, glow = 0.8 }: { id: string; radius?: number; glow?: number }) {
  root.dataset.sxTheme = id;
  root.style.colorScheme = palette.isLight ? "light" : "dark";
  const values = {
    "--bg-primary": palette.bgPrimary, "--bg-secondary": palette.bgSecondary, "--bg-card": palette.bgCard,
    "--text-primary": palette.textPrimary, "--text-muted": palette.textMuted,
    "--accent-color": palette.accent, "--border-subtle": palette.border,
    "--orb-1": palette.orb1, "--orb-2": palette.orb2,
    "--card-radius": radius + "px", "--glow-intensity": String(glow),
  };
  for (const [key, value] of Object.entries(values)) root.style.setProperty(key, value);
}
