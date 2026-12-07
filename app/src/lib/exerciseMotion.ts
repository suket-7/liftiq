/**
 * Original exercise animations, drawn by LiftIQ (no third-party images, so no licensing to worry about).
 *
 * Each movement pattern is two poses of a simple figure: the start (a) and the end (b) of one rep.
 * The animation moves smoothly between them. Positions are in a 120 x 120 box, the floor is y = 108,
 * and side-view figures face right. Arms and legs are placed by two-bone inverse kinematics: a pose says
 * where the hand or foot is, and the elbow or knee is worked out, so planted feet and hands don't slide.
 *
 * Pure TypeScript (no React Native imports) so it can also be rendered to images for checking.
 */

export type Pt = [number, number];

export type Muscle = "chest" | "back" | "shoulders" | "biceps" | "triceps" | "quads" | "hamstrings" | "glutes" | "calves" | "abs";

/** A side-view pose. Hands: `hand` (absolute), `handRel` (from the shoulder) or `handHip` (from the hip). */
export interface SidePose {
  hip: Pt;
  /** Direction from hip to shoulder in degrees: 0 = straight down, 90 = forward, 180 = straight up, -90 = backward. */
  torso: number;
  /** Extra head tilt relative to the torso. */
  head?: number;
  hand?: Pt; handRel?: Pt; handHip?: Pt;
  /** Fixes the elbow instead of solving it (relative to the shoulder). */
  elbowRel?: Pt;
  elbow?: Pt;
  ankle: Pt; toe?: Pt; knee?: Pt;
  /** Far leg, drawn behind, when the legs do different things (lunges, step-ups). */
  ankle2?: Pt; toe2?: Pt; knee2?: Pt;
}

/** A front-view pose (for raises and shrugs). Hand offsets are for the right arm and mirrored for the left. */
export interface FrontPose {
  shoulderY: number;
  hipY: number;
  handRel: Pt;
  /** Fixes the right elbow (mirrored for the left) instead of solving it. */
  elbowRel?: Pt;
}

export type Prop = "barbell" | "dumbbell" | "cable" | "machine" | "none" | "wheel";

export type Scene =
  | { kind: "rect"; x: number; y: number; w: number; h: number; r?: number }
  | { kind: "line"; from: Pt; to: Pt; w?: number };

interface Base {
  /** Static scenery: benches, bars, boxes, pads. */
  scene?: Scene[];
  /** Where a cable comes from. */
  anchor?: Pt;
  /** What the cable or the load attaches to. Default: the hand. */
  loadAt?: "hand" | "ankle" | "hip" | "knee";
  /** Overrides the prop drawn for the exercise's equipment. */
  prop?: Prop;
  /** Keep the near leg perfectly straight (leg raises). */
  straightLegs?: boolean;
  /** Draw a sled plate under the feet (leg press). */
  footPlate?: boolean;
  /** Which way elbows and knees bend: 1 or -1 (see solve). */
  elbowBend?: 1 | -1;
  kneeBend?: 1 | -1;
  knee2Bend?: 1 | -1;
  /** Short, original coaching cues. */
  cues: string[];
}
export type Motion = (Base & { view: "side"; a: SidePose; b: SidePose }) | (Base & { view: "front"; a: FrontPose; b: FrontPose });

export const FLOOR = 108;
const L = { torso: 30, neck: 3, head: 7, upper: 16, fore: 15, thigh: 20, shin: 19, foot: 8 };

// ---------- Geometry ----------

const rad = (d: number) => (d * Math.PI) / 180;
const vec = (angle: number, len: number): Pt => [len * Math.sin(rad(angle)), len * Math.cos(rad(angle))];
const add = (a: Pt, b: Pt): Pt => [a[0] + b[0], a[1] + b[1]];
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const lerpPt = (a: Pt, b: Pt, t: number): Pt => [lerp(a[0], b[0], t), lerp(a[1], b[1], t)];

/**
 * Two-bone inverse kinematics: the middle joint (elbow/knee) for a limb from `root` reaching for `target`.
 * `bend` picks which side the joint goes. Returns the joint and where the limb actually ends
 * (the target, or as close as the limb can reach).
 */
function ik(root: Pt, target: Pt, a: number, b: number, bend: 1 | -1): { joint: Pt; end: Pt } {
  const dx = target[0] - root[0], dy = target[1] - root[1];
  const d = Math.hypot(dx, dy) || 0.001;
  const dc = Math.min(a + b - 0.01, Math.max(Math.abs(a - b) + 0.01, d));
  const ux = dx / d, uy = dy / d;
  const angle = Math.acos(Math.min(1, Math.max(-1, (a * a + dc * dc - b * b) / (2 * a * dc)))) * bend;
  const joint: Pt = [root[0] + a * (ux * Math.cos(angle) - uy * Math.sin(angle)), root[1] + a * (ux * Math.sin(angle) + uy * Math.cos(angle))];
  const ex = target[0] - joint[0], ey = target[1] - joint[1];
  const e = Math.hypot(ex, ey) || 0.001;
  return { joint, end: [joint[0] + (ex / e) * b, joint[1] + (ey / e) * b] };
}

/** From the elbow, point the forearm at the hand target. */
function towards(from: Pt, target: Pt, len: number): Pt {
  const dx = target[0] - from[0], dy = target[1] - from[1];
  const d = Math.hypot(dx, dy) || 0.001;
  return [from[0] + (dx / d) * len, from[1] + (dy / d) * len];
}

// ---------- Solved figures ----------

export interface SideFigure {
  view: "side";
  hip: Pt; shoulder: Pt; mid: Pt; neck: Pt; headC: Pt;
  elbow: Pt; hand: Pt;
  knee: Pt; ankle: Pt; toe: Pt;
  leg2?: { knee: Pt; ankle: Pt; toe: Pt };
}
export interface FrontFigure {
  view: "front";
  shoulderL: Pt; shoulderR: Pt; hipL: Pt; hipR: Pt; neck: Pt; headC: Pt;
  elbowL: Pt; elbowR: Pt; handL: Pt; handR: Pt;
  kneeL: Pt; kneeR: Pt; ankleL: Pt; ankleR: Pt;
}
export type Figure = SideFigure | FrontFigure;

function lerpOpt(a: Pt | undefined, b: Pt | undefined, t: number): Pt | undefined {
  if (a && b) return lerpPt(a, b, t);
  return a ?? b;
}

/**
 * Moves a hand or foot along an arc around its root (shoulder or hip) instead of a straight line,
 * the way a limb really swings. Points that don't move stay exactly where they are (planted feet).
 */
function arc(rootA: Pt, a: Pt, rootB: Pt, b: Pt, root: Pt, t: number): Pt {
  if (a[0] === b[0] && a[1] === b[1]) return a;
  const va: Pt = [a[0] - rootA[0], a[1] - rootA[1]], vb: Pt = [b[0] - rootB[0], b[1] - rootB[1]];
  const angA = Math.atan2(va[1], va[0]);
  let angB = Math.atan2(vb[1], vb[0]);
  if (angB - angA > Math.PI) angB -= 2 * Math.PI;
  if (angA - angB > Math.PI) angB += 2 * Math.PI;
  const ang = lerp(angA, angB, t), len = lerp(Math.hypot(...va), Math.hypot(...vb), t);
  return [root[0] + Math.cos(ang) * len, root[1] + Math.sin(ang) * len];
}

function solveSide(m: Extract<Motion, { view: "side" }>, t: number): SideFigure {
  const { a, b } = m;
  const hip = lerpPt(a.hip, b.hip, t);
  const torso = lerp(a.torso, b.torso, t);
  const head = lerp(a.head ?? 0, b.head ?? 0, t);
  const shoulder = add(hip, vec(torso, L.torso));
  const mid = add(hip, vec(torso, L.torso / 2));
  const neck = add(shoulder, vec(torso + head, L.neck));
  const headC = add(shoulder, vec(torso + head, L.neck + L.head));

  const shoulderA = add(a.hip, vec(a.torso, L.torso)), shoulderB = add(b.hip, vec(b.torso, L.torso));
  const zero: Pt = [0, 0];
  const handRel = a.handRel && b.handRel ? arc(zero, a.handRel, zero, b.handRel, zero, t) : lerpOpt(a.handRel, b.handRel, t);
  const handHip = lerpOpt(a.handHip, b.handHip, t);
  const handAbs = a.hand && b.hand ? arc(shoulderA, a.hand, shoulderB, b.hand, shoulder, t) : lerpOpt(a.hand, b.hand, t);
  const handTarget: Pt = handRel ? add(shoulder, handRel) : handHip ? add(hip, handHip) : handAbs ?? add(shoulder, [2, 31]);
  const elbowRel = lerpOpt(a.elbowRel, b.elbowRel, t);
  const elbowAbs = lerpOpt(a.elbow, b.elbow, t);
  let elbow: Pt, hand: Pt;
  if (elbowRel || elbowAbs) {
    elbow = elbowRel ? add(shoulder, elbowRel) : elbowAbs!;
    hand = towards(elbow, handTarget, L.fore);
  } else {
    const r = ik(shoulder, handTarget, L.upper, L.fore, m.elbowBend ?? 1);
    elbow = r.joint; hand = r.end;
  }

  const ankleT = arc(a.hip, a.ankle, b.hip, b.ankle, hip, t);
  const kneeAbs = lerpOpt(a.knee, b.knee, t);
  let knee: Pt, ankle: Pt;
  if (m.straightLegs) {
    knee = towards(hip, ankleT, L.thigh); ankle = towards(hip, ankleT, L.thigh + L.shin);
  } else if (kneeAbs) { knee = kneeAbs; ankle = towards(knee, ankleT, L.shin); } else {
    const r = ik(hip, ankleT, L.thigh, L.shin, m.kneeBend ?? -1);
    knee = r.joint; ankle = r.end;
  }
  const toe = lerpOpt(a.toe, b.toe, t) ?? add(ankle, [L.foot, 0]);

  let leg2: SideFigure["leg2"];
  const ankle2T = a.ankle2 && b.ankle2 ? arc(a.hip, a.ankle2, b.hip, b.ankle2, hip, t) : lerpOpt(a.ankle2, b.ankle2, t);
  if (ankle2T) {
    const knee2Abs = lerpOpt(a.knee2, b.knee2, t);
    let knee2: Pt, ankle2: Pt;
    if (knee2Abs) { knee2 = knee2Abs; ankle2 = towards(knee2, ankle2T, L.shin); } else {
      const r = ik(hip, ankle2T, L.thigh, L.shin, m.knee2Bend ?? m.kneeBend ?? -1);
      knee2 = r.joint; ankle2 = r.end;
    }
    leg2 = { knee: knee2, ankle: ankle2, toe: lerpOpt(a.toe2, b.toe2, t) ?? add(ankle2, [L.foot, 0]) };
  }
  return { view: "side", hip, shoulder, mid, neck, headC, elbow, hand, knee, ankle, toe, leg2 };
}

function solveFront(m: Extract<Motion, { view: "front" }>, t: number): FrontFigure {
  const sy = lerp(m.a.shoulderY, m.b.shoulderY, t);
  const hy = lerp(m.a.hipY, m.b.hipY, t);
  const rel = lerpPt(m.a.handRel, m.b.handRel, t);
  const shoulderL: Pt = [49, sy], shoulderR: Pt = [71, sy];
  const hipL: Pt = [54, hy], hipR: Pt = [66, hy];
  const elbowRel = lerpOpt(m.a.elbowRel, m.b.elbowRel, t);
  const arm = (shoulder: Pt, mirror: 1 | -1) => {
    const target = add(shoulder, [rel[0] * mirror, rel[1]]);
    if (!elbowRel) return ik(shoulder, target, L.upper, L.fore, ((m.elbowBend ?? -1) * mirror) as 1 | -1);
    const joint = add(shoulder, [elbowRel[0] * mirror, elbowRel[1]]);
    return { joint, end: towards(joint, target, L.fore) };
  };
  const right = arm(shoulderR, 1);
  const left = arm(shoulderL, -1);
  // Legs straight down, feet slightly apart.
  const legR = { joint: towards(hipR, [69, FLOOR - 1], L.thigh), end: towards(hipR, [69, FLOOR - 1], L.thigh + L.shin) };
  const legL = { joint: towards(hipL, [51, FLOOR - 1], L.thigh), end: towards(hipL, [51, FLOOR - 1], L.thigh + L.shin) };
  return {
    view: "front", shoulderL, shoulderR, hipL, hipR, neck: [60, sy - 3], headC: [60, sy - 3 - L.head],
    elbowL: left.joint, handL: left.end, elbowR: right.joint, handR: right.end,
    kneeL: legL.joint, ankleL: legL.end, kneeR: legR.joint, ankleR: legR.end,
  };
}

/** The figure at time t (0 = start of the rep, 1 = end of the rep). */
export function solve(m: Motion, t: number): Figure {
  return m.view === "side" ? solveSide(m, t) : solveFront(m, t);
}

/** Rep timing: pause, move, pause, move back. Returns 0..1 for a loop position 0..1. */
export function repPhase(loop: number): number {
  const p = ((loop % 1) + 1) % 1;
  const ease = (x: number) => (x < 0.5 ? 2 * x * x : 1 - (-2 * x + 2) ** 2 / 2);
  if (p < 0.12) return 0;
  if (p < 0.5) return ease((p - 0.12) / 0.38);
  if (p < 0.62) return 1;
  return 1 - ease((p - 0.62) / 0.38);
}

// ---------- Scenery helpers ----------

const flatBench = (x: number, w: number, top = 82): Scene[] => [
  { kind: "rect", x, y: top, w, h: 6, r: 3 },
  { kind: "line", from: [x + 6, top + 6], to: [x + 6, FLOOR], w: 3 },
  { kind: "line", from: [x + w - 6, top + 6], to: [x + w - 6, FLOOR], w: 3 },
];
const seat = (x: number, w: number, top = 84, back?: [Pt, Pt]): Scene[] => [
  { kind: "rect", x, y: top, w, h: 6, r: 3 },
  { kind: "line", from: [x + w / 2, top + 6], to: [x + w / 2, FLOOR], w: 3 },
  ...(back ? [{ kind: "line" as const, from: back[0], to: back[1], w: 6 }] : []),
];
const pullBar = (y: number): Scene[] => [{ kind: "line", from: [36, y], to: [86, y], w: 4 }];

const STAND = { hip: [55, 69] as Pt, ankle: [55, 106] as Pt, toe: [63, 108] as Pt };
const HANG: Pt = [2, 31];

// ---------- Movement patterns ----------

export const MOTIONS = {
  squat_back: {
    view: "side", kneeBend: -1, elbowBend: -1,
    a: { ...STAND, torso: 176, handRel: [-7, 3] },
    b: { hip: [40, 87], ankle: [55, 106], toe: [63, 108], torso: 140, handRel: [-7, 3] },
    cues: ["Brace your core and keep the bar over the middle of your foot", "Sit down and back until your thighs are about level with your knees", "Push the floor away, knees following your toes"],
  },
  squat_front: {
    view: "side", kneeBend: -1, elbowBend: -1,
    a: { ...STAND, torso: 178, handRel: [9, 3] },
    b: { hip: [40, 87], ankle: [55, 106], toe: [63, 108], torso: 152, handRel: [9, 3] },
    cues: ["Hold the weight high on your chest, elbows up", "Stay tall: let your hips drop straight down", "Drive up without letting your chest fall forward"],
  },
  squat_bw: {
    view: "side", kneeBend: -1, elbowBend: 1,
    a: { ...STAND, torso: 178, handRel: [28, 6] },
    b: { hip: [40, 87], ankle: [55, 106], toe: [63, 108], torso: 145, handRel: [28, 10] },
    cues: ["Arms forward for balance", "Sit back as if onto a chair, chest up", "Stand up fully and squeeze your glutes"],
  },
  hinge: {
    view: "side", kneeBend: -1, elbowBend: 1,
    a: { ...STAND, torso: 178, handRel: HANG },
    b: { hip: [40, 74], ankle: [55, 106], toe: [63, 108], torso: 104, handRel: [1, 31] },
    cues: ["Keep your back flat and the weight close to your legs", "Push your hips back; knees only slightly bent", "Stand up by driving your hips forward"],
  },
  hinge_back: {
    view: "side", kneeBend: -1, elbowBend: -1,
    a: { ...STAND, torso: 176, handRel: [-7, 3] },
    b: { hip: [42, 72], ankle: [55, 106], toe: [63, 108], torso: 104, handRel: [-3, -5] },
    cues: ["Bar on your upper back, soft knees", "Push your hips back until you feel your hamstrings stretch", "Keep your back flat the whole way"],
  },
  lunge: {
    view: "side", kneeBend: -1, knee2Bend: -1, elbowBend: 1,
    a: { hip: [54, 70], torso: 179, handRel: HANG, ankle: [72, 106], toe: [80, 108], ankle2: [36, 102], toe2: [43, 108] },
    b: { hip: [53, 86], torso: 179, handRel: HANG, ankle: [72, 106], toe: [80, 108], ankle2: [36, 102], toe2: [43, 108] },
    cues: ["Take a long step and drop your back knee towards the floor", "Keep your front knee over your foot", "Push through the front heel to come up"],
  },
  split_bench: {
    view: "side", kneeBend: -1, knee2Bend: -1, elbowBend: 1,
    scene: flatBench(8, 28, 80),
    a: { hip: [56, 70], torso: 178, handRel: HANG, ankle: [70, 106], toe: [78, 108], ankle2: [30, 78], toe2: [22, 80] },
    b: { hip: [52, 86], torso: 172, handRel: HANG, ankle: [70, 106], toe: [78, 108], ankle2: [30, 78], toe2: [22, 80] },
    cues: ["Back foot laces-down on the bench", "Lower straight down until your front thigh is level", "Most of your weight stays on the front leg"],
  },
  step_up: {
    view: "side", kneeBend: -1, knee2Bend: -1, elbowBend: 1,
    scene: [{ kind: "rect", x: 64, y: 88, w: 34, h: 20, r: 2 }],
    a: { hip: [53, 72], torso: 172, handRel: HANG, ankle: [74, 86], toe: [82, 88], ankle2: [46, 106], toe2: [54, 108] },
    b: { hip: [70, 49], torso: 178, handRel: HANG, ankle: [74, 86], toe: [82, 88], ankle2: [70, 86], toe2: [78, 88] },
    cues: ["Whole foot on the box", "Push through the top leg; don't spring off the bottom foot", "Step down slowly and switch sides"],
  },
  hip_thrust: {
    view: "side", kneeBend: -1, loadAt: "hip", elbowBend: 1,
    scene: flatBench(10, 26, 78),
    a: { hip: [57, 98], torso: -128, head: 20, handHip: [3, -5], ankle: [82, 106], toe: [90, 108] },
    b: { hip: [59, 80], torso: -94, head: 25, handHip: [3, -5], ankle: [82, 106], toe: [90, 108] },
    cues: ["Upper back on the bench, feet flat", "Drive your hips up until your body is level from shoulders to knees", "Tuck your chin and squeeze your glutes at the top"],
  },
  bridge: {
    view: "side", kneeBend: -1, elbowBend: -1,
    a: { hip: [61, 103], torso: -90, hand: [44, 106], ankle: [84, 106], toe: [92, 108] },
    b: { hip: [63, 86], torso: -63, hand: [44, 106], ankle: [84, 106], toe: [92, 108] },
    cues: ["Lie on your back, feet flat near your hips", "Push through your heels and lift your hips", "Squeeze your glutes for a second at the top"],
  },
  leg_press: {
    view: "side", kneeBend: -1, footPlate: true, prop: "none",
    scene: seat(30, 30, 88, [[20, 58], [44, 88]]),
    a: { hip: [46, 85], torso: -140, handHip: [6, 2], ankle: [63, 62], toe: [60, 55] },
    b: { hip: [46, 85], torso: -140, handHip: [6, 2], ankle: [70, 54], toe: [67, 47] },
    cues: ["Feet shoulder-width in the middle of the plate", "Lower until your knees are near your chest without your hips lifting", "Press up without locking your knees hard"],
  },
  leg_ext: {
    view: "side", loadAt: "ankle", elbowBend: 1,
    scene: seat(30, 30, 86, [[32, 86], [30, 52]]),
    a: { hip: [45, 82], torso: 182, handHip: [4, 4], knee: [65, 82], ankle: [69, 101], toe: [75, 105] },
    b: { hip: [45, 82], torso: 182, handHip: [4, 4], knee: [65, 82], ankle: [84, 80], toe: [86, 72] },
    cues: ["Pad on the front of your ankles", "Straighten your legs fully and squeeze your quads", "Lower slowly"],
  },
  leg_curl_seated: {
    view: "side", loadAt: "ankle", elbowBend: 1,
    scene: seat(30, 30, 86, [[32, 86], [30, 52]]),
    a: { hip: [45, 82], torso: 182, handHip: [4, 4], knee: [65, 82], ankle: [84, 81], toe: [86, 73] },
    b: { hip: [45, 82], torso: 182, handHip: [4, 4], knee: [65, 82], ankle: [62, 101], toe: [68, 106] },
    cues: ["Pad on the back of your ankles, thighs held down", "Curl your heels under you as far as you can", "Control the weight back up"],
  },
  leg_curl_lying: {
    view: "side", loadAt: "ankle", elbowBend: 1,
    scene: flatBench(18, 74, 84),
    a: { hip: [50, 80], torso: 90, head: -10, hand: [90, 90], knee: [31, 81], ankle: [12, 82], toe: [10, 89] },
    b: { hip: [50, 80], torso: 90, head: -10, hand: [90, 90], knee: [31, 81], ankle: [26, 63], toe: [19, 60] },
    cues: ["Lie face down, knees just off the bench", "Curl your heels towards your glutes", "Keep your hips pressed into the pad"],
  },
  calf: {
    view: "side", elbowBend: 1,
    a: { hip: [55, 69], torso: 179, handRel: HANG, ankle: [55, 105], toe: [63, 108] },
    b: { hip: [55, 62], torso: 179, handRel: HANG, ankle: [56, 98], toe: [63, 108] },
    cues: ["Rise as high as you can onto the balls of your feet", "Pause at the top", "Lower until you feel a stretch in your calves"],
  },
  calf_seated: {
    view: "side", loadAt: "knee", elbowBend: 1,
    scene: seat(26, 32, 86),
    a: { hip: [44, 82], torso: 179, hand: [62, 78], knee: [64, 82], ankle: [64, 103], toe: [72, 106] },
    b: { hip: [44, 82], torso: 179, hand: [62, 74], knee: [64, 78], ankle: [65, 97], toe: [72, 106] },
    cues: ["Pad on top of your knees, balls of your feet on the step", "Push up as high as you can", "Lower into a full stretch"],
  },
  bench: {
    view: "side", kneeBend: -1, elbowBend: 1,
    scene: flatBench(22, 66),
    a: { hip: [70, 78], torso: -90, hand: [44, 66], ankle: [94, 106], toe: [102, 108] },
    b: { hip: [70, 78], torso: -90, hand: [41, 47], ankle: [94, 106], toe: [102, 108] },
    cues: ["Shoulder blades squeezed together, feet planted", "Lower to your mid-chest with elbows tucked a little", "Press up and slightly back over your shoulders"],
  },
  bench_incline: {
    view: "side", kneeBend: -1, elbowBend: 1,
    scene: [{ kind: "line", from: [20, 56], to: [60, 88], w: 6 }, ...seat(52, 26, 86)],
    a: { hip: [64, 84], torso: -125, hand: [47, 57], ankle: [94, 106], toe: [102, 108] },
    b: { hip: [64, 84], torso: -125, hand: [42, 36], ankle: [94, 106], toe: [102, 108] },
    cues: ["Bench at about 30 degrees", "Lower to your upper chest", "Press straight up over your shoulders"],
  },
  fly_lying: {
    view: "side", kneeBend: -1, elbowBend: 1,
    scene: flatBench(22, 66),
    a: { hip: [70, 78], torso: -90, hand: [36, 83], ankle: [94, 106], toe: [102, 108] },
    b: { hip: [70, 78], torso: -90, hand: [41, 48], ankle: [94, 106], toe: [102, 108] },
    cues: ["Slight bend in your elbows that stays the same", "Open your arms wide until you feel a chest stretch", "Bring the weights together over your chest as if hugging a tree"],
  },
  fly_standing: {
    view: "side", anchor: [18, 30], elbowBend: 1,
    a: { ...STAND, torso: 174, handRel: [-18, 12] },
    b: { ...STAND, torso: 168, handRel: [27, 12] },
    cues: ["Soft elbows, chest up", "Sweep your hands together in front of your chest", "Let your arms open slowly until you feel a stretch"],
  },
  fly_seated: {
    view: "side", elbowBend: 1,
    scene: seat(36, 26, 84, [[38, 84], [36, 46]]),
    a: { hip: [46, 82], torso: 180, handRel: [-16, 8], knee: [66, 82], ankle: [66, 106], toe: [74, 108] },
    b: { hip: [46, 82], torso: 180, handRel: [26, 8], knee: [66, 82], ankle: [66, 106], toe: [74, 108] },
    cues: ["Back flat against the pad", "Bring the handles together in front of you", "Open slowly to a comfortable stretch"],
  },
  press_seated_h: {
    view: "side", elbowBend: -1,
    scene: seat(34, 26, 84, [[36, 84], [36, 46]]),
    a: { hip: [44, 82], torso: 180, handRel: [8, 7], knee: [64, 82], ankle: [64, 106], toe: [72, 108] },
    b: { hip: [44, 82], torso: 180, handRel: [30, 5], knee: [64, 82], ankle: [64, 106], toe: [72, 108] },
    cues: ["Handles at mid-chest height", "Press forward until your arms are straight", "Come back slowly with control"],
  },
  pushup: {
    view: "side", elbowBend: -1,
    a: { hip: [48, 89], torso: 112, hand: [77, 108], ankle: [12, 104], toe: [9, 108] },
    b: { hip: [51, 98], torso: 98, hand: [77, 108], ankle: [12, 104], toe: [9, 108] },
    cues: ["Body in one straight line from head to heels", "Lower until your chest nearly touches the floor", "Push the floor away, elbows at about 45 degrees"],
  },
  pike: {
    view: "side", elbowBend: -1,
    a: { hip: [42, 68], torso: 50, hand: [86, 108], ankle: [24, 104], toe: [20, 108] },
    b: { hip: [50, 74], torso: 43, hand: [86, 108], ankle: [24, 104], toe: [20, 108] },
    cues: ["Hips high, like an upside-down V", "Lower the top of your head towards the floor between your hands", "Press back up"],
  },
  dips: {
    view: "side", elbowBend: -1, kneeBend: -1,
    scene: [{ kind: "line", from: [44, 63], to: [78, 63], w: 4 }, { kind: "line", from: [74, 63], to: [74, FLOOR], w: 3 }],
    a: { hip: [52, 62], torso: 170, hand: [60, 63], ankle: [36, 86], toe: [33, 92] },
    b: { hip: [55, 80], torso: 165, hand: [60, 63], ankle: [40, 102], toe: [37, 108] },
    cues: ["Start with straight arms, leaning slightly forward", "Lower until your upper arms are about level", "Press back up to straight arms"],
  },
  row_bent: {
    view: "side", kneeBend: -1, elbowBend: 1,
    a: { hip: [40, 75], ankle: [55, 106], toe: [63, 108], torso: 108, handRel: [1, 31] },
    b: { hip: [40, 75], ankle: [55, 106], toe: [63, 108], torso: 108, handRel: [-12, 10] },
    cues: ["Hinge forward with a flat back", "Pull the weight to your lower ribs", "Squeeze your shoulder blades, then lower with control"],
  },
  row_seated: {
    view: "side", anchor: [106, 86], kneeBend: 1, elbowBend: 1,
    scene: [...seat(20, 36, 88), { kind: "line", from: [90, 74], to: [90, 100], w: 4 }],
    a: { hip: [40, 86], torso: 176, handRel: [29, 6], ankle: [84, 88], toe: [87, 80] },
    b: { hip: [40, 86], torso: 184, handRel: [7, 14], ankle: [84, 88], toe: [87, 80] },
    cues: ["Sit tall, slight bend in your knees", "Pull the handle to your stomach", "Squeeze your shoulder blades together, then reach forward slowly"],
  },
  pulldown: {
    view: "side", anchor: [54, 2], kneeBend: -1, elbowBend: 1,
    scene: seat(38, 30, 86),
    a: { hip: [52, 84], torso: 186, hand: [52, 22], knee: [70, 80], ankle: [74, 104], toe: [82, 107] },
    b: { hip: [52, 84], torso: 190, hand: [56, 50], knee: [70, 80], ankle: [74, 104], toe: [82, 107] },
    cues: ["Grip a little wider than your shoulders", "Pull the bar to your upper chest, leaning back slightly", "Let your arms straighten fully at the top"],
  },
  pullup: {
    view: "side", kneeBend: 1, elbowBend: -1,
    scene: pullBar(6),
    a: { hip: [60, 69], torso: 178, hand: [62, 8], ankle: [54, 104], toe: [57, 108] },
    b: { hip: [60, 51], torso: 178, hand: [62, 8], ankle: [54, 86], toe: [57, 90] },
    cues: ["Start from a full hang", "Pull until your chin is over the bar", "Lower all the way down with control"],
  },
  press_overhead: {
    view: "side", elbowBend: -1,
    a: { ...STAND, torso: 180, handRel: [7, 0] },
    b: { ...STAND, torso: 181, handRel: [1, -31] },
    cues: ["Squeeze your glutes and brace your core", "Press straight up, moving your head back out of the way", "Finish with the weight over the middle of your foot"],
  },
  press_seated: {
    view: "side", elbowBend: -1,
    scene: seat(36, 28, 84, [[38, 84], [38, 44]]),
    a: { hip: [47, 82], torso: 181, handRel: [6, 1], knee: [67, 82], ankle: [69, 106], toe: [77, 108] },
    b: { hip: [47, 82], torso: 181, handRel: [1, -31], knee: [67, 82], ankle: [69, 106], toe: [77, 108] },
    cues: ["Back against the pad, weights at shoulder height", "Press up until your arms are straight", "Lower to about chin height"],
  },
  raise_front: {
    view: "side", elbowBend: 1,
    a: { ...STAND, torso: 179, handRel: HANG },
    b: { ...STAND, torso: 179, handRel: [30, -1] },
    cues: ["Arms almost straight", "Raise the weight in front of you to shoulder height", "Lower slowly without swinging"],
  },
  raise_lateral: {
    view: "front", elbowBend: -1,
    a: { shoulderY: 40, hipY: 70, handRel: [4, 30] },
    b: { shoulderY: 40, hipY: 70, handRel: [29, 3] },
    cues: ["Slight bend in your elbows", "Raise your arms out to the sides up to shoulder height", "Lead with your elbows, not your hands"],
  },
  upright_row: {
    view: "front", elbowBend: 1,
    a: { shoulderY: 40, hipY: 70, handRel: [-8, 29], elbowRel: [1, 16] },
    b: { shoulderY: 40, hipY: 70, handRel: [-8, -3], elbowRel: [13, -8] },
    cues: ["Hands about shoulder-width apart", "Pull the weight up close to your body, elbows leading", "Stop around chest height if your shoulders complain"],
  },
  shrug: {
    view: "front", elbowBend: -1,
    a: { shoulderY: 40, hipY: 70, handRel: [3, 31] },
    b: { shoulderY: 34, hipY: 70, handRel: [3, 31] },
    cues: ["Arms straight, weights at your sides", "Lift your shoulders straight up towards your ears", "Hold for a second, then lower"],
  },
  curl: {
    view: "side", elbowBend: 1,
    a: { ...STAND, torso: 179, elbowRel: [1, 16], handRel: [2, 31] },
    b: { ...STAND, torso: 179, elbowRel: [1, 16], handRel: [11, 5] },
    cues: ["Elbows stay pinned at your sides", "Curl the weight up towards your shoulders", "Lower all the way down slowly"],
  },
  pushdown: {
    view: "side", anchor: [76, 2], elbowBend: 1,
    a: { ...STAND, torso: 172, elbowRel: [1, 16], handRel: [15, 9] },
    b: { ...STAND, torso: 172, elbowRel: [1, 16], handRel: [3, 31] },
    cues: ["Elbows tucked at your sides and still", "Push down until your arms are straight", "Let your forearms come back up slowly"],
  },
  triceps_overhead: {
    view: "side", anchor: [20, 106], elbowBend: 1,
    a: { ...STAND, torso: 178, elbowRel: [3, -16], handRel: [-8, -6] },
    b: { ...STAND, torso: 178, elbowRel: [3, -16], handRel: [4, -31] },
    cues: ["Elbows pointing up, close to your head", "Lower the weight behind your head", "Straighten your arms fully at the top"],
  },
  skull: {
    view: "side", kneeBend: -1, elbowBend: 1,
    scene: flatBench(22, 66),
    a: { hip: [70, 78], torso: -90, elbowRel: [-3, -16], handRel: [-14, -9], ankle: [94, 106], toe: [102, 108] },
    b: { hip: [70, 78], torso: -90, elbowRel: [-3, -16], handRel: [-2, -31], ankle: [94, 106], toe: [102, 108] },
    cues: ["Arms straight up over your shoulders", "Bend only at the elbows to lower the weight towards your forehead", "Straighten your arms without moving your upper arms"],
  },
  triceps_kickback: {
    view: "side", kneeBend: -1,
    a: { hip: [40, 75], ankle: [55, 106], toe: [63, 108], torso: 110, elbowRel: [-15, 6], handRel: [-15, 21] },
    b: { hip: [40, 75], ankle: [55, 106], toe: [63, 108], torso: 110, elbowRel: [-15, 6], handRel: [-29, 11] },
    cues: ["Hinge forward, upper arm along your side", "Straighten your arm back until it's in line with your body", "Only your forearm moves"],
  },
  face_pull: {
    view: "side", anchor: [106, 32], elbowBend: -1,
    a: { ...STAND, torso: 178, handRel: [30, -5] },
    b: { ...STAND, torso: 182, handRel: [6, -8] },
    cues: ["Rope at face height", "Pull towards your face, hands moving apart", "Finish with elbows high and shoulders squeezed back"],
  },
  rear_delt_bent: {
    view: "side", kneeBend: -1, elbowBend: 1,
    a: { hip: [40, 75], ankle: [55, 106], toe: [63, 108], torso: 106, handRel: [1, 31] },
    b: { hip: [40, 75], ankle: [55, 106], toe: [63, 108], torso: 106, handRel: [-6, 18] },
    cues: ["Hinge forward with a flat back", "Raise your arms out to the sides, elbows soft", "Squeeze the backs of your shoulders, then lower"],
  },
  straight_arm: {
    view: "side", anchor: [96, 2], elbowBend: 1,
    a: { ...STAND, torso: 162, handRel: [25, -18] },
    b: { ...STAND, torso: 162, handRel: [8, 30] },
    cues: ["Arms straight, slight lean forward", "Sweep the bar down to your thighs using your back", "Let it rise slowly to eye level"],
  },
  leg_raise_hang: {
    view: "side", straightLegs: true, elbowBend: -1,
    scene: pullBar(6),
    a: { hip: [60, 69], torso: 178, hand: [62, 8], ankle: [61, 106], toe: [68, 107] },
    b: { hip: [61, 67], torso: 174, hand: [62, 8], ankle: [99, 68], toe: [101, 60] },
    cues: ["Hang with straight arms; don't swing", "Raise your legs until they're level with your hips", "Lower slowly"],
  },
  knee_raise_hang: {
    view: "side", elbowBend: -1,
    scene: pullBar(6),
    a: { hip: [60, 69], torso: 178, hand: [62, 8], knee: [61, 89], ankle: [60, 106], toe: [67, 107] },
    b: { hip: [61, 67], torso: 174, hand: [62, 8], knee: [79, 58], ankle: [77, 77], toe: [84, 79] },
    cues: ["Hang with straight arms", "Bring your knees up towards your chest", "Lower with control"],
  },
  crunch: {
    view: "side", kneeBend: -1, elbowBend: 1,
    a: { hip: [62, 103], torso: -90, handRel: [-9, -6], ankle: [88, 105], toe: [96, 108] },
    b: { hip: [62, 103], torso: -122, handRel: [-9, -6], ankle: [88, 105], toe: [96, 108] },
    cues: ["Lie on your back, knees bent", "Curl your shoulders off the floor using your abs", "Don't pull on your neck"],
  },
  leg_raise_lying: {
    view: "side", straightLegs: true, elbowBend: -1,
    a: { hip: [62, 103], torso: -90, hand: [50, 106], ankle: [100, 103], toe: [102, 96] },
    b: { hip: [62, 103], torso: -90, hand: [50, 106], ankle: [66, 65], toe: [73, 63] },
    cues: ["Lower back pressed into the floor", "Raise your straight legs up to vertical", "Lower slowly without arching your back"],
  },
  mountain: {
    view: "side", elbowBend: -1, kneeBend: -1, knee2Bend: -1,
    a: { hip: [48, 89], torso: 112, hand: [77, 108], ankle: [12, 104], toe: [9, 108], ankle2: [50, 99], toe2: [56, 104] },
    b: { hip: [48, 89], torso: 112, hand: [77, 108], ankle: [50, 99], toe: [56, 104], ankle2: [12, 104], toe2: [9, 108] },
    cues: ["Start in a push-up position", "Drive one knee towards your chest, then switch quickly", "Keep your hips level"],
  },
  plank: {
    view: "side",
    a: { hip: [46, 94], torso: 100, elbow: [76, 104], hand: [91, 105], ankle: [10, 103], toe: [7, 108] },
    b: { hip: [46, 93], torso: 100, elbow: [76, 104], hand: [91, 105], ankle: [10, 103], toe: [7, 108] },
    cues: ["Forearms under your shoulders", "Body in one straight line, glutes and abs tight", "Breathe steadily and hold"],
  },
  ab_wheel: {
    view: "side", prop: "wheel",
    a: { hip: [44, 82], torso: 135, hand: [70, 98], knee: [44, 104], ankle: [26, 105], toe: [22, 108] },
    b: { hip: [52, 92], torso: 100, hand: [109, 98], knee: [44, 104], ankle: [26, 105], toe: [22, 108] },
    cues: ["Kneel with the wheel under your shoulders", "Roll forward as far as you can with a flat back", "Pull back using your abs"],
  },
  cable_crunch: {
    view: "side", anchor: [72, 2], elbowBend: -1,
    a: { hip: [42, 82], torso: 160, handRel: [6, -6], knee: [44, 104], ankle: [24, 105], toe: [20, 108] },
    b: { hip: [40, 84], torso: 96, handRel: [6, -4], knee: [44, 104], ankle: [24, 105], toe: [20, 108] },
    cues: ["Kneel, rope held beside your head", "Curl down, bringing your elbows towards your knees", "Keep your hips still; it's your abs that move"],
  },
  back_ext: {
    view: "side", elbowBend: 1, prop: "none",
    scene: [{ kind: "line", from: [40, 62], to: [62, 82], w: 8 }, { kind: "line", from: [50, 72], to: [50, FLOOR], w: 3 }, { kind: "line", from: [18, 104], to: [32, 100], w: 4 }],
    a: { hip: [55, 72], torso: 25, head: 20, handRel: [5, 3], ankle: [26, 100], toe: [24, 107] },
    b: { hip: [55, 72], torso: 134, head: 0, handRel: [5, 3], ankle: [26, 100], toe: [24, 107] },
    cues: ["Hips on the pad, heels locked in", "Lower your upper body with a flat back", "Rise until your body is in a straight line; don't over-arch"],
  },
  kickback_glute: {
    view: "side", anchor: [6, 106], loadAt: "ankle", elbowBend: 1, kneeBend: -1, knee2Bend: -1,
    scene: [{ kind: "line", from: [80, 40], to: [80, FLOOR], w: 4 }],
    a: { hip: [52, 70], torso: 160, hand: [79, 64], ankle: [49, 105], toe: [56, 108], ankle2: [54, 106], toe2: [62, 108] },
    b: { hip: [52, 70], torso: 152, hand: [79, 64], ankle: [17, 88], toe: [13, 95], ankle2: [54, 106], toe2: [62, 108] },
    cues: ["Hold on for balance, slight lean forward", "Push your leg straight back by squeezing your glute", "Don't arch your lower back"],
  },
} satisfies Record<string, Motion>;

export type MotionId = keyof typeof MOTIONS;

/** The motion for an exercise's pattern, or null if it has none. */
export const motionFor = (pattern?: string | null): Motion | null =>
  pattern && pattern in MOTIONS ? (MOTIONS[pattern as MotionId] as Motion) : null;

// ---------- Muscle highlighting ----------

export type Highlight = "primary" | "secondary" | null;

/** Which parts of the figure to tint for an exercise's primary and secondary muscles. */
export function highlights(primary: string[], secondary: string[]) {
  const level = (...muscles: Muscle[]): Highlight =>
    muscles.some((m) => primary.includes(m)) ? "primary" : muscles.some((m) => secondary.includes(m)) ? "secondary" : null;
  return {
    chest: level("chest", "back"),
    abs: level("abs"),
    shoulders: level("shoulders"),
    upperArm: level("biceps", "triceps"),
    forearm: null as Highlight,
    thigh: level("quads", "hamstrings"),
    glutes: level("glutes"),
    shin: level("calves"),
  };
}
