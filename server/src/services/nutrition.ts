import { NUTRIENT_KEYS, type Nutrients } from "../models";

export const emptyNutrients = (): Nutrients =>
  Object.fromEntries(NUTRIENT_KEYS.map((k) => [k, 0])) as Nutrients;

const round = (n: number, dp = 1) => Math.round(n * 10 ** dp) / 10 ** dp;

/** Scale per-100 g values to an amount in grams. */
export function scaleNutrients(per100g: Partial<Nutrients>, grams: number): Nutrients {
  const out = emptyNutrients();
  for (const k of NUTRIENT_KEYS) out[k] = round(((per100g[k] ?? 0) * grams) / 100, 2);
  return out;
}

export function sumNutrients(list: Array<Partial<Nutrients> | undefined | null>): Nutrients {
  const out = emptyNutrients();
  for (const n of list) {
    if (!n) continue;
    for (const k of NUTRIENT_KEYS) out[k] += n[k] ?? 0;
  }
  for (const k of NUTRIENT_KEYS) out[k] = round(out[k]);
  return out;
}
