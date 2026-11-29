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
  accent: "#60A5FA",
  warn: "#FBBF24",
  danger: "#F87171",
  protein: "#F472B6",
  carbs: "#60A5FA",
  fat: "#FBBF24",
};

export const bandColor = (band?: string) =>
  band === "high" ? colors.primary : band === "low" ? colors.danger : colors.warn;

export const statusColor = (s: string) =>
  s === "ready" ? colors.primary : s === "fatigued" ? colors.danger : colors.warn;

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24 };
