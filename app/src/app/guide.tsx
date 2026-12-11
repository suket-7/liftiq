import Ionicons from "@expo/vector-icons/Ionicons";
import { useState } from "react";
import { Alert, View } from "react-native";
import { Button, Card, CardHeader, Chips, Row, Screen, T } from "@/components/ui";
import { api, type FastKind, type User } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { localDate, prettyDate } from "@/lib/date";
import { colors, section } from "@/lib/theme";

const FASTS: { label: string; value: FastKind; days: number; tip: string }[] = [
  { label: "Navratri", value: "navratri", days: 9, tip: "Paneer, curd, milk, makhana and peanuts keep protein up. Rajgira and kuttu rotis beat sabudana, which is almost pure starch." },
  { label: "Ekadashi", value: "ekadashi", days: 1, tip: "A light day: keep the weights, drop a set, and get protein from milk, curd, paneer and nuts." },
  { label: "Ramzan", value: "ramzan", days: 30, tip: "Split protein between sehri and iftar, train after iftar (or just before it), and drink water steadily between iftar and sehri." },
  { label: "Jain fast", value: "jain", days: 1, tip: "Protein from what your fast allows: milk, curd, paneer, moong or chana. On water-only days, skip hard training." },
  { label: "Other", value: "other", days: 1, tip: "Tell the coach what your fast allows and it will plan around it." },
];

/** Protein per typical serving. Cost is a rough tier, not a price: prices vary by city and season. */
const BUDGET: { food: string; serving: string; protein: number; cost: 1 | 2 | 3; veg: boolean; note?: string }[] = [
  { food: "Soya chunks", serving: "50 g dry", protein: 26, cost: 1, veg: true, note: "The cheapest protein there is" },
  { food: "Eggs", serving: "3 eggs", protein: 18, cost: 1, veg: false },
  { food: "Chana, rajma or moong", serving: "1 katori cooked", protein: 12, cost: 1, veg: true, note: "With rice or roti for a complete protein" },
  { food: "Sattu", serving: "50 g (2 tbsp in water)", protein: 10, cost: 1, veg: true },
  { food: "Peanuts", serving: "50 g", protein: 13, cost: 1, veg: true, note: "High in calories: easy on a cut" },
  { food: "Milk", serving: "1 glass (250 ml)", protein: 8, cost: 1, veg: true },
  { food: "Curd / hung curd", serving: "1 katori (150 g)", protein: 6, cost: 1, veg: true, note: "Hung curd has about twice the protein" },
  { food: "Whey protein", serving: "1 scoop (30 g)", protein: 24, cost: 2, veg: true, note: "Cheap per gram of protein. Buy lab-tested brands" },
  { food: "Paneer", serving: "100 g", protein: 18, cost: 2, veg: true },
  { food: "Chicken breast", serving: "150 g raw", protein: 33, cost: 2, veg: false },
  { food: "Fish (rohu, bangda)", serving: "150 g raw", protein: 27, cost: 2, veg: false },
  { food: "Tofu", serving: "100 g", protein: 12, cost: 3, veg: true },
];

const FESTIVAL_TIPS = [
  "Eat a protein-rich meal before the party, so you arrive hungry for company, not for the whole buffet.",
  "Pick one plate of the sweets you love most, sit down, and enjoy it. Grazing is where the calories hide.",
  "Fill half the plate with dal, paneer, chicken or salad first, then add the rest.",
  "Walk after the meal: 15 minutes helps blood sugar and digestion.",
  "Log it anyway, without guilt. One big day is a blip; the weekly average is what matters.",
  "Back to your normal plan the next morning: no punishment fasting or extra-long cardio.",
];

export default function Guide() {
  const { user, setUser } = useAuth();
  const today = localDate();
  const active = user?.fasting && user.fasting.until >= today ? user.fasting : null;
  const [kind, setKind] = useState<FastKind>(active?.kind ?? "navratri");
  const fast = FASTS.find((f) => f.value === kind)!;
  const [days, setDays] = useState<number>(fast.days);
  const [saving, setSaving] = useState(false);
  const [vegOnly, setVegOnly] = useState(user?.profile?.diet !== "nonveg");

  async function save(next: { kind: FastKind | null; until?: string }) {
    setSaving(true);
    try {
      const r = await api<{ user: User }>("PUT", "/me/fasting", next);
      setUser(r.user);
    } catch (e) {
      Alert.alert("Couldn't save", (e as Error).message);
    } finally {
      setSaving(false);
    }
  }
  const untilFor = (n: number) => {
    const d = new Date();
    d.setDate(d.getDate() + n - 1);
    return localDate(d);
  };

  return (
    <Screen>
      <Card tint={section.food}>
        <CardHeader icon="moon" color={section.food} title="Fasting mode" subtitle={active ? `${FASTS.find((f) => f.value === active.kind)?.label} until ${prettyDate(active.until)}` : "Your plan and coach adapt while you fast"} />
        {active ? (
          <>
            <T variant="small">{FASTS.find((f) => f.value === active.kind)?.tip}</T>
            <Button title="End my fast" icon="close-circle-outline" variant="secondary" loading={saving} onPress={() => void save({ kind: null })} />
          </>
        ) : (
          <>
            <Chips options={FASTS.map((f) => ({ label: f.label, value: f.value }))} value={kind} onChange={(v) => { setKind(v); setDays(FASTS.find((f) => f.value === v)!.days); }} />
            <T variant="small">{fast.tip}</T>
            <T variant="label">How long</T>
            <Chips options={[1, 2, 9, 30].map((n) => ({ label: n === 1 ? "Today" : `${n} days`, value: n }))} value={days} onChange={setDays} />
            <Button title={`Start: ${days === 1 ? "today only" : `until ${prettyDate(untilFor(days))}`}`} icon="play" loading={saving} onPress={() => void save({ kind, until: untilFor(days) })} />
          </>
        )}
      </Card>

      <Card>
        <CardHeader icon="wallet" color={section.food} title="Protein on a budget" subtitle="Protein per serving · ₹ = cheapest" />
        <Chips options={[{ label: "Vegetarian", value: "veg" }, { label: "Everything", value: "all" }]} value={vegOnly ? "veg" : "all"} onChange={(v) => setVegOnly(v === "veg")} />
        {BUDGET.filter((b) => !vegOnly || b.veg).map((b, i) => (
          <Row key={b.food} style={{ alignItems: "flex-start", paddingVertical: 8, borderTopWidth: i ? 1 : 0, borderTopColor: colors.border }}>
            <View style={{ flex: 1, gap: 1 }}>
              <T style={{ fontWeight: "600" }}>{b.food}</T>
              <T variant="small">{b.serving}{b.note ? ` · ${b.note}` : ""}</T>
            </View>
            <View style={{ alignItems: "flex-end", gap: 1 }}>
              <T color={colors.primary} style={{ fontWeight: "700" }}>{b.protein} g</T>
              <T variant="small" color={colors.warn}>{"₹".repeat(b.cost)}</T>
            </View>
          </Row>
        ))}
        <T variant="small" color={colors.faint}>Protein values are typical; check labels for packaged foods. Cost tiers are rough: prices vary by city and season.</T>
      </Card>

      <Card>
        <CardHeader icon="sparkles" color={colors.warn} title="Festivals and weddings" subtitle="Enjoy them, without undoing your week" />
        {FESTIVAL_TIPS.map((t) => (
          <Row key={t} style={{ alignItems: "flex-start", gap: 8 }}>
            <Ionicons name="checkmark-circle" size={16} color={colors.primary} style={{ marginTop: 2 }} />
            <T variant="small" color={colors.text} style={{ flex: 1 }}>{t}</T>
          </Row>
        ))}
      </Card>
    </Screen>
  );
}
