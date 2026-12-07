import { FLOOR, highlights, solve, type Figure, type Highlight, type Motion, type Pt } from "./exerciseMotion";

/**
 * Turns a solved figure into simple shapes (lines, circles, rects). The app draws these with
 * react-native-svg; the same shapes can be written out as SVG text to check the poses as images.
 */

export type Shape =
  | { t: "line"; a: Pt; b: Pt; w: number; c: string; o?: number }
  | { t: "circle"; p: Pt; r: number; fill: string; stroke?: string; sw?: number; o?: number }
  | { t: "rect"; x: number; y: number; w: number; h: number; r?: number; fill: string; o?: number };

export interface Palette { body: string; far: string; primary: string; secondary: string; load: string; scene: string; cable: string; bg: string }

export type Equipment = "barbell" | "dumbbell" | "machine" | "cable" | "bodyweight";

const line = (a: Pt, b: Pt, w: number, c: string, o?: number): Shape => ({ t: "line", a, b, w, c, o });
const dot = (p: Pt, r: number, fill: string, o?: number): Shape => ({ t: "circle", p, r, fill, o });

/** All shapes for one frame. `t` is 0 (start of rep) to 1 (end of rep). */
export function drawFrame(m: Motion, t: number, equipment: Equipment, primary: string[], secondary: string[], pal: Palette): Shape[] {
  const fig = solve(m, t);
  const hl = highlights(primary, secondary);
  const col = (h: Highlight) => (h === "primary" ? pal.primary : h === "secondary" ? pal.secondary : pal.body);
  const prop = m.prop ?? (equipment === "bodyweight" ? "none" : equipment);
  const out: Shape[] = [];

  out.push(line([4, FLOOR + 1.5], [116, FLOOR + 1.5], 1.5, pal.scene));
  for (const s of m.scene ?? []) {
    if (s.kind === "rect") out.push({ t: "rect", x: s.x, y: s.y, w: s.w, h: s.h, r: s.r, fill: pal.scene });
    else out.push(line(s.from, s.to, s.w ?? 3, pal.scene));
  }

  if (fig.view === "side") drawSide(fig, m, prop, col, hl, pal, out);
  else drawFront(fig, m, prop, col, hl, pal, out);
  return out;
}

function loadPoint(fig: Extract<Figure, { view: "side" }>, m: Motion): Pt {
  switch (m.loadAt) {
    case "ankle": return fig.ankle;
    case "hip": return [fig.hip[0] + 2, fig.hip[1] - 6];
    case "knee": return [fig.knee[0], fig.knee[1] - 4];
    default: return fig.hand;
  }
}

function drawSide(
  fig: Extract<Figure, { view: "side" }>, m: Motion, prop: string, col: (h: Highlight) => string,
  hl: ReturnType<typeof highlights>, pal: Palette, out: Shape[],
) {
  const p = loadPoint(fig, m);

  // Far leg first, so it sits behind.
  if (fig.leg2) {
    out.push(line(fig.hip, fig.leg2.knee, 6, pal.far));
    out.push(line(fig.leg2.knee, fig.leg2.ankle, 5, pal.far));
    out.push(line(fig.leg2.ankle, fig.leg2.toe, 4, pal.far));
  }
  if (prop === "cable" && m.anchor) {
    out.push(line(m.anchor, p, 1.5, pal.cable));
    out.push(dot(m.anchor, 3, pal.scene));
  }
  if (m.footPlate) {
    const dx = fig.ankle[0] - fig.hip[0], dy = fig.ankle[1] - fig.hip[1];
    const d = Math.hypot(dx, dy) || 1;
    const nx = -dy / d, ny = dx / d; // perpendicular to the leg
    const c: Pt = [(fig.ankle[0] + fig.toe[0]) / 2 + (dx / d) * 2.5, (fig.ankle[1] + fig.toe[1]) / 2 + (dy / d) * 2.5];
    out.push(line([c[0] - nx * 14, c[1] - ny * 14], [c[0] + nx * 14, c[1] + ny * 14], 5, pal.load));
  }

  // Legs
  out.push(line(fig.hip, fig.knee, 6, col(hl.thigh)));
  out.push(line(fig.knee, fig.ankle, 5, col(hl.shin)));
  out.push(line(fig.ankle, fig.toe, 4, pal.body));
  // Torso: lower half (abs) and upper half (chest/back)
  out.push(line(fig.hip, fig.mid, 8, col(hl.abs)));
  out.push(line(fig.mid, fig.shoulder, 8, col(hl.chest)));
  if (hl.glutes) out.push(dot(fig.hip, 5, col(hl.glutes)));
  // Head
  out.push(line(fig.shoulder, fig.neck, 4, pal.body));
  out.push(dot(fig.headC, 6.5, pal.body));
  // Arm
  out.push(line(fig.shoulder, fig.elbow, 5, col(hl.upperArm)));
  out.push(line(fig.elbow, fig.hand, 4, pal.body));
  if (hl.shoulders) out.push(dot(fig.shoulder, 4.5, col(hl.shoulders)));

  // The load
  switch (prop) {
    case "barbell":
      out.push({ t: "circle", p, r: 8.5, fill: pal.load, stroke: pal.bg, sw: 1 });
      out.push(dot(p, 2, pal.bg));
      break;
    case "dumbbell":
      out.push({ t: "circle", p, r: 4.5, fill: pal.load, stroke: pal.bg, sw: 1 });
      break;
    case "machine":
      out.push({ t: "rect", x: p[0] - 4.5, y: p[1] - 3, w: 9, h: 6, r: 2, fill: pal.load });
      break;
    case "cable":
      out.push(dot(p, 2.5, pal.load));
      break;
    case "wheel":
      out.push({ t: "circle", p: [p[0], p[1] + 4], r: 6, fill: "none", stroke: pal.load, sw: 3 });
      break;
  }
}

function drawFront(
  fig: Extract<Figure, { view: "front" }>, m: Motion, prop: string, col: (h: Highlight) => string,
  hl: ReturnType<typeof highlights>, pal: Palette, out: Shape[],
) {
  const mid: Pt = [60, (fig.shoulderL[1] + fig.hipL[1]) / 2];
  if (prop === "cable" && m.anchor) out.push(line(m.anchor, fig.handR, 1.5, pal.cable));
  else if (prop === "cable") out.push(line([92, FLOOR - 2], fig.handR, 1.5, pal.cable));

  // Legs
  for (const [hip, knee, ankle] of [[fig.hipL, fig.kneeL, fig.ankleL], [fig.hipR, fig.kneeR, fig.ankleR]] as const) {
    out.push(line(hip, knee, 6, col(hl.thigh)));
    out.push(line(knee, ankle, 5, col(hl.shin)));
    out.push(line(ankle, [ankle[0] + (ankle[0] < 60 ? -4 : 4), ankle[1] + 2], 4, pal.body));
  }
  // Torso as two bands: chest (upper) and abs (lower)
  out.push({ t: "rect", x: 50, y: fig.shoulderL[1], w: 20, h: mid[1] - fig.shoulderL[1], r: 4, fill: col(hl.chest) });
  out.push({ t: "rect", x: 52, y: mid[1] - 1, w: 16, h: fig.hipL[1] - mid[1] + 2, r: 4, fill: col(hl.abs) });
  out.push(line(fig.shoulderL, fig.shoulderR, 5, pal.body));
  out.push(line(fig.neck, [60, fig.shoulderL[1]], 4, pal.body));
  out.push(dot(fig.headC, 6.5, pal.body));
  // Arms
  for (const [s, e, h] of [[fig.shoulderL, fig.elbowL, fig.handL], [fig.shoulderR, fig.elbowR, fig.handR]] as const) {
    out.push(line(s, e, 5, col(hl.upperArm)));
    out.push(line(e, h, 4, pal.body));
    if (hl.shoulders) out.push(dot(s, 4.5, col(hl.shoulders)));
  }
  // The load
  if (prop === "barbell") {
    out.push(line([fig.handL[0] - 12, fig.handL[1]], [fig.handR[0] + 12, fig.handR[1]], 3, pal.load));
    out.push({ t: "rect", x: fig.handL[0] - 16, y: fig.handL[1] - 8, w: 4, h: 16, r: 1, fill: pal.load });
    out.push({ t: "rect", x: fig.handR[0] + 12, y: fig.handR[1] - 8, w: 4, h: 16, r: 1, fill: pal.load });
  } else if (prop === "dumbbell" || prop === "machine") {
    for (const h of [fig.handL, fig.handR]) out.push({ t: "rect", x: h[0] - 2.5, y: h[1] - 6, w: 5, h: 12, r: 2, fill: pal.load });
  } else if (prop === "cable") {
    out.push(dot(fig.handR, 2.5, pal.load));
  }
}

/** SVG markup for one frame (used to preview poses outside the app). */
export function toSvg(shapes: Shape[], size = 120, bg = "#0B0F14"): string {
  const parts = shapes.map((s) => {
    if (s.t === "line") return `<line x1="${s.a[0]}" y1="${s.a[1]}" x2="${s.b[0]}" y2="${s.b[1]}" stroke="${s.c}" stroke-width="${s.w}" stroke-linecap="round" opacity="${s.o ?? 1}"/>`;
    if (s.t === "circle") return `<circle cx="${s.p[0]}" cy="${s.p[1]}" r="${s.r}" fill="${s.fill}" stroke="${s.stroke ?? "none"}" stroke-width="${s.sw ?? 0}" opacity="${s.o ?? 1}"/>`;
    return `<rect x="${s.x}" y="${s.y}" width="${s.w}" height="${s.h}" rx="${s.r ?? 0}" fill="${s.fill}" opacity="${s.o ?? 1}"/>`;
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" width="${size}" height="${size}" style="background:${bg}">${parts.join("")}</svg>`;
}
