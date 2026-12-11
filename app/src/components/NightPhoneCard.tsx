import Ionicons from "@expo/vector-icons/Ionicons";
import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { Alert, AppState, View } from "react-native";
import { Button, Card, CardHeader, ListRow, Row, T } from "@/components/ui";
import {
  hasUsageAccess, isNightPhoneOn, lastNightPhone, nightPhoneSupported, openUsageAccessSettings, setNightPhone, syncNightPhone, type NightPhone,
} from "@/lib/nightPhone";
import { colors, section } from "@/lib/theme";

const clock = (ms: number) => new Date(ms).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
const hm = (min: number) => (min >= 60 ? `${Math.floor(min / 60)} h ${min % 60} min` : `${min} min`);

/**
 * "Phone at night" on the Recovery tab (Android builds only). Explains what it reads, asks first, then shows
 * last night's screen time, pickups, longest phone-free stretch and top apps.
 */
export function NightPhoneCard({ onSynced }: { onSynced?: () => void }) {
  const [on, setOn] = useState<boolean | null>(null);
  const [night, setNight] = useState<NightPhone | null>(null);

  const refresh = useCallback(async () => {
    const enabled = await isNightPhoneOn();
    setOn(enabled);
    if (!enabled) return;
    setNight(await lastNightPhone());
    try {
      const r = await syncNightPhone();
      if (r) { setNight(r); onSynced?.(); }
    } catch { /* keep the last result */ }
  }, [onSynced]);

  useFocusEffect(useCallback(() => {
    if (!nightPhoneSupported) return;
    void refresh();
    // Coming back from the Settings screen where usage access is turned on.
    const sub = AppState.addEventListener("change", (s) => {
      if (s !== "active") return;
      void (async () => {
        if (hasUsageAccess() && !(await isNightPhoneOn())) await setNightPhone(true);
        void refresh();
      })();
    });
    return () => sub.remove();
  }, [refresh]));

  if (!nightPhoneSupported || on === null) return null;

  function turnOn() {
    Alert.alert(
      "Count phone use as lost sleep?",
      "LiftIQ will read when your screen was on and which apps you used between bedtime and waking up. "
        + "App names stay on this phone. Only the totals (minutes, pickups, longest phone-free stretch) are saved to your account.\n\n"
        + "Next, Android opens Usage access: find LiftIQ and switch it on.",
      [{ text: "Not now", style: "cancel" }, { text: "Continue", onPress: () => openUsageAccessSettings() }],
    );
  }

  function turnOff() {
    Alert.alert("Stop tracking phone use at night?", "LiftIQ deletes the saved totals. To fully revoke access, also switch LiftIQ off in Settings → Usage access.", [
      { text: "Cancel", style: "cancel" },
      { text: "Stop", style: "destructive", onPress: async () => { await setNightPhone(false); setNight(null); setOn(false); onSynced?.(); } },
    ]);
  }

  if (!on) {
    return (
      <Card>
        <CardHeader icon="phone-portrait" color={section.recovery} title="Phone at night" subtitle="Scrolling reels at 2 am isn't sleep" />
        <T variant="small">
          Your sleep log says when you went to bed, not whether you were asleep. Turn this on and LiftIQ subtracts the time your phone was in use
          during the night, plus time to fall back asleep after each pickup, from your sleep, so readiness reflects your real night.
        </T>
        <Button title="Turn on" icon="moon" onPress={turnOn} />
      </Card>
    );
  }

  const lost = night ? Math.min(night.screenMinutes + 10 * night.pickups, Math.round(((night.to - night.from) / 60000) * 0.8)) : 0;
  return (
    <Card>
      <CardHeader icon="phone-portrait" color={section.recovery} title="Phone at night"
        subtitle={night ? `${clock(night.from)} – ${clock(night.to)}` : "Checks each morning"} />
      {night ? (
        <>
          <Row style={{ gap: 10 }}>
            {[
              { label: "Screen on", value: hm(night.screenMinutes), bad: night.screenMinutes >= 15 },
              { label: "Pickups", value: String(night.pickups), bad: night.pickups >= 3 },
              { label: "Longest stretch", value: hm(night.longestDarkMinutes), bad: night.longestDarkMinutes < 240 },
            ].map((s) => (
              <View key={s.label} style={{ flex: 1, backgroundColor: colors.cardAlt, borderRadius: 12, padding: 10, gap: 2 }}>
                <T variant="label">{s.label}</T>
                <T variant="h3" color={s.bad ? colors.warn : colors.primary}>{s.value}</T>
              </View>
            ))}
          </Row>
          {lost >= 5 ? <T variant="small">About <T variant="small" color={colors.text}>{hm(lost)}</T> taken off last night&apos;s sleep in your readiness score.</T>
            : <T variant="small" color={colors.primary}>A phone-free night. Nice.</T>}
          {night.apps.length ? (
            <View style={{ gap: 4 }}>
              <T variant="label">Most used (only on this phone)</T>
              {night.apps.map((a) => (
                <Row key={a.package} style={{ justifyContent: "space-between" }}>
                  <Row style={{ gap: 6, flex: 1 }}>
                    <Ionicons name="apps-outline" size={14} color={colors.muted} />
                    <T variant="small" color={colors.text} numberOfLines={1} style={{ flex: 1 }}>{a.label}</T>
                  </Row>
                  <T variant="small">{hm(a.minutes)}</T>
                </Row>
              ))}
            </View>
          ) : null}
        </>
      ) : <T variant="small">Your first result appears tomorrow morning. The night window comes from your check-in&apos;s bed and wake times (11 pm to 7 am until you log them).</T>}
      <ListRow first icon="close-circle-outline" label="Stop tracking phone use at night" onPress={turnOff} />
    </Card>
  );
}
