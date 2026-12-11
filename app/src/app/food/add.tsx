import Ionicons from "@expo/vector-icons/Ionicons";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Alert, View } from "react-native";
import { Button, Card, CardHeader, Chips, EmptyState, FadeIn, IconButton, Input, Row, Screen, SectionHeader, Sheet, Skeleton, T, Tap } from "@/components/ui";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { api, ApiError, type Food, type Meal, type Nutrients } from "@/lib/api";
import { localDate } from "@/lib/date";
import { colors } from "@/lib/theme";
import { useToast } from "@/lib/toast";
import { newClientId, send } from "@/lib/outbox";

/** Where a food's numbers come from, in plain words. */
function sourceText(f: Food) {
  if (f.source === "seed") return `Estimated from India's food tables (IFCT 2017) and USDA data${f.verified ? ", checked by our reviewers" : ""}.`;
  if (f.source === "openfoodfacts") return `From the product's label, via Open Food Facts (a public database)${f.verified ? ", checked by our reviewers" : ""}.`;
  return f.communityAdded ? "Typed in from the label by a LiftIQ user." : "Added by you.";
}

export default function AddFood() {
  const toast = useToast();
  const params = useLocalSearchParams<{ meal?: Meal; date?: string; foodId?: string }>();
  const date = params.date ?? localDate();
  const [meal, setMeal] = useState<Meal>(params.meal ?? "lunch");
  const [q, setQ] = useState("");
  const [dietOnly, setDietOnly] = useState(true);
  const [results, setResults] = useState<Food[]>([]);
  /** The search the current results are for; while it differs from what's typed, a search is running. */
  const [resultsFor, setResultsFor] = useState<string | null>(null);
  const [recent, setRecent] = useState<{ food: Food; servingLabel?: string; quantity?: number }[]>([]);
  const [selected, setSelected] = useState<Food | null>(null);
  const [serving, setServing] = useState<string>("grams");
  const [qty, setQty] = useState("1");
  const [saving, setSaving] = useState(false);
  const [meals, setMeals] = useState<SavedMealRow[]>([]);
  const [recipes, setRecipes] = useState<RecipeRow[]>([]);
  const [logging, setLogging] = useState<string | null>(null);
  const [reporting, setReporting] = useState(false);

  // Reload my meals and recipes whenever this screen comes back into view (e.g. after making a recipe).
  useFocusEffect(useCallback(() => {
    api<{ meals: SavedMealRow[] }>("GET", "/meals").then((r) => setMeals(r.meals)).catch(() => {});
    api<{ recipes: RecipeRow[] }>("GET", "/recipes").then((r) => setRecipes(r.recipes)).catch(() => {});
  }, []));

  async function logSavedMeal(m: SavedMealRow) {
    setLogging(m._id);
    try {
      const r = await api<{ count: number }>("POST", `/meals/${m._id}/log`, { date, meal });
      toast(`Added ${m.name} (${r.count} item${r.count === 1 ? "" : "s"}) to ${meal}`);
      router.back();
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setLogging(null);
    }
  }

  function deleteSavedMeal(m: SavedMealRow) {
    Alert.alert(`Delete "${m.name}"?`, "Days you already logged it on stay as they are.", [
      { text: "Cancel", style: "cancel" },
      { text: "Delete", style: "destructive", onPress: async () => {
        try { await api("DELETE", `/meals/${m._id}`); setMeals((xs) => xs.filter((x) => x._id !== m._id)); toast("Meal deleted"); }
        catch (e) { toast((e as Error).message, "error"); }
      } },
    ]);
  }


  useEffect(() => {
    api<{ recent: typeof recent }>("GET", "/foods/recent").then((r) => { setRecent(r.recent); void rememberFoods(r.recent.map((x) => x.food)); }).catch(() => {});
    if (params.foodId) api<{ food: Food }>("GET", `/foods/${params.foodId}`).then((r) => pick(r.food)).catch((e: Error) => Alert.alert("Couldn't open this food", e.message));
  }, [params.foodId]);

  // Debounced search.
  useEffect(() => {
    const key = `${q}|${dietOnly}`;
    const t = setTimeout(() => {
      api<{ foods: Food[] }>("GET", `/foods/search?q=${encodeURIComponent(q)}${dietOnly ? "&filter=diet" : ""}`)
        .then((r) => { setResults(r.foods); void rememberFoods(r.foods); })
        // Offline: search the foods this phone has already seen.
        .catch(async (e) => { if (e instanceof ApiError && e.status === 0) setResults(await searchRemembered(q)); })
        .finally(() => setResultsFor(key));
    }, 250);
    return () => clearTimeout(t);
  }, [q, dietOnly]);

  const searching = resultsFor !== `${q}|${dietOnly}`;

  function pick(f: Food, servingLabel?: string, quantity?: number) {
    setSelected(f);
    const s = servingLabel && f.servings.some((x) => x.label === servingLabel) ? servingLabel : f.servings[0]?.label ?? "grams";
    setServing(s);
    setQty(quantity ? String(quantity) : s === "grams" ? "100" : "1");
  }

  async function openRecipe(rec: RecipeRow) {
    try {
      const { food } = await api<{ food: Food }>("GET", `/foods/${rec.foodId}`);
      pick(food);
    } catch (e) {
      toast((e as Error).message, "error");
    }
  }

  const grams = useMemo(() => {
    const s = selected?.servings.find((x) => x.label === serving);
    return (s?.grams ?? 1) * (Number(qty.replace(",", ".")) || 0);
  }, [selected, serving, qty]);
  const n = (k: keyof Food["per100g"]) => ((selected?.per100g[k] ?? 0) * grams) / 100;

  async function add() {
    if (!selected || grams <= 0) return;
    setSaving(true);
    try {
      const quantity = Number(qty.replace(",", "."));
      // Works offline too: kept on the phone (and shown in the log) until it can be sent.
      const nutrients = Object.fromEntries(Object.entries(selected.per100g).map(([k, v]) => [k, Math.round(((v as number) * grams) / 100 * 100) / 100])) as Nutrients;
      const r = await send({
        method: "POST", path: "/nutrition/log", body: { date, meal, foodId: selected._id, servingLabel: serving, quantity, clientId: newClientId() },
        preview: { kind: "food", date, meal, foodName: selected.brand ? `${selected.name} (${selected.brand})` : selected.name, grams, servingLabel: serving, quantity, nutrients },
      });
      toast(r.queued ? "Saved on this phone. It will sync when you're back online" : `Added ${selected.name} to ${meal}`, r.queued ? "info" : "success");
      router.back();
    } catch (e) {
      Alert.alert("Couldn't add", (e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  if (selected) {
    return (
      <Screen>
        <Tap onPress={() => setSelected(null)} accessibilityRole="button" accessibilityLabel="Back to search" hitSlop={8}><Row><Ionicons name="chevron-back" size={18} color={colors.accent} /><T color={colors.accent}>Back to search</T></Row></Tap>
        <Row style={{ gap: 8, flexWrap: "wrap" }}>
          <T variant="h2">{selected.name}</T>
          {selected.verified ? (
            <Row style={{ gap: 4, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 10, backgroundColor: colors.primarySoft }}>
              <Ionicons name="checkmark-circle" size={14} color={colors.primary} />
              <T variant="small" color={colors.primary} style={{ fontWeight: "700" }}>Verified</T>
            </Row>
          ) : null}
        </Row>
        {selected.brand ? <T variant="small">{selected.brand}</T> : null}
        <Row style={{ gap: 6 }}>
          <Ionicons name="information-circle-outline" size={14} color={colors.faint} />
          <T variant="small" color={colors.faint} style={{ flex: 1 }}>{sourceText(selected)}</T>
        </Row>
        {selected.communityAdded ? (
          <>
            <T variant="small" color={colors.warn}>Added by another user and not verified. Check it against the packet.</T>
            <Button title="Values wrong? Add your own" variant="ghost" onPress={() => router.push(`/food/custom?meal=${meal}&date=${date}&barcode=${selected.barcode ?? ""}&replace=1`)} />
          </>
        ) : null}
        <Card>
          <T variant="label">Meal</T>
          <Chips options={[{ label: "Breakfast", value: "breakfast" }, { label: "Lunch", value: "lunch" }, { label: "Snacks", value: "snacks" }, { label: "Dinner", value: "dinner" }]} value={meal} onChange={(v) => setMeal(v as Meal)} />
          <T variant="label">Portion</T>
          <Chips options={selected.servings.map((s) => ({ label: s.label === "grams" ? "grams" : `${s.label} (${s.grams} g)`, value: s.label }))} value={serving} onChange={(v) => { setServing(v); setQty(v === "grams" ? "100" : "1"); }} />
          <Row style={{ alignItems: "flex-end" }}>
            <IconButton icon="remove" label="Less" style={{ backgroundColor: colors.cardAlt }}
              onPress={() => setQty((v) => String(Math.max(serving === "grams" ? 10 : 0.5, Math.round(((Number(v.replace(",", ".")) || 0) - (serving === "grams" ? 10 : 0.5)) * 100) / 100)))} />
            <View style={{ flex: 1 }}>
              <Input label={serving === "grams" ? "Grams" : "How many"} value={qty} onChangeText={setQty} keyboardType="decimal-pad" style={{ textAlign: "center" }} />
            </View>
            <IconButton icon="add" label="More" style={{ backgroundColor: colors.cardAlt }}
              onPress={() => setQty((v) => String(Math.round(((Number(v.replace(",", ".")) || 0) + (serving === "grams" ? 10 : 0.5)) * 100) / 100))} />
          </Row>
        </Card>
        <Card>
          <Row style={{ justifyContent: "space-between" }}>
            <T variant="h2">{Math.round(n("kcal"))} kcal</T>
            <T variant="small">{Math.round(grams)} g</T>
          </Row>
          <Row style={{ justifyContent: "space-between" }}>
            <T color={colors.protein}>P {n("protein").toFixed(1)} g</T>
            <T color={colors.carbs}>C {n("carbs").toFixed(1)} g</T>
            <T color={colors.fat}>F {n("fat").toFixed(1)} g</T>
            <T>Fiber {n("fiber").toFixed(1)} g</T>
          </Row>
          <T variant="small">Iron {n("iron").toFixed(1)} mg · Calcium {Math.round(n("calcium"))} mg · B12 {n("b12").toFixed(2)} µg · Sodium {Math.round(n("sodium"))} mg</T>
        </Card>
        <Button title={`Add to ${meal}`} icon="add" onPress={add} loading={saving} disabled={grams <= 0} />
        <Button title="Report a problem with this food" icon="flag-outline" variant="ghost" onPress={() => setReporting(true)} />
        <ReportSheet food={reporting ? selected : null} onClose={() => setReporting(false)} />
      </Screen>
    );
  }

  return (
    <Screen>
      <Row>
        <View style={{ flex: 1 }}>
          <Input placeholder="Search: roti, dal, paneer, biryani..." value={q} onChangeText={setQ} autoFocus />
        </View>
        <Tap accessibilityRole="button" accessibilityLabel="Scan a barcode" onPress={() => router.push(`/food/scan?meal=${meal}&date=${date}`)} style={{ height: 50, width: 50, borderRadius: 12, backgroundColor: colors.primary, alignItems: "center", justifyContent: "center" }}>
          <Ionicons name="barcode-outline" size={26} color={colors.onPrimary} />
        </Tap>
        <Tap accessibilityRole="button" accessibilityLabel="AI food log: describe or photograph your meal" onPress={() => router.push(`/food/photo?meal=${meal}&date=${date}`)} style={{ height: 50, width: 50, borderRadius: 12, backgroundColor: colors.primary, alignItems: "center", justifyContent: "center" }}>
          <Ionicons name="sparkles-outline" size={24} color={colors.onPrimary} />
        </Tap>
      </Row>
      <Chips options={[{ label: "Matches my diet", value: "diet" }, { label: "All foods", value: "all" }]} value={dietOnly ? "diet" : "all"} onChange={(v) => setDietOnly(v === "diet")} />

      {!q ? (
        <Card tint={colors.primary} onPress={() => router.push(`/food/photo?meal=${meal}&date=${date}`)} accessibilityLabel="Describe or photograph your meal and let AI log it">
          <CardHeader icon="sparkles" color={colors.primary} title="Just tell us what you ate" subtitle={'"2 roti, 1 katori dal, thoda chawal" · or snap a photo'} right={<Ionicons name="chevron-forward" size={18} color={colors.muted} />} />
        </Card>
      ) : null}

      {!q && meals.length ? (
        <>
          <SectionHeader title="My meals" icon="bookmark" />
          {meals.map((m) => (
            <Row key={m._id} style={{ paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: colors.border }}>
              <View style={{ flex: 1 }}>
                <T style={{ fontWeight: "600" }} numberOfLines={1}>{m.name}</T>
                <T variant="small" numberOfLines={1}>{m.items.length} item{m.items.length === 1 ? "" : "s"} · {m.kcal} kcal · {m.protein} g protein</T>
              </View>
              <IconButton icon="trash-outline" label={`Delete ${m.name}`} color={colors.faint} size={18} onPress={() => deleteSavedMeal(m)} />
              <Button title="Add" icon="add" variant="secondary" style={{ height: 38, paddingHorizontal: 12 }} loading={logging === m._id} onPress={() => void logSavedMeal(m)} />
            </Row>
          ))}
        </>
      ) : null}
      {!q ? (
        <>
          <SectionHeader title="My recipes" icon="book" action={{ title: "New", icon: "add", onPress: () => router.push("/recipe/new") }} />
          {recipes.length ? recipes.map((rec) => (
            <Row key={rec._id} style={{ paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: colors.border }}>
              <Tap style={{ flex: 1 }} onPress={() => void openRecipe(rec)} accessibilityRole="button" accessibilityLabel={`${rec.name}, ${rec.perServing?.kcal ?? 0} calories per ${rec.servingLabel}`}>
                <T style={{ fontWeight: "600" }} numberOfLines={1}>{rec.name}</T>
                <T variant="small" numberOfLines={1}>{rec.perServing ? `per ${rec.servingLabel?.replace(/^1 /, "")} · ${rec.perServing.kcal} kcal · ${rec.perServing.protein} g protein` : "No nutrition yet"}</T>
              </Tap>
              <IconButton icon="create-outline" label={`Edit ${rec.name}`} color={colors.muted} size={18} onPress={() => router.push(`/recipe/${rec._id}`)} />
            </Row>
          )) : <T variant="small">Build a home recipe once, like your rajma or dal, and log it by the katori.</T>}
        </>
      ) : null}
      {!q && recent.length ? (
        <>
          <SectionHeader title="Recent" icon="time" />
          {recent.map((r) => <FoodRow key={`r-${r.food._id}`} food={r.food} onPress={() => pick(r.food, r.servingLabel, r.quantity)} />)}
        </>
      ) : null}
      <SectionHeader title={q ? "Results" : "All foods"} icon={q ? "search" : "list"} />
      {searching && !results.length ? <><Skeleton height={52} radius={10} /><Skeleton height={52} radius={10} /><Skeleton height={52} radius={10} /></> : null}
      {results.map((f) => <FadeIn key={f._id}><FoodRow food={f} onPress={() => pick(f)} /></FadeIn>)}
      {q && !searching && results.length === 0 ? (
        <EmptyState icon="search" title={`No match for "${q}"`} text="Try another name (e.g. chapati instead of roti), scan the barcode, or add it from the label." />
      ) : null}
      <Button title="Add a food from its nutrition label" variant="secondary" onPress={() => router.push(`/food/custom?meal=${meal}&date=${date}`)} />
    </Screen>
  );
}

function FoodRow({ food, onPress }: { food: Food; onPress: () => void }) {
  const s = food.servings[0];
  const kcal = s && s.label !== "grams" ? Math.round((food.per100g.kcal * s.grams) / 100) : Math.round(food.per100g.kcal);
  return (
    <Tap onPress={onPress} accessibilityRole="button" accessibilityLabel={`${food.name}${food.brand ? `, ${food.brand}` : ""}, ${kcal} calories`} style={({ pressed }) => ({ paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: colors.border, opacity: pressed ? 0.6 : 1 })}>
      <Row style={{ justifyContent: "space-between" }}>
        <T style={{ flex: 1 }} numberOfLines={1}>{food.name}{food.brand ? ` · ${food.brand}` : ""}</T>
        <T variant="small" color={colors.text}>{kcal} kcal</T>
      </Row>
      <T variant="small">{s && s.label !== "grams" ? `per ${s.label}` : "per 100 g"} · {Math.round(((s && s.label !== "grams" ? s.grams : 100) * food.per100g.protein) / 100)} g protein</T>
    </Tap>
  );
}

interface SavedMealRow { _id: string; name: string; items: { foodName: string }[]; kcal: number; protein: number }
interface RecipeRow { _id: string; name: string; foodId: string; servingLabel?: string; perServing: { kcal: number; protein: number } | null }

const REASONS = [
  { label: "Wrong calories or macros", value: "wrong_values" },
  { label: "Wrong name", value: "wrong_name" },
  { label: "Duplicate", value: "duplicate" },
  { label: "Something else", value: "other" },
];

/** Sends a problem with a food to the review queue. */
function ReportSheet({ food, onClose }: { food: Food | null; onClose: () => void }) {
  const toast = useToast();
  const [reason, setReason] = useState("wrong_values");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  async function send() {
    if (!food) return;
    setBusy(true);
    try {
      await api("POST", `/foods/${food._id}/report`, { reason, note: note.trim() || undefined });
      toast("Thanks. We'll check it against the official values");
      setNote("");
      onClose();
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setBusy(false);
    }
  }
  return (
    <Sheet visible={!!food} onClose={onClose} title="Report a problem">
      <T variant="small">{food?.name}. Reviewers check reports against IFCT 2017 tables or the packet label.</T>
      <Chips options={REASONS} value={reason} onChange={setReason} />
      <Input value={note} onChangeText={setNote} placeholder="What looks wrong? e.g. the packet says 120 kcal per 100 g" multiline maxLength={300}
        style={{ height: 80, paddingTop: 12, textAlignVertical: "top" }} />
      <Button title="Send report" icon="send" onPress={send} loading={busy} />
    </Sheet>
  );
}

// ---------- Foods remembered on this phone, so search works without internet ----------
// Under the screen-cache prefix, so logging out clears it too.
const FOOD_CACHE = "liftiq_cache:foods";
const MAX_REMEMBERED = 400;

async function rememberFoods(foods: Food[]) {
  if (!foods.length) return;
  try {
    const old: Food[] = JSON.parse((await AsyncStorage.getItem(FOOD_CACHE)) ?? "[]");
    const byId = new Map(old.map((f) => [f._id, f]));
    for (const f of foods) byId.delete(f._id);
    const merged = [...foods, ...byId.values()].slice(0, MAX_REMEMBERED); // newest first
    await AsyncStorage.setItem(FOOD_CACHE, JSON.stringify(merged));
  } catch {
    // Not critical: offline search just has fewer foods.
  }
}

async function searchRemembered(q: string): Promise<Food[]> {
  const all: Food[] = JSON.parse((await AsyncStorage.getItem(FOOD_CACHE).catch(() => null)) ?? "[]");
  const s = q.trim().toLowerCase();
  if (!s) return all.slice(0, 40);
  return all.filter((f) => f.name.toLowerCase().includes(s) || (f.brand ?? "").toLowerCase().includes(s)).slice(0, 25);
}
