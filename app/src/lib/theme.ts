export const colors = {
  bg: "#0B0F14",
  card: "#141A22",
  cardAlt: "#1B232E",
  border: "#253041",
  text: "#E8EEF5",
  muted: "#8B97A6",
  faint: "#5A6676",
  primary: "#4ADE80",
  primaryDark: "#166534",
  /** Tinted background behind green highlights. */
  primarySoft: "rgba(74, 222, 128, 0.12)",
  /** Text on top of the green primary color. */
  onPrimary: "#05210F",
  /** Dims the screen behind sheets and dialogs. */
  overlay: "rgba(0, 0, 0, 0.6)",
  accent: "#60A5FA",
  warn: "#FBBF24",
  danger: "#F87171",
  protein: "#F472B6",
  carbs: "#60A5FA",
  fat: "#FBBF24",
};

/** One colour per area of the app, so each section is recognisable at a glance. */
export const section = {
  today: "#4ADE80",
  train: "#4ADE80",
  food: "#FBBF24",
  recovery: "#60A5FA",
  progress: "#F472B6",
  coach: "#A78BFA",
};

/** Gradient colour pairs (start → end). Highlighted cards use Card's `tint` instead. */
export const gradients = {
  /** Main buttons: green into teal. */
  primary: ["#4ADE80", "#2DD4BF"] as const,
};

export const bandColor = (band?: string) =>
  band === "high" ? colors.primary : band === "low" ? colors.danger : colors.warn;

export const statusColor = (s: string) =>
  s === "ready" ? colors.primary : s === "fatigued" ? colors.danger : colors.warn;

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24 };
