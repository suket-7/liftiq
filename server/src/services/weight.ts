import { addDays, daysBetween } from "./dates";

export interface WeightPoint { date: string; kg: number; trend: number }

/**
 * Exponentially smoothed trend weight (10% per day, as in "The Hacker's Diet").
 * Daily scale weight swings 1-2 kg from water and food; the trend shows the
 * real direction. Gaps between weigh-ins are handled by compounding the factor.
 */
export function weightTrend(logs: Array<{ date: string; kg: number }>): WeightPoint[] {
  const sorted = [...logs].sort((a, b) => a.date.localeCompare(b.date));
  const out: WeightPoint[] = [];
  let trend: number | null = null;
  let prevDate: string | null = null;
  for (const { date, kg } of sorted) {
    if (trend === null || prevDate === null) trend = kg;
    else {
      const gap = Math.max(1, daysBetween(prevDate, date));
      const alpha = 1 - Math.pow(0.9, gap);
      trend = trend + alpha * (kg - trend);
    }
    prevDate = date;
    out.push({ date, kg, trend: Math.round(trend * 100) / 100 });
  }
  return out;
}

/** Least-squares slope of trend weight, in kg per day. */
function slopePerDay(points: WeightPoint[]): number | null {
  if (points.length < 2) return null;
  const x0 = points[0].date;
  const xs = points.map((p) => daysBetween(x0, p.date));
  const ys = points.map((p) => p.trend);
  const n = xs.length;
  const mx = xs.reduce((a, b) => a + b, 0) / n;
  const my = ys.reduce((a, b) => a + b, 0) / n;
  let num = 0, den = 0;
  for (let i = 0; i < n; i++) { num += (xs[i] - mx) * (ys[i] - my); den += (xs[i] - mx) ** 2; }
  return den === 0 ? null : num / den;
}

/** Weekly rate of change over the last `days` days (needs a week of data). */
export function weeklyRate(points: WeightPoint[], endDate: string, days = 14): number | null {
  const start = addDays(endDate, -days);
  const window = points.filter((p) => p.date > start && p.date <= endDate);
  if (window.length < 3 || daysBetween(window[0].date, window[window.length - 1].date) < 7) return null;
  const s = slopePerDay(window);
  return s === null ? null : Math.round(s * 7 * 100) / 100;
}

/**
 * Adaptive TDEE: energy balance says intake - expenditure = stored energy.
 * ~7700 kcal per kg of bodyweight change, so
 *   TDEE = average intake - (kg/day trend change x 7700).
 * Needs >= 10 fully logged days (>= 800 kcal) and trend data spanning >= 10 days
 * in the last 21 days. Returns null otherwise, so the formula estimate is used.
 */
export function adaptiveTdee(
  kcalByDate: Map<string, number>,
  points: WeightPoint[],
  endDate: string,
  windowDays = 21,
): { tdee: number; loggedDays: number } | null {
  const start = addDays(endDate, -windowDays);
  const intakes = [...kcalByDate.entries()].filter(([d, k]) => d > start && d <= endDate && k >= 800).map(([, k]) => k);
  const window = points.filter((p) => p.date > start && p.date <= endDate);
  if (intakes.length < 10 || window.length < 5) return null;
  if (daysBetween(window[0].date, window[window.length - 1].date) < 10) return null;
  const slope = slopePerDay(window);
  if (slope === null) return null;
  const avgIntake = intakes.reduce((a, b) => a + b, 0) / intakes.length;
  const tdee = avgIntake - slope * 7700;
  return { tdee: Math.round(Math.min(5000, Math.max(1200, tdee))), loggedDays: intakes.length };
}
