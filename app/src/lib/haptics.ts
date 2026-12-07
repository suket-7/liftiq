import * as Haptics from "expo-haptics";
import { Platform } from "react-native";

/** Small vibrations that confirm a tap. Never throws: some phones have no vibration motor. */
const run = (fn: () => Promise<void>) => { if (Platform.OS !== "web") fn().catch(() => {}); };

export const haptic = {
  /** A button press. */
  tap: () => run(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)),
  /** Choosing an option, e.g. a chip. */
  select: () => run(() => Haptics.selectionAsync()),
  /** Something worked: a set ticked, food saved, workout finished. */
  success: () => run(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)),
  /** Something failed. */
  error: () => run(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error)),
  /** Heavier thump, e.g. the rest timer ending. */
  heavy: () => run(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy)),
};
