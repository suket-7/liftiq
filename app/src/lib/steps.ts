import { Pedometer } from "expo-sensors";
import { Platform } from "react-native";
import { api } from "./api";
import { localDate } from "./date";

/**
 * Reads step counts from the phone's motion sensor and uploads daily totals.
 * iOS keeps 7 days of step history, so we sync each of the last 7 days.
 * Android (and Expo Go on Android) can't read history - users enter steps
 * manually there until Health Connect is added in a development build.
 */
export async function syncSteps(): Promise<{ ok: boolean; today?: number; reason?: string }> {
  if (Platform.OS !== "ios") return { ok: false, reason: "Automatic steps are iPhone-only for now. Enter steps manually." };
  if (!(await Pedometer.isAvailableAsync())) return { ok: false, reason: "Step counting isn't available on this device." };
  const perm = await Pedometer.requestPermissionsAsync();
  if (!perm.granted) return { ok: false, reason: "Motion & Fitness permission is off. Enable it in Settings." };

  const days: { date: string; steps: number }[] = [];
  const now = new Date();
  for (let i = 6; i >= 0; i--) {
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
    const end = i === 0 ? now : new Date(now.getFullYear(), now.getMonth(), now.getDate() - i + 1);
    try {
      const { steps } = await Pedometer.getStepCountAsync(start, end);
      days.push({ date: localDate(start), steps });
    } catch {
      // A day outside the stored window: skip it.
    }
  }
  if (days.length) await api("PUT", "/steps", { days, source: "iphone" });
  return { ok: true, today: days.at(-1)?.steps };
}
