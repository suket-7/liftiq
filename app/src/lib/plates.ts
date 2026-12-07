/** Plate maths for barbell lifts. Weights in kg. */

export const BAR = 20;
/** Plates commonly found in Indian gyms, heaviest first. */
export const PLATES = [25, 20, 15, 10, 5, 2.5, 1.25];

/**
 * Plates for ONE side of the bar to make `total`, heaviest first.
 * `leftover` is what couldn't be made exactly (per side) with these plates.
 */
export function platesPerSide(total: number, bar = BAR, plates = PLATES) {
  let side = Math.max(0, (total - bar) / 2);
  const out: number[] = [];
  for (const p of plates) {
    while (side >= p - 1e-9) { out.push(p); side -= p; }
  }
  return { plates: out, leftover: Math.round(side * 100) / 100 };
}

/** Rounds to the nearest weight you can actually load (2.5 kg steps on a barbell). */
export const roundToLoadable = (kg: number, step = 2.5) => Math.max(0, Math.round(kg / step) * step);

/**
 * Warm-up sets building to the first working weight: an empty-bar set, then about 40%, 60% and 80%,
 * with fewer reps as it gets heavier. Light working weights get fewer warm-ups.
 */
export function warmupSets(working: number, opts: { barbell: boolean; increment: number }) {
  if (working <= 0) return [];
  const step = opts.barbell ? 2.5 : Math.max(1, opts.increment || 2.5);
  const floor = opts.barbell ? BAR : 0;
  const steps: [number, number][] = working >= 60 ? [[0, 10], [0.4, 5], [0.6, 3], [0.8, 2]] : working >= 30 ? [[0, 10], [0.5, 5], [0.75, 3]] : [[0.5, 8], [0.75, 4]];
  const sets: { weight: number; reps: number }[] = [];
  for (const [pct, reps] of steps) {
    const weight = pct === 0 ? floor : Math.max(floor, roundToLoadable(working * pct, step));
    if (weight <= 0 || weight >= working) continue;
    if (sets.some((s) => s.weight === weight)) continue;
    sets.push({ weight, reps });
  }
  return sets;
}

/** Colour of a plate on the diagram (roughly the colours used on Olympic bumper plates). */
export function plateColor(p: number) {
  if (p >= 25) return "#EF4444";
  if (p >= 20) return "#3B82F6";
  if (p >= 15) return "#EAB308";
  if (p >= 10) return "#22C55E";
  if (p >= 5) return "#E5E7EB";
  return "#9CA3AF";
}
