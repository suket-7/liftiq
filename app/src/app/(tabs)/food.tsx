import Ionicons from "@expo/vector-icons/Ionicons";
import { router } from "expo-router";
import { useState } from "react";
import { Alert, View } from "react-native";
import { Bar, Button, Card, CardHeader, Chips, CountUp, IconButton, Input, Loading, Ring, Row, Screen, Sheet, Stepper, T, Tap } from "@/components/ui";
import { WaterCard } from "@/components/WaterCard";
import { SyncStatus } from "@/components/SyncStatus";
import { api, type FoodEntry, type Meal, type Nutrients, type Targets } from "@/lib/api";
import { localDate, prettyDate, shiftDate } from "@/lib/date";
import { haptic } from "@/lib/haptics";
import { colors, section } from "@/lib/theme";
import { useToast } from "@/lib/toast";
import { newClientId, send, useOutbox } from "@/lib/outbox";
import { useApi } from "@/lib/useApi";

const MEALS: { key: Meal; label: string; icon: "sunny-outline" | "restaurant-outline" | "cafe-outline" | "moon-outline" }[] = [
  { key: "breakfast", label: "Breakfast", icon: "sunny-outline" },
  { key: "lunch", label: "Lunch", icon: "restaurant-outline" },
  { key: "snacks", label: "Snacks", icon: "cafe-outline" },
  { key: "dinner", label: "Dinner", icon: "moon-outline" },
];
const MEAL_CHIPS = MEALS.map((m) => ({ label: m.label, value: m.key }));

interface Day { date: string; entries: FoodEntry[]; totals: Nutrients; targets: Targets }

/** "2 × katori (150 g) · 300 g · 12 g protein" */
function entryDetail(e: FoodEntry) {
  if (e.servingLabel === "quick add") return `Quick add · ${Math.round(e.nutrients.protein)} g protein`;
  // "1 plate", "2 × egg", "3 × roti"
  const unit = e.servingLabel?.replace(/^1 /, "") ?? "";
  const portion = e.servingLabel && e.servingLabel !== "grams" ? (e.quantity === 1 ? `${e.servingLabel} · ` : `${e.quantity} × ${unit} · `) : "";
  return `${portion}${Math.round(e.grams)} g · ${Math.round(e.nutrients.protein)} g protein`;
}

export default function FoodTab() {
  const toast = useToast();
  const [date, setDate] = useState(localDate());
  const { data, error, loading, reload, stale } = useApi<Day>(`/nutrition/day?date=${date}`);
  // Entries logged without internet, shown until they're sent.
  const pending = useOutbox().flatMap((i) => (i.preview?.kind === "food" && i.preview.date === date ? [{ id: i.id, ...i.preview }] : []));
  const [showMicros, setShowMicros] = useState(false);
  const [editing, setEditing] = useState<FoodEntry | null>(null);
  const [quickMeal, setQuickMeal] = useState<Meal | null>(null);
  const [copying, setCopying] = useState<Meal | null>(null);
  const [saveMeal, setSaveMeal] = useState<{ meal: Meal; label: string } | null>(null);

  if (!data) return <Loading error={error} onRetry={reload} />;
  const t = data.targets;
  const totals = Object.fromEntries(Object.entries(data.totals).map(([k, v]) => [k, v + pending.reduce((n, p) => n + ((p.nutrients as Record<string, number>)[k] ?? 0), 0)])) as Nutrients;
  const left = Math.round(t.kcal - totals.kcal);
  const isToday = date >= localDate();

  async function copyYesterday(meal: Meal, label: string) {
    setCopying(meal);
    try {
      const r = await api<{ count: number }>("POST", "/nutrition/copy", { from: shiftDate(date, -1), to: date, meal });
      if (r.count) {
        toast(`Copied ${r.count} item${r.count === 1 ? "" : "s"} from yesterday's ${label.toLowerCase()}`);
        void reload();
      } else toast(`Nothing was logged for ${label.toLowerCase()} the day before`, "info");
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setCopying(null);
    }
  }

  return (
    <Screen refreshing={loading} onRefresh={reload}>
      <SyncStatus stale={stale} />
      <Row style={{ justifyContent: "space-between" }}>
        <IconButton icon="chevron-back" label="Previous day" onPress={() => setDate(shiftDate(date, -1))} />
        <Tap onPress={() => setDate(localDate())} disabled={isToday} accessibilityRole="button" accessibilityLabel={isToday ? `Showing today` : `Showing ${prettyDate(date)}. Tap to go to today.`}>
          <T variant="h3" style={{ textAlign: "center" }}>{prettyDate(date)}</T>
          {!isToday ? <T variant="small" color={colors.accent} style={{ textAlign: "center" }}>Back to today</T> : null}
        </Tap>
        <IconButton icon="chevron-forward" label="Next day" disabled={isToday} onPress={() => setDate(shiftDate(date, 1))} />
      </Row>

      <Card>
        <Row style={{ gap: 16 }}>
          <Ring value={totals.kcal} max={t.kcal} size={110} color={totals.kcal > t.kcal * 1.05 ? colors.danger : section.food}
            label={`${Math.abs(left)} calories ${left >= 0 ? "left" : "over"}`}>
            <CountUp value={Math.abs(left)} />
            <T variant="small">{left >= 0 ? "kcal left" : "kcal over"}</T>
          </Ring>
          <View style={{ flex: 1, gap: 8 }}>
            <Bar label="Protein" value={totals.protein} max={t.protein} unit="g" color={colors.protein} />
            <Bar label="Carbs" value={totals.carbs} max={t.carbs} unit="g" color={colors.carbs} />
            <Bar label="Fat" value={totals.fat} max={t.fat} unit="g" color={colors.fat} />
          </View>
        </Row>
        <T variant="small">
          Target {t.kcal.toLocaleString()} kcal · maintenance ~{t.tdee.toLocaleString()} kcal ({t.tdeeSource === "adaptive" ? "measured from your logs" : "an estimate until you've logged about 2 weeks"})
        </T>
      </Card>

      <WaterCard date={date} />

      <Card onPress={() => router.push("/guide")} accessibilityLabel="Eat smart: fasting mode, protein on a budget, festivals and weddings">
        <CardHeader icon="compass" color={section.food} title="Eat smart" subtitle="Fasting mode · protein on a budget · festivals"
          right={<Ionicons name="chevron-forward" size={18} color={colors.faint} />} />
      </Card>

      <Card onPress={() => setShowMicros((s) => !s)} accessibilityLabel={showMicros ? "Hide micronutrients" : "Show fiber and micronutrients"}>
        <CardHeader icon="leaf" color={colors.primary} title="Fibre & micronutrients" subtitle={showMicros ? "ICMR-NIN 2020 targets" : "Iron, calcium, B12, vitamin D, sodium…"}
          right={<Ionicons name={showMicros ? "chevron-up" : "chevron-down"} size={18} color={colors.faint} />} />
        <Bar label="Fiber" value={totals.fiber} max={t.fiber} unit="g" color={colors.primary} />
        {showMicros ? Object.entries(t.micros).map(([k, m]) => (
          <Bar key={k} label={m.label} value={totals[k as keyof Nutrients] ?? 0} max={m.amount} unit={m.unit} kind={m.kind} color={colors.accent} />
        )) : null}
        {showMicros ? <T variant="small" color={colors.faint}>Targets: ICMR-NIN 2020 RDAs. Food values are estimates.</T> : null}
      </Card>

      {MEALS.map((m) => {
        const waiting = pending.filter((p) => p.meal === m.key);
        const items = data.entries.filter((e) => e.meal === m.key);
        const kcal = Math.round([...items, ...waiting].reduce((n, e) => n + e.nutrients.kcal, 0));
        return (
          <Card key={m.key}>
            <CardHeader icon={m.icon} color={section.food} title={m.label} subtitle={items.length ? `${kcal} kcal · ${items.length} item${items.length === 1 ? "" : "s"}` : "Nothing logged yet"}
              right={
                <Row style={{ gap: 2 }}>
                  <IconButton icon="flash-outline" label={`Quick add calories to ${m.label}`} color={colors.muted} size={20} onPress={() => setQuickMeal(m.key)} />
                  <IconButton icon="camera-outline" label={`Log ${m.label} from a photo`} color={colors.muted} size={20} onPress={() => router.push(`/food/photo?meal=${m.key}&date=${date}`)} />
                  <IconButton icon="add" label={`Add food to ${m.label}`} filled size={20} onPress={() => router.push(`/food/add?meal=${m.key}&date=${date}`)} />
                </Row>
              } />
            {items.map((e) => (
              <Tap
                key={e._id}
                onPress={() => { haptic.tap(); setEditing(e); }}
                accessibilityRole="button"
                accessibilityLabel={`${e.foodName}, ${Math.round(e.nutrients.kcal)} calories. Tap to edit or remove.`}
                style={({ pressed }) => ({ paddingVertical: 8, paddingHorizontal: 10, marginHorizontal: -10, borderRadius: 10, backgroundColor: pressed ? colors.cardAlt : "transparent" })}
              >
                <Row style={{ justifyContent: "space-between" }}>
                  <T style={{ flex: 1 }} numberOfLines={1}>{e.foodName}</T>
                  <T variant="small" color={colors.text}>{Math.round(e.nutrients.kcal)} kcal</T>
                  <Ionicons name="chevron-forward" size={14} color={colors.faint} />
                </Row>
                <T variant="small">{entryDetail(e)}</T>
              </Tap>
            ))}
            {waiting.map((p) => (
              <View key={p.id} style={{ paddingVertical: 8 }} accessible accessibilityLabel={`${p.foodName}, waiting to sync`}>
                <Row style={{ justifyContent: "space-between" }}>
                  <T style={{ flex: 1 }} numberOfLines={1} color={colors.muted}>{p.foodName}</T>
                  <T variant="small">{Math.round(p.nutrients.kcal)} kcal</T>
                </Row>
                <Row style={{ gap: 4 }}>
                  <Ionicons name="cloud-upload-outline" size={12} color={colors.warn} />
                  <T variant="small" color={colors.warn}>Waiting to sync</T>
                </Row>
              </View>
            ))}
            {!items.length && !waiting.length ? (
              <Row style={{ justifyContent: "flex-end" }}>
                <Button
                  title="Same as yesterday" icon="copy-outline" variant="ghost" style={{ height: 36, paddingHorizontal: 8 }}
                  loading={copying === m.key} onPress={() => void copyYesterday(m.key, m.label)}
                  accessibilityHint={`Copies yesterday's ${m.label.toLowerCase()} to this day`}
                />
              </Row>
            ) : (
              <Row style={{ justifyContent: "flex-end" }}>
                <Button title="Save as my meal" icon="bookmark-outline" variant="ghost" style={{ height: 36, paddingHorizontal: 8 }}
                  onPress={() => setSaveMeal({ meal: m.key, label: m.label })} accessibilityHint="Lets you log these foods again in one tap" />
              </Row>
            )}
          </Card>
        );
      })}

      <EditEntrySheet entry={editing} onClose={() => setEditing(null)} onChanged={() => { setEditing(null); void reload(); }} />
      <QuickAddSheet meal={quickMeal} date={date} onClose={() => setQuickMeal(null)} onAdded={() => { setQuickMeal(null); void reload(); }} />
      <SaveMealSheet target={saveMeal} date={date} onClose={() => setSaveMeal(null)} />
    </Screen>
  );
}

/** Change how much was eaten, move it to another meal, or remove it. */
function EditEntrySheet({ entry, onClose, onChanged }: { entry: FoodEntry | null; onClose: () => void; onChanged: () => void }) {
  const toast = useToast();
  const [qty, setQty] = useState(1);
  const [meal, setMeal] = useState<Meal>("lunch");
  const [busy, setBusy] = useState(false);
  const [shown, setShown] = useState<FoodEntry | null>(null);
  // Reset the form whenever a different entry is opened.
  if (entry && entry !== shown) {
    setShown(entry);
    setQty(entry.quantity ?? 1);
    setMeal(entry.meal);
  }
  const e = entry ?? shown;
  if (!e) return null;

  const isGrams = e.servingLabel === "grams";
  const step = isGrams ? (e.quantity && e.quantity >= 100 ? 25 : 10) : 0.5;
  const ratio = qty / (e.quantity || 1);
  const kcal = Math.round(e.nutrients.kcal * ratio);
  const protein = Math.round(e.nutrients.protein * ratio);
  const unit = isGrams ? "g" : e.servingLabel === "quick add" ? "×" : `× ${e.servingLabel}`;

  async function save() {
    setBusy(true);
    try {
      await api("PATCH", `/nutrition/log/${e!._id}`, { meal, quantity: qty });
      toast("Entry updated");
      onChanged();
    } catch (err) {
      toast((err as Error).message, "error");
    } finally {
      setBusy(false);
    }
  }

  function remove() {
    Alert.alert("Remove this entry?", e!.foodName, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Remove", style: "destructive", onPress: async () => {
          try {
            await api("DELETE", `/nutrition/log/${e!._id}`);
            toast("Removed");
            onChanged();
          } catch (err) {
            toast((err as Error).message, "error");
          }
        },
      },
    ]);
  }

  return (
    <Sheet visible={!!entry} onClose={onClose} title={e.foodName}>
      <T variant="label">Amount</T>
      <Stepper value={qty} onChange={setQty} step={step} min={step} max={5000} label="amount" format={(n) => `${n} ${unit}`} />
      <Row style={{ justifyContent: "center", gap: 16 }}>
        <T color={colors.text}>{kcal} kcal</T>
        <T color={colors.protein}>{protein} g protein</T>
      </Row>
      <T variant="label">Meal</T>
      <Chips options={MEAL_CHIPS} value={meal} onChange={setMeal} />
      <Button title="Save changes" icon="checkmark" onPress={save} loading={busy} disabled={qty === e.quantity && meal === e.meal} />
      <Button title="Remove from log" icon="trash-outline" variant="danger" onPress={remove} />
    </Sheet>
  );
}

/** Log calories (and optionally macros) without searching, e.g. a restaurant meal. */
function QuickAddSheet({ meal, date, onClose, onAdded }: { meal: Meal | null; date: string; onClose: () => void; onAdded: () => void }) {
  const toast = useToast();
  const [name, setName] = useState("");
  const [kcal, setKcal] = useState("");
  const [protein, setProtein] = useState("");
  const [carbs, setCarbs] = useState("");
  const [fat, setFat] = useState("");
  const [busy, setBusy] = useState(false);
  const num = (s: string) => Number(s.replace(",", ".")) || 0;
  const label = MEALS.find((m) => m.key === meal)?.label ?? "";

  async function add() {
    if (!meal) return;
    setBusy(true);
    try {
      const nutrients = { kcal: num(kcal), protein: num(protein), carbs: num(carbs), fat: num(fat), fiber: 0, iron: 0, calcium: 0, b12: 0, vitD: 0, sodium: 0, potassium: 0, magnesium: 0, zinc: 0 };
      const r = await send({
        method: "POST", path: "/nutrition/quick", body: { date, meal, name: name.trim() || undefined, kcal: nutrients.kcal, protein: nutrients.protein, carbs: nutrients.carbs, fat: nutrients.fat, clientId: newClientId() },
        preview: { kind: "food", date, meal, foodName: name.trim() || "Quick add", grams: 0, servingLabel: "quick add", quantity: 1, nutrients },
      });
      toast(r.queued ? "Saved on this phone. It will sync when you're back online" : `Added to ${label.toLowerCase()}`, r.queued ? "info" : "success");
      setName(""); setKcal(""); setProtein(""); setCarbs(""); setFat("");
      onAdded();
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet visible={!!meal} onClose={onClose} title={`Quick add · ${label}`}>
      <T variant="small">For food that isn&apos;t in the list, like a restaurant meal. Enter what you know.</T>
      <Input label="Name (optional)" value={name} onChangeText={setName} placeholder="e.g. Office canteen thali" />
      <Input label="Calories (kcal)" value={kcal} onChangeText={setKcal} keyboardType="number-pad" placeholder="500" />
      <Row style={{ alignItems: "flex-start" }}>
        <View style={{ flex: 1 }}><Input label="Protein g" value={protein} onChangeText={setProtein} keyboardType="decimal-pad" placeholder="0" /></View>
        <View style={{ flex: 1 }}><Input label="Carbs g" value={carbs} onChangeText={setCarbs} keyboardType="decimal-pad" placeholder="0" /></View>
        <View style={{ flex: 1 }}><Input label="Fat g" value={fat} onChangeText={setFat} keyboardType="decimal-pad" placeholder="0" /></View>
      </Row>
      <Button title="Add" icon="add" onPress={add} loading={busy} disabled={num(kcal) < 1} />
    </Sheet>
  );
}

/** Saves the foods in one meal (e.g. today's breakfast) as a reusable meal. */
function SaveMealSheet({ target, date, onClose }: { target: { meal: Meal; label: string } | null; date: string; onClose: () => void }) {
  const toast = useToast();
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [shown, setShown] = useState(target);
  if (target && target !== shown) { setShown(target); setName(`My usual ${target.label.toLowerCase()}`); }
  const t = target ?? shown;
  if (!t) return null;
  async function save() {
    setBusy(true);
    try {
      const r = await api<{ skipped: number }>("POST", "/meals/from-log", { name: name.trim(), date, meal: t!.meal });
      toast(r.skipped ? `Saved. ${r.skipped} photo or quick-add item${r.skipped === 1 ? " wasn't" : "s weren't"} included` : `Saved "${name.trim()}"`);
      onClose();
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setBusy(false);
    }
  }
  return (
    <Sheet visible={!!target} onClose={onClose} title="Save as my meal">
      <T variant="small">Log these foods again in one tap from Add food → My meals.</T>
      <Input label="Name" value={name} onChangeText={setName} maxLength={60} placeholder="e.g. Usual breakfast" />
      <Button title="Save meal" icon="bookmark" onPress={save} loading={busy} disabled={!name.trim()} />
    </Sheet>
  );
}
