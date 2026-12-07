import Ionicons from "@expo/vector-icons/Ionicons";
import { useEffect, useState } from "react";
import { Pressable, ScrollView, useWindowDimensions, View } from "react-native";
import { Button, Card, CardHeader, Chips, EmptyState, Input, Loading, Row, Screen, Sheet, T } from "@/components/ui";
import { api, type Food, type Nutrients } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { colors } from "@/lib/theme";
import { useToast } from "@/lib/toast";
import { useApi } from "@/lib/useApi";

type ReviewFood = Food & { openReports: number };
interface Report { _id: string; reason: string; note?: string; status: string; createdAt: string }
const FIELDS: { key: keyof Nutrients; label: string }[] = [
  { key: "kcal", label: "kcal" }, { key: "protein", label: "Protein g" }, { key: "carbs", label: "Carbs g" }, { key: "fat", label: "Fat g" },
  { key: "fiber", label: "Fibre g" }, { key: "iron", label: "Iron mg" }, { key: "calcium", label: "Calcium mg" }, { key: "b12", label: "B12 µg" },
  { key: "vitD", label: "Vit D µg" }, { key: "sodium", label: "Sodium mg" }, { key: "potassium", label: "Potassium mg" }, { key: "magnesium", label: "Magnesium mg" },
  { key: "zinc", label: "Zinc mg" },
];
const REASON: Record<string, string> = { wrong_values: "Wrong values", wrong_name: "Wrong name", duplicate: "Duplicate", other: "Other" };

/** For reviewers: correct shared foods against IFCT 2017 or packet labels, and close reports. */
export default function FoodReview() {
  const { user } = useAuth();
  const [filter, setFilter] = useState("reported");
  const [q, setQ] = useState("");
  const [query, setQuery] = useState("");
  useEffect(() => { const t = setTimeout(() => setQuery(q.trim()), 300); return () => clearTimeout(t); }, [q]);
  const { data, error, loading, reload } = useApi<{ foods: ReviewFood[]; counts: { total: number; verified: number; reported: number } }>(
    `/admin/foods?filter=${filter}&q=${encodeURIComponent(query)}`);
  const [editing, setEditing] = useState<string | null>(null);

  if (!user?.isAdmin) return <Screen><Card><EmptyState icon="lock-closed-outline" title="Reviewers only" text="Food review is for people your server lists in ADMIN_EMAILS." /></Card></Screen>;
  if (!data) return <Loading error={error} onRetry={reload} />;
  const c = data.counts;

  return (
    <Screen refreshing={loading} onRefresh={reload}>
      <Card>
        <CardHeader icon="shield-checkmark" color={colors.primary} title={`${c.verified} of ${c.total} foods verified`} subtitle={`${c.reported} with open reports`} />
        <View style={{ height: 8, borderRadius: 4, backgroundColor: colors.border, overflow: "hidden" }}>
          <View style={{ width: `${c.total ? (c.verified / c.total) * 100 : 0}%`, height: "100%", backgroundColor: colors.primary }} />
        </View>
        <T variant="small" color={colors.faint}>Check each food against IFCT 2017 (NIN) for home dishes, or the packet label for packaged foods, then save and mark it verified.</T>
      </Card>
      <Chips options={[{ label: `Reported · ${c.reported}`, value: "reported" }, { label: "Unverified", value: "unverified" }, { label: "Verified", value: "verified" }]} value={filter} onChange={setFilter} />
      <Input placeholder="Search foods" value={q} onChangeText={setQ} />
      {data.foods.length ? (
        <Card>
          {data.foods.map((f, i) => (
            <Pressable key={f._id} onPress={() => setEditing(f._id)} accessibilityRole="button" accessibilityLabel={`Review ${f.name}`}
              style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 10, borderTopWidth: i ? 1 : 0, borderTopColor: colors.border, opacity: pressed ? 0.6 : 1 })}>
              <Ionicons name={f.verified ? "checkmark-circle" : "ellipse-outline"} size={18} color={f.verified ? colors.primary : colors.faint} />
              <View style={{ flex: 1 }}>
                <T style={{ fontWeight: "600" }} numberOfLines={1}>{f.name}</T>
                <T variant="small" numberOfLines={1}>{f.category ?? f.source} · {Math.round(f.per100g.kcal)} kcal · {f.per100g.protein} g protein per 100 g</T>
              </View>
              {f.openReports ? <T variant="small" color={colors.warn} style={{ fontWeight: "700" }}>{f.openReports} report{f.openReports === 1 ? "" : "s"}</T> : null}
              <Ionicons name="chevron-forward" size={16} color={colors.faint} />
            </Pressable>
          ))}
        </Card>
      ) : <Card><EmptyState icon="checkmark-done" title={filter === "reported" ? "No open reports" : "Nothing here"} /></Card>}
      <FoodEditor id={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); void reload(); }} />
    </Screen>
  );
}

function FoodEditor({ id, onClose, onSaved }: { id: string | null; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const { height, width } = useWindowDimensions();
  const [food, setFood] = useState<Food | null>(null);
  const [reports, setReports] = useState<Report[]>([]);
  const [name, setName] = useState("");
  const [values, setValues] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!id) return;
    api<{ food: Food; reports: Report[] }>("GET", `/admin/foods/${id}`).then((r) => {
      setFood(r.food);
      setReports(r.reports);
      setName(r.food.name);
      setValues(Object.fromEntries(FIELDS.map((f) => [f.key, String(r.food.per100g[f.key] ?? 0)])));
    }).catch((e: Error) => toast(e.message, "error"));
  }, [id, toast]);

  async function save(verified: boolean) {
    if (!food) return;
    setBusy(true);
    try {
      const per100g = Object.fromEntries(FIELDS.map((f) => [f.key, Number(String(values[f.key]).replace(",", ".")) || 0]));
      await api("PUT", `/admin/foods/${food._id}`, { name: name.trim(), per100g, ...(verified ? { verified: true, resolveReports: true } : {}) });
      toast(verified ? `${name.trim()} verified` : "Saved");
      onSaved();
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setBusy(false);
    }
  }

  async function dismiss(r: Report) {
    await api("POST", `/admin/reports/${r._id}`, { status: "dismissed" }).catch(() => {});
    setReports((xs) => xs.map((x) => (x._id === r._id ? { ...x, status: "dismissed" } : x)));
  }

  const show = !!id && !!food && food._id === id;
  const kcalCheck = food ? Math.round((Number(values.protein) || 0) * 4 + (Number(values.carbs) || 0) * 4 + (Number(values.fat) || 0) * 9) : 0;
  return (
    <Sheet visible={!!id} onClose={onClose} title={show ? "Review food" : "Loading…"}>
      {show ? (
        <ScrollView style={{ maxHeight: height * 0.62 }} contentContainerStyle={{ gap: 10 }} keyboardShouldPersistTaps="handled">
          <Input label="Name" value={name} onChangeText={setName} />
          <T variant="label">Per 100 g</T>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {FIELDS.map((f) => (
              <View key={f.key} style={{ width: (width - 32 - 16) / 3 - 6 }}>
                <Input label={f.label} value={values[f.key] ?? ""} onChangeText={(v) => setValues((x) => ({ ...x, [f.key]: v }))} keyboardType="decimal-pad" />
              </View>
            ))}
          </View>
          <T variant="small" color={Math.abs(kcalCheck - (Number(values.kcal) || 0)) > Math.max(25, (Number(values.kcal) || 0) * 0.15) ? colors.warn : colors.faint}>
            From the macros: about {kcalCheck} kcal (4 per g of protein and carbs, 9 per g of fat).
          </T>
          {reports.length ? (
            <>
              <T variant="label">Reports</T>
              {reports.map((r) => (
                <Row key={r._id} style={{ alignItems: "flex-start", padding: 10, borderRadius: 12, backgroundColor: colors.cardAlt }}>
                  <View style={{ flex: 1, gap: 2 }}>
                    <T style={{ fontWeight: "600" }}>{REASON[r.reason] ?? r.reason} · <T variant="small">{r.status}</T></T>
                    {r.note ? <T variant="small">{r.note}</T> : null}
                  </View>
                  {r.status === "open" ? <Button title="Dismiss" variant="ghost" style={{ height: 32, paddingHorizontal: 8 }} onPress={() => void dismiss(r)} /> : null}
                </Row>
              ))}
            </>
          ) : null}
          <Button title="Save & mark verified" icon="shield-checkmark" onPress={() => void save(true)} loading={busy} />
          <Button title="Save without verifying" variant="secondary" onPress={() => void save(false)} disabled={busy} />
        </ScrollView>
      ) : null}
    </Sheet>
  );
}
