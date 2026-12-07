import { useEffect, useMemo, useState } from "react";
import { View } from "react-native";
import Svg, { Circle, Line, Rect } from "react-native-svg";
import type { Exercise } from "@/lib/api";
import { drawFrame, type Palette } from "@/lib/exerciseDraw";
import { motionFor, repPhase } from "@/lib/exerciseMotion";
import { useReducedMotion } from "@/lib/motion";
import { colors } from "@/lib/theme";

const PALETTE: Palette = {
  body: colors.text, far: colors.faint, primary: colors.primary, secondary: "#2F8F57",
  load: colors.accent, scene: "#3A4658", cable: colors.muted, bg: colors.bg,
};
/** One rep (down and back up) takes this long. */
const REP_MS = 2600;

/**
 * An exercise drawn as a moving figure, with the muscles it works tinted green
 * (bright = main muscles, dark = helpers). `animate={false}` shows a still frame, for lists.
 */
export function ExerciseFigure({ exercise, size = 160, animate = true }: {
  exercise: Pick<Exercise, "pattern" | "equipment" | "primary" | "secondary" | "name">; size?: number; animate?: boolean;
}) {
  const reduced = useReducedMotion();
  const motion = motionFor(exercise.pattern);
  const playing = animate && !reduced && !!motion;
  const [t, setT] = useState(1);

  useEffect(() => {
    if (!playing) return;
    let frame = 0;
    const start = Date.now();
    const tick = () => {
      setT(repPhase((Date.now() - start) / REP_MS));
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing]);

  const shapes = useMemo(
    () => (motion ? drawFrame(motion, playing ? t : 1, exercise.equipment, exercise.primary, exercise.secondary, PALETTE) : []),
    [motion, playing, t, exercise.equipment, exercise.primary, exercise.secondary],
  );

  if (!motion) return <View style={{ width: size, height: size }} />;
  return (
    <View
      style={{ width: size, height: size, borderRadius: size / 8, backgroundColor: colors.bg, overflow: "hidden" }}
      accessible
      accessibilityRole="image"
      accessibilityLabel={`Animation of ${exercise.name}`}
    >
      <Svg width={size} height={size} viewBox="0 0 120 120">
        {shapes.map((s, i) => {
          if (s.t === "line") return <Line key={i} x1={s.a[0]} y1={s.a[1]} x2={s.b[0]} y2={s.b[1]} stroke={s.c} strokeWidth={s.w} strokeLinecap="round" opacity={s.o ?? 1} />;
          if (s.t === "circle") return <Circle key={i} cx={s.p[0]} cy={s.p[1]} r={s.r} fill={s.fill} stroke={s.stroke} strokeWidth={s.sw ?? 0} opacity={s.o ?? 1} />;
          return <Rect key={i} x={s.x} y={s.y} width={s.w} height={s.h} rx={s.r ?? 0} fill={s.fill} opacity={s.o ?? 1} />;
        })}
      </Svg>
    </View>
  );
}
