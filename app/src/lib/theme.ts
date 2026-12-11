export const colors = {
  bg: "#080B10",
  /** Frosted-glass cards: see-through, so the soft coloured light behind each screen shows through. */
  card: "rgba(24, 32, 44, 0.58)",
  /** Fields, chips and rows inside a card: a light wash over the glass. */
  cardAlt: "rgba(255, 255, 255, 0.06)",
  border: "rgba(255, 255, 255, 0.09)",
  /** The lit top edge of a glass card. */
  highlight: "rgba(255, 255, 255, 0.16)",
  /** Solid panels that sit over other content (tab bar, sheets, dialogs, input bars), so nothing shows through. */
  surface: "#111720",
  surfaceBorder: "#222C3A",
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
  overlay: "rgba(3, 6, 10, 0.55)",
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
