import { useEffect, useState, type ComponentProps } from "react";
import { Linking, Switch, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { Button, Card, CardHeader, Chips, EmptyState, IconButton, Loading, Row, Screen, T } from "@/components/ui";
import { haptic } from "@/lib/haptics";
import { DEFAULT_REMINDERS, ensurePermission, loadReminders, remindersSupported, saveReminders, type ReminderSettings, type Time } from "@/lib/reminders";
import { colors, section } from "@/lib/theme";
import { useToast } from "@/lib/toast";

type IconName = ComponentProps<typeof Ionicons>["name"];

const fmt = (t: Time) => {
  const h = t.hour % 12 || 12;
  return `${h}:${String(t.minute).padStart(2, "0")} ${t.hour < 12 ? "am" : "pm"}`;
};
const shift = (t: Time, minutes: number): Time => {
  const m = (((t.hour * 60 + t.minute + minutes) % 1440) + 1440) % 1440;
  return { hour: Math.floor(m / 60), minute: m % 60 };
};
const WEEKDAYS = [{ label: "S", value: 1 }, { label: "M", value: 2 }, { label: "T", value: 3 }, { label: "W", value: 4 }, { label: "T", value: 5 }, { label: "F", value: 6 }, { label: "S", value: 7 }];

/** Turn each reminder on or off and choose its time. Changes save straight away. */
export default function Reminders() {
  const toast = useToast();
  const [s, setS] = useState<ReminderSettings | null>(null);
  const [blocked, setBlocked] = useState(false);

  useEffect(() => { void loadReminders().then(setS); }, []);

  if (!remindersSupported) {
    return <Screen><Card><EmptyState icon="notifications-off-outline" title="Reminders work in the phone app" text="Open LiftIQ on your phone to set reminders." /></Card></Screen>;
  }
  if (!s) return <Loading />;

  async function update(next: ReminderSettings, turningOn = false) {
    if (turningOn && !(await ensurePermission())) {
      setBlocked(true);
      toast("Allow notifications for LiftIQ in your phone's settings first", "error");
      return;
    }
    setS(next);
    try {
      await saveReminders(next);
    } catch (e) {
      toast((e as Error).message, "error");
    }
  }

  const toggle = <K extends keyof ReminderSettings>(key: K, value: ReminderSettings[K]) => {
    const turningOn = typeof value === "object" && value !== null && "on" in value ? Boolean((value as { on: boolean }).on) : value === true;
    void update({ ...s, [key]: value }, turningOn);
  };

  return (
    <Screen>
      <T variant="small">Reminders are set on this phone and work without internet. Turn on only the ones you find useful.</T>
      {blocked ? (
        <Card>
          <CardHeader icon="notifications-off" color={colors.warn} title="Notifications are off" subtitle="Turn them on for LiftIQ in Settings" />
          <Button title="Open settings" icon="settings-outline" variant="secondary" onPress={() => void Linking.openSettings()} />
        </Card>
      ) : null}

      <Card>
        <ReminderRow icon="sunny" color={section.recovery} title="Morning check-in" detail="Sleep and how you feel" on={s.checkin.on}
          onToggle={(on) => toggle("checkin", { ...s.checkin, on })} />
        {s.checkin.on ? <TimeRow label="At" value={s.checkin.time} onChange={(time) => toggle("checkin", { ...s.checkin, time })} /> : null}
      </Card>

      <Card>
        <ReminderRow icon="scale" color={section.progress} title="Weigh-in" detail="Before breakfast is most accurate" on={s.weighIn.on}
          onToggle={(on) => toggle("weighIn", { ...s.weighIn, on })} />
        {s.weighIn.on ? <TimeRow label="At" value={s.weighIn.time} onChange={(time) => toggle("weighIn", { ...s.weighIn, time })} /> : null}
      </Card>

      <Card>
        <ReminderRow icon="restaurant" color={section.food} title="Log your meals" detail="A nudge after lunch and dinner" on={s.meals.on}
          onToggle={(on) => toggle("meals", { ...s.meals, on })} />
        {s.meals.on ? (
          <>
            <TimeRow label="Lunch" value={s.meals.lunch} onChange={(lunch) => toggle("meals", { ...s.meals, lunch })} />
            <TimeRow label="Dinner" value={s.meals.dinner} onChange={(dinner) => toggle("meals", { ...s.meals, dinner })} />
          </>
        ) : null}
      </Card>

      <Card>
        <ReminderRow icon="barbell" color={section.train} title="Workout days" detail="On the days you train" on={s.workout.on}
          onToggle={(on) => toggle("workout", { ...s.workout, on })} />
        {s.workout.on ? (
          <>
            <Row style={{ justifyContent: "space-between" }}>
              {WEEKDAYS.map((d) => {
                const on = s.workout.days.includes(d.value);
                return (
                  <Button key={d.value} title={d.label} variant={on ? "primary" : "secondary"} style={{ width: 40, height: 40, paddingHorizontal: 0 }}
                    accessibilityHint={on ? "Selected" : "Not selected"}
                    onPress={() => toggle("workout", { ...s.workout, days: on ? s.workout.days.filter((x) => x !== d.value) : [...s.workout.days, d.value].sort() })} />
                );
              })}
            </Row>
            <TimeRow label="At" value={s.workout.time} onChange={(time) => toggle("workout", { ...s.workout, time })} />
          </>
        ) : null}
      </Card>

      <Card>
        <ReminderRow icon="water" color={colors.accent} title="Drink water" detail="Through the day" on={s.water.on}
          onToggle={(on) => toggle("water", { ...s.water, on })} />
        {s.water.on ? (
          <>
            <T variant="label">Every</T>
            <Chips options={[{ label: "1 hour", value: 1 }, { label: "2 hours", value: 2 }, { label: "3 hours", value: 3 }]} value={s.water.every}
              onChange={(every) => toggle("water", { ...s.water, every })} />
            <TimeRow label="From" value={{ hour: s.water.from, minute: 0 }} step={60} onChange={(t) => toggle("water", { ...s.water, from: Math.min(t.hour, s.water.to) })} />
            <TimeRow label="Until" value={{ hour: s.water.to, minute: 0 }} step={60} onChange={(t) => toggle("water", { ...s.water, to: Math.max(t.hour, s.water.from) })} />
          </>
        ) : null}
      </Card>

      <Card>
        <ReminderRow icon="timer" color={section.train} title="Rest timer alert" detail="Buzzes when rest is over, even with the phone locked" on={s.restTimer}
          onToggle={(on) => toggle("restTimer", on)} />
      </Card>

      <Button title="Reset to defaults" variant="ghost" onPress={() => void update(DEFAULT_REMINDERS)} />
    </Screen>
  );
}

function ReminderRow({ icon, color, title, detail, on, onToggle }: { icon: IconName; color: string; title: string; detail: string; on: boolean; onToggle: (on: boolean) => void }) {
  return (
    <CardHeader icon={icon} color={color} title={title} subtitle={detail}
      right={
        <Switch
          value={on}
          onValueChange={(v) => { haptic.select(); onToggle(v); }}
          trackColor={{ false: colors.border, true: colors.primary }}
          thumbColor={colors.text}
          accessibilityLabel={`${title} reminder`}
        />
      } />
  );
}

function TimeRow({ label, value, onChange, step = 15 }: { label: string; value: Time; onChange: (t: Time) => void; step?: number }) {
  return (
    <Row style={{ justifyContent: "space-between" }}>
      <T variant="label">{label}</T>
      <Row style={{ gap: 6 }}>
        <IconButton icon="remove" label={`${label} earlier`} size={18} style={{ backgroundColor: colors.cardAlt }} onPress={() => onChange(shift(value, -step))} />
        <View style={{ minWidth: 86, alignItems: "center" }}><T variant="h3">{fmt(value)}</T></View>
        <IconButton icon="add" label={`${label} later`} size={18} style={{ backgroundColor: colors.cardAlt }} onPress={() => onChange(shift(value, step))} />
      </Row>
    </Row>
  );
}
