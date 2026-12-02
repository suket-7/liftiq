import Ionicons from "@expo/vector-icons/Ionicons";
import { router } from "expo-router";
import { useState } from "react";
import { Alert, Pressable, View } from "react-native";
import { Bar, Card, Loading, Ring, Row, Screen, T } from "@/components/ui";
import { api, type FoodEntry, type Meal, type Nutrients, type Targets } from "@/lib/api";
import { localDate, prettyDate, shiftDate } from "@/lib/date";
import { colors } from "@/lib/theme";
import { useApi } from "@/lib/useApi";

const MEALS: { key: Meal; label: string }[] = [
  { key: "breakfast", label: "Breakfast" },
  { key: "lunch", label: "Lunch" },
  { key: "snacks", label: "Snacks" },
  { key: "dinner", label: "Dinner" },
];

interface Day { date: string; entries: FoodEntry[]; totals: Nutrients; targets: Targets }

export default function FoodTab() {
  const [date, setDate] = useState(localDate());
  const { data, error, loading, reload } = useApi<Day>(`/nutrition/day?date=${date}`);
  const [showMicros, setShowMicros] = useState(false);

  if (!data) return <Loading error={error} onRetry={reload} />;
  const { totals, targets: t } = data;
  const left = Math.round(t.kcal - totals.kcal);

  const remove = (e: FoodEntry) =>
    Alert.alert("Remove entry?", e.foodName, [
      { text: "Cancel", style: "cancel" },
      { text: "Remove", style: "destructive", onPress: async () => { await api("DELETE", `/nutrition/log/${e._id}`); void reload(); } },
    ]);

  return (
    <Screen refreshing={loading} onRefresh={reload}>
      <Row style={{ justifyContent: "space-between" }}>
        <Pressable hitSlop={12} onPress={() => setDate(shiftDate(date, -1))}><Ionicons name="chevron-back" size={24} color={colors.text} /></Pressable>
        <T variant="h3">{prettyDate(date)}</T>
        <Pressable hitSlop={12} disabled={date >= localDate()} onPress={() => setDate(shiftDate(date, 1))}>
          <Ionicons name="chevron-forward" size={24} color={date >= localDate() ? colors.border : colors.text} />
        </Pressable>
      </Row>

      <Card>
        <Row style={{ gap: 16 }}>
          <Ring value={totals.kcal} max={t.kcal} size={110} color={totals.kcal > t.kcal * 1.05 ? colors.danger : colors.primary}>
            <T variant="h2">{Math.abs(left)}</T>
            <T variant="small">{left >= 0 ? "kcal left" : "kcal over"}</T>
          </Ring>
          <View style={{ flex: 1, gap: 8 }}>
            <Bar label="Protein" value={totals.protein} max={t.protein} unit="g" color={colors.protein} />
            <Bar label="Carbs" value={totals.carbs} max={t.carbs} unit="g" color={colors.carbs} />
            <Bar label="Fat" value={totals.fat} max={t.fat} unit="g" color={colors.fat} />
          </View>
        </Row>
        <T variant="small">
          Target {t.kcal} kcal · maintenance ~{t.tdee} kcal ({t.tdeeSource === "adaptive" ? "measured from your logs" : "estimate - gets measured after ~2 weeks of logging"})
        </T>
      </Card>

      <Card onPress={() => setShowMicros((s) => !s)}>
        <Row style={{ justifyContent: "space-between" }}>
          <T variant="h3">Fiber & micronutrients</T>
          <Ionicons name={showMicros ? "chevron-up" : "chevron-down"} size={18} color={colors.muted} />
        </Row>
        <Bar label="Fiber" value={totals.fiber} max={t.fiber} unit="g" color={colors.primary} />
        {showMicros ? Object.entries(t.micros).map(([k, m]) => (
          <Bar key={k} label={m.label} value={totals[k as keyof Nutrients] ?? 0} max={m.amount} unit={m.unit} kind={m.kind} color={colors.accent} />
        )) : <T variant="small">Tap to see iron, calcium, B12, vitamin D, sodium and more.</T>}
        {showMicros ? <T variant="small" color={colors.faint}>Targets: ICMR-NIN 2020 RDAs. Food values are estimates.</T> : null}
      </Card>

      {MEALS.map((m) => {
        const items = data.entries.filter((e) => e.meal === m.key);
        const kcal = Math.round(items.reduce((n, e) => n + e.nutrients.kcal, 0));
        return (
          <Card key={m.key}>
            <Row style={{ justifyContent: "space-between" }}>
              <T variant="h3">{m.label}</T>
              <Row>
                <T variant="small">{kcal} kcal</T>
                <Pressable hitSlop={10} accessibilityLabel={`Log ${m.label} from a photo`} onPress={() => router.push(`/food/photo?meal=${m.key}&date=${date}`)}>
                  <Ionicons name="camera" size={26} color={colors.primary} />
                </Pressable>
                <Pressable hitSlop={10} onPress={() => router.push(`/food/add?meal=${m.key}&date=${date}`)}>
                  <Ionicons name="add-circle" size={28} color={colors.primary} />
                </Pressable>
              </Row>
            </Row>
            {items.map((e) => (
              <Pressable key={e._id} onLongPress={() => remove(e)} style={{ paddingVertical: 4 }}>
                <Row style={{ justifyContent: "space-between" }}>
                  <T style={{ flex: 1 }} numberOfLines={1}>{e.foodName}</T>
                  <T variant="small" color={colors.text}>{Math.round(e.nutrients.kcal)} kcal</T>
                </Row>
                <T variant="small">
                  {e.servingLabel && e.servingLabel !== "grams" ? `${e.quantity} × ${e.servingLabel} · ` : ""}{Math.round(e.grams)} g · {Math.round(e.nutrients.protein)} g protein
                </T>
              </Pressable>
            ))}
            {items.length ? <T variant="small" color={colors.faint}>Long-press an item to remove it.</T> : null}
          </Card>
        );
      })}
    </Screen>
  );
}
