import { useEffect, useState } from "react";
import { AccessibilityInfo } from "react-native";

/** The phone's "Reduce motion" setting. Animations are skipped when it's on. */
let reduced = false;
const listeners = new Set<(v: boolean) => void>();
AccessibilityInfo.isReduceMotionEnabled().then((v) => { reduced = v; listeners.forEach((l) => l(v)); }).catch(() => {});
AccessibilityInfo.addEventListener("reduceMotionChanged", (v) => { reduced = v; listeners.forEach((l) => l(v)); });

export function useReducedMotion() {
  const [value, setValue] = useState(reduced);
  useEffect(() => {
    listeners.add(setValue);
    return () => { listeners.delete(setValue); };
  }, []);
  return value;
}
