import { router, Stack, useLocalSearchParams } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { Alert, FlatList, Modal, Pressable, TextInput, View } from "react-native";
import { Button, Card, CardHeader, Chips, EmptyState, IconButton, Input, Loading, Row, Screen, T } from "@/components/ui";
import { api, type Food, type Nutrients } from "@/lib/api";
import { colors, section } from "@/lib/theme";
import { useToast } from "@/lib/toast";

interface Ingredient { food: Food; grams: number }
interface SavedRecipe {
  _id: string; name: string; ingredients: { food: string; foodName: string; grams: number }[];
  cookedGrams: number | null; servingLabel: string; servingGrams: number;
}

const SERVINGS = [
  { label: "1 katori", grams: 150 },
  { label: "1 bowl", grams: 250 },
  { label: "1 plate", grams: 300 },
  { label: "1 piece", grams: 100 },
];

/** Build a home recipe from ingredients; LiftIQ works out the nutrition per serving. id = "new" to create. */
export default function RecipeEditor() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const isNew = id === "new";
  const toast = useToast();
  const [loaded, setLoaded] = useState(isNew);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [items, setItems] = useState<Ingredient[]>([]);
  const [cooked, setCooked] = useState("");
  const [serving, setServing] = useState(SERVINGS[0]);
  const [picker, setPicker] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (isNew) return;
    (async () => {
      const { recipes } = await api<{ recipes: SavedRecipe[] }>("GET", "/recipes");
      const rec = recipes.find((r) => r._id === id);
      if (!rec) throw new Error("This recipe was deleted.");
      // Ingredient nutrition, for the live preview.
      const foods = await Promise.all(rec.ingredients.map((i) => api<{ food: Food }>("GET", `/foods/${i.food}`).then((r) => r.food)));
      setName(rec.name);
      setItems(rec.ingredients.map((i, k) => ({ food: foods[k], grams: i.grams })));
      setCooked(rec.cookedGrams ? String(rec.cookedGrams) : "");
      setServing(SERVINGS.find((s) => s.label === rec.servingLabel) ?? { label: rec.servingLabel, grams: rec.servingGrams });
      setLoaded(true);
    })().catch((e: Error) => setLoadError(e.message));
  }, [id, isNew]);

  const rawGrams = items.reduce((n, i) => n + i.grams, 0);
  const cookedGrams = Number(cooked) > 0 ? Number(cooked) : null;
  const dishGrams = cookedGrams ?? rawGrams;
  const total = useMemo(() => {
    const t = { kcal: 0, protein: 0, carbs: 0, fat: 0 };
    for (const i of items) for (const k of ["kcal", "protein", "carbs", "fat"] as const) t[k] += ((i.food.per100g as Nutrients)[k] ?? 0) * i.grams / 100;
    return t;
  }, [items]);
  const perServing = (k: keyof typeof total) => (dishGrams > 0 ? total[k] * serving.grams / dishGrams : 0);

  if (!loaded) return <Loading error={loadError} onRetry={() => router.back()} />;

  async function save() {
    setSaving(true);
    try {
      const body = {
        name: name.trim(), ingredients: items.map((i) => ({ foodId: i.food._id, grams: i.grams })),
        cookedGrams: cookedGrams ?? undefined, servingLabel: serving.label, servingGrams: serving.grams,
      };
      if (isNew) await api("POST", "/recipes", body);
      else await api("PUT", `/recipes/${id}`, body);
      toast(isNew ? `Recipe saved. Find "${name.trim()}" in food search` : "Recipe updated");
      router.back();
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setSaving(false);
    }
  }

  function remove() {
    Alert.alert("Delete this recipe?", "Days you already logged it on keep their numbers.", [
      { text: "Cancel", style: "cancel" },
      { text: "Delete", style: "destructive", onPress: async () => {
        try { await api("DELETE", `/recipes/${id}`); toast("Recipe deleted"); router.back(); }
        catch (e) { toast((e as Error).message, "error"); }
      } },
    ]);
  }

  return (
    <>
      <Stack.Screen options={{ title: isNew ? "New recipe" : "Edit recipe" }} />
      <Screen>
        <Input label="Recipe name" value={name} onChangeText={setName} placeholder="e.g. Mom's rajma" maxLength={80} />

        <Card>
          <CardHeader icon="basket" color={section.food} title="Ingredients" subtitle={items.length ? `${items.length} · ${Math.round(rawGrams).toLocaleString()} g raw` : "Weigh them before cooking"} />
          {items.map((it, i) => (
            <Row key={`${it.food._id}-${i}`} style={{ paddingVertical: 6, borderTopWidth: i ? 1 : 0, borderTopColor: colors.border }}>
              <View style={{ flex: 1 }}>
                <T style={{ fontWeight: "600" }} numberOfLines={1}>{it.food.name}</T>
                <T variant="small">{Math.round((it.food.per100g.kcal * it.grams) / 100)} kcal · {Math.round((it.food.per100g.protein * it.grams) / 100)} g protein</T>
              </View>
              <GramsBox value={it.grams} onChange={(g) => setItems((xs) => xs.map((x, k) => (k === i ? { ...x, grams: g } : x)))} label={`${it.food.name} grams`} />
              <IconButton icon="close" label={`Remove ${it.food.name}`} color={colors.faint} size={18} onPress={() => setItems((xs) => xs.filter((_, k) => k !== i))} />
            </Row>
          ))}
          <Button title="Add ingredient" icon="add" variant="secondary" onPress={() => setPicker(true)} />
        </Card>

        <Card>
          <CardHeader icon="scale" color={colors.accent} title="Cooked weight (optional)" subtitle="Weigh the whole pot after cooking" />
          <Input value={cooked} onChangeText={setCooked} keyboardType="number-pad" placeholder={rawGrams ? `${Math.round(rawGrams)} g (same as raw)` : "grams"}
            hint="Dal and rice soak up water, so the cooked dish weighs more and each katori has fewer calories. Leave empty if you don't know." />
        </Card>

        <Card>
          <CardHeader icon="restaurant" color={section.food} title="Serving size" subtitle={`${serving.label} = ${serving.grams} g`} />
          <Chips options={SERVINGS.map((s) => ({ label: `${s.label} (${s.grams} g)`, value: s.label }))} value={serving.label}
            onChange={(v) => setServing(SERVINGS.find((s) => s.label === v) ?? SERVINGS[0])} />
          {items.length ? (
            <View style={{ padding: 12, borderRadius: 14, backgroundColor: colors.cardAlt, gap: 4 }}>
              <T variant="label">Per {serving.label.replace(/^1 /, "")}</T>
              <Row style={{ justifyContent: "space-between" }}>
                <T variant="h2">{Math.round(perServing("kcal"))} kcal</T>
                <T color={colors.protein}>P {perServing("protein").toFixed(1)} g</T>
                <T color={colors.carbs}>C {Math.round(perServing("carbs"))} g</T>
                <T color={colors.fat}>F {Math.round(perServing("fat"))} g</T>
              </Row>
              <T variant="small">Whole dish: {Math.round(total.kcal).toLocaleString()} kcal · {Math.round(dishGrams).toLocaleString()} g · about {dishGrams > 0 ? Math.max(1, Math.round(dishGrams / serving.grams)) : 0} servings</T>
            </View>
          ) : null}
        </Card>

        <Button title={isNew ? "Save recipe" : "Save changes"} icon="checkmark" onPress={save} loading={saving} disabled={!name.trim() || !items.length} />
        {!isNew ? <Button title="Delete recipe" icon="trash-outline" variant="danger" onPress={remove} /> : null}
      </Screen>
      <IngredientPicker visible={picker} onClose={() => setPicker(false)} onPick={(food) => {
        const s = food.servings.find((x) => x.label !== "grams");
        setItems((xs) => [...xs, { food, grams: s?.grams ?? 100 }]);
        setPicker(false);
      }} />
    </>
  );
}

/** A small numeric field for grams. */
function GramsBox({ value, onChange, label }: { value: number; onChange: (g: number) => void; label: string }) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <Row style={{ gap: 4 }}>
      <TextInput
        value={draft ?? String(value)} onFocus={() => setDraft(String(value))} onBlur={() => setDraft(null)} selectTextOnFocus
        onChangeText={(t) => { setDraft(t); const n = Number(t.replace(",", ".")); if (n > 0) onChange(Math.min(20000, n)); }}
        keyboardType="decimal-pad" accessibilityLabel={label}
        style={{ width: 70, height: 40, borderRadius: 10, backgroundColor: colors.cardAlt, borderWidth: 1, borderColor: colors.border, color: colors.text, textAlign: "center", fontSize: 15, fontWeight: "600" }}
      />
      <T variant="small">g</T>
    </Row>
  );
}

/** Search the food list for an ingredient. */
function IngredientPicker({ visible, onClose, onPick }: { visible: boolean; onClose: () => void; onPick: (f: Food) => void }) {
  const [q, setQ] = useState("");
  const [results, setResults] = useState<Food[]>([]);
  useEffect(() => {
    if (!visible) return;
    const t = setTimeout(() => {
      api<{ foods: Food[] }>("GET", `/foods/search?q=${encodeURIComponent(q)}`).then((r) => setResults(r.foods)).catch(() => {});
    }, 250);
    return () => clearTimeout(t);
  }, [q, visible]);
  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: colors.bg, padding: 16, gap: 10 }}>
        <Row style={{ justifyContent: "space-between" }}>
          <T variant="h2">Add ingredient</T>
          <Button title="Close" variant="ghost" onPress={onClose} />
        </Row>
        <Input placeholder="Search: rajma, onion, ghee…" value={q} onChangeText={setQ} autoFocus />
        <FlatList
          data={results}
          keyExtractor={(f) => f._id}
          keyboardShouldPersistTaps="handled"
          ListEmptyComponent={q ? <EmptyState icon="search" title="No match" text="Try another name." /> : undefined}
          renderItem={({ item }) => (
            <Pressable onPress={() => onPick(item)} accessibilityRole="button" accessibilityLabel={`Add ${item.name}`}
              style={({ pressed }) => ({ paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: colors.border, opacity: pressed ? 0.6 : 1 })}>
              <T numberOfLines={1}>{item.name}</T>
              <T variant="small">{Math.round(item.per100g.kcal)} kcal · {Math.round(item.per100g.protein)} g protein per 100 g</T>
            </Pressable>
          )}
        />
      </View>
    </Modal>
  );
}
