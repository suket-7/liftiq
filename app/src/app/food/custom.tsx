import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Alert } from "react-native";
import { Button, Card, Chips, Input, Row, Screen, T } from "@/components/ui";
import { api, type Food } from "@/lib/api";
import { colors } from "@/lib/theme";

const FIELDS = [
  { key: "kcal", label: "Energy (kcal)", required: true },
  { key: "protein", label: "Protein (g)", required: true },
  { key: "carbs", label: "Carbohydrate (g)", required: true },
  { key: "fat", label: "Total fat (g)", required: true },
  { key: "fiber", label: "Dietary fibre (g)" },
  { key: "sodium", label: "Sodium (mg)" },
  { key: "calcium", label: "Calcium (mg)" },
  { key: "iron", label: "Iron (mg)" },
] as const;

/** Enter a packaged food from its label. Indian labels (FSSAI) list values per 100 g. */
export default function CustomFood() {
  const { barcode, meal, date, replace } = useLocalSearchParams<{ barcode?: string; meal?: string; date?: string; replace?: string }>();
  const [name, setName] = useState("");
  const [brand, setBrand] = useState("");
  const [diet, setDiet] = useState<"veg" | "egg" | "nonveg">("veg");
  const [values, setValues] = useState<Record<string, string>>({});
  const [serving, setServing] = useState("");
  const [saving, setSaving] = useState(false);

  const num = (s?: string) => Number((s ?? "").replace(",", ".")) || 0;
  const valid = name.trim() && FIELDS.filter((f) => "required" in f).every((f) => values[f.key]?.trim());

  async function save() {
    setSaving(true);
    try {
      const per100g = Object.fromEntries(FIELDS.map((f) => [f.key, num(values[f.key])]));
      const { food } = await api<{ food: Food }>("POST", "/foods", {
        name: name.trim(), brand: brand.trim() || undefined, barcode: barcode || undefined, diet, per100g,
        servingGrams: num(serving) || undefined, servingLabel: num(serving) ? `1 serving (${num(serving)} g)` : undefined,
      });
      router.replace(`/food/add?meal=${meal ?? "lunch"}&date=${date ?? ""}&foodId=${food._id}`);
    } catch (e) {
      Alert.alert("Couldn't save", (e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Screen>
      {barcode ? <T color={colors.warn}>{replace ? "Enter the values from your packet. Your version is used the next time you scan it." : `Barcode ${barcode} isn't in our database yet. Add it once from the label and it's saved for next time.`}</T> : null}
      <Card>
        <Input label="Product name" value={name} onChangeText={setName} placeholder="e.g. Protein bar, chocolate" />
        <Input label="Brand (optional)" value={brand} onChangeText={setBrand} />
        <T variant="label">Type</T>
        <Chips options={[{ label: "🟢 Veg", value: "veg" }, { label: "Egg", value: "egg" }, { label: "🔴 Non-veg", value: "nonveg" }]} value={diet} onChange={(v) => setDiet(v as typeof diet)} />
      </Card>
      <Card>
        <T variant="h3">Nutrition per 100 g</T>
        <T variant="small">{'Copy the "per 100 g" column from the label.'}</T>
        {FIELDS.map((f) => (
          <Row key={f.key}>
            <T style={{ flex: 1 }}>{f.label}{"required" in f ? " *" : ""}</T>
            <Input style={{ width: 110 }} value={values[f.key] ?? ""} onChangeText={(t) => setValues((v) => ({ ...v, [f.key]: t }))} keyboardType="decimal-pad" placeholder="0" />
          </Row>
        ))}
        <Input label="Serving size in grams (optional)" value={serving} onChangeText={setServing} keyboardType="decimal-pad" placeholder="e.g. 30" />
      </Card>
      <Button title="Save food" icon="checkmark" onPress={save} loading={saving} disabled={!valid} />
    </Screen>
  );
}
