import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Notifications from "expo-notifications";
import { Platform } from "react-native";

/**
 * Local reminders, scheduled on the phone itself (no server, no push service).
 * Settings live on the device; saving them cancels and re-schedules everything.
 */

export interface Time { hour: number; minute: number }
export interface ReminderSettings {
  checkin: { on: boolean; time: Time };
  weighIn: { on: boolean; time: Time };
  meals: { on: boolean; lunch: Time; dinner: Time };
  workout: { on: boolean; time: Time; /** 1 = Sunday … 7 = Saturday */ days: number[] };
  water: { on: boolean; from: number; to: number; /** hours between reminders */ every: number };
  restTimer: boolean;
}

export const DEFAULT_REMINDERS: ReminderSettings = {
  checkin: { on: true, time: { hour: 7, minute: 30 } },
  weighIn: { on: false, time: { hour: 7, minute: 0 } },
  meals: { on: false, lunch: { hour: 14, minute: 0 }, dinner: { hour: 21, minute: 30 } },
  workout: { on: false, time: { hour: 18, minute: 0 }, days: [2, 4, 6] },
  water: { on: false, from: 9, to: 21, every: 2 },
  restTimer: true,
};

const KEY = "liftiq_reminders";
const CHANNEL = "reminders";
const REST_CHANNEL = "rest-timer";
export const remindersSupported = Platform.OS !== "web";

// Show reminders even when the app is open (as a banner).
if (remindersSupported) {
  Notifications.setNotificationHandler({
    // The rest alert is for a locked phone; with the app open, the in-app timer already buzzes.
    handleNotification: async (n) => {
      const rest = n.request.content.data?.kind === "rest";
      return { shouldShowBanner: !rest, shouldShowList: !rest, shouldPlaySound: !rest, shouldSetBadge: false };
    },
  });
}

export async function loadReminders(): Promise<ReminderSettings> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    return raw ? { ...DEFAULT_REMINDERS, ...JSON.parse(raw) } : DEFAULT_REMINDERS;
  } catch {
    return DEFAULT_REMINDERS;
  }
}

/** Asks for permission if needed. Returns false if the user said no. */
export async function ensurePermission(): Promise<boolean> {
  if (!remindersSupported) return false;
  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return true;
  if (!current.canAskAgain) return false;
  return (await Notifications.requestPermissionsAsync()).granted;
}

// Android notification importance (AndroidImportance.DEFAULT and .HIGH in expo-notifications).
type Importance = Parameters<typeof Notifications.setNotificationChannelAsync>[1]["importance"];
const IMPORTANCE_DEFAULT = 5 as Importance;
const IMPORTANCE_HIGH = 6 as Importance;

async function ensureChannels() {
  if (Platform.OS !== "android") return;
  await Notifications.setNotificationChannelAsync(CHANNEL, { name: "Reminders", importance: IMPORTANCE_DEFAULT });
  await Notifications.setNotificationChannelAsync(REST_CHANNEL, { name: "Rest timer", importance: IMPORTANCE_HIGH, vibrationPattern: [0, 250, 120, 250] });
}

const daily = (t: Time, title: string, body: string) => Notifications.scheduleNotificationAsync({
  content: { title, body },
  trigger: { type: Notifications.SchedulableTriggerInputTypes.DAILY, hour: t.hour, minute: t.minute, channelId: CHANNEL },
});

/** Saves the settings and re-schedules every reminder to match them. */
export async function saveReminders(s: ReminderSettings) {
  await AsyncStorage.setItem(KEY, JSON.stringify(s));
  if (!remindersSupported) return;
  await Notifications.cancelAllScheduledNotificationsAsync();
  const anyOn = s.checkin.on || s.weighIn.on || s.meals.on || s.workout.on || s.water.on;
  if (!anyOn || !(await Notifications.getPermissionsAsync()).granted) return;
  await ensureChannels();
  if (s.checkin.on) await daily(s.checkin.time, "Morning check-in", "How did you sleep? 10 seconds to update today's readiness.");
  if (s.weighIn.on) await daily(s.weighIn.time, "Weigh-in", "Step on the scale before breakfast to keep your trend accurate.");
  if (s.meals.on) {
    await daily(s.meals.lunch, "Log your lunch", "Add lunch while you remember it.");
    await daily(s.meals.dinner, "Log your dinner", "Add dinner to see how close you got to today's targets.");
  }
  if (s.workout.on) {
    for (const weekday of s.workout.days) {
      await Notifications.scheduleNotificationAsync({
        content: { title: "Workout day", body: "Your next session is ready, with the weights to lift." },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.WEEKLY, weekday, hour: s.workout.time.hour, minute: s.workout.time.minute, channelId: CHANNEL },
      });
    }
  }
  if (s.water.on) {
    for (let h = s.water.from; h <= s.water.to; h += s.water.every) {
      await daily({ hour: h, minute: 0 }, "Time for water", "A glass now keeps you on track for today's goal.");
    }
  }
}

// ---------- Rest timer ----------

let restId: string | null = null;

/** Alerts when rest is over, even with the phone locked. Replaces any earlier rest alert. */
export async function scheduleRestAlert(endsAt: number) {
  if (!remindersSupported) return;
  await cancelRestAlert();
  const s = await loadReminders();
  if (!s.restTimer || !(await Notifications.getPermissionsAsync()).granted) return;
  await ensureChannels();
  const seconds = Math.round((endsAt - Date.now()) / 1000);
  if (seconds < 5) return;
  restId = await Notifications.scheduleNotificationAsync({
    content: { title: "Rest's over", body: "Time for your next set.", data: { kind: "rest" } },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds, channelId: REST_CHANNEL },
  });
}

export async function cancelRestAlert() {
  if (!remindersSupported || !restId) return;
  const id = restId;
  restId = null;
  await Notifications.cancelScheduledNotificationAsync(id).catch(() => {});
}
