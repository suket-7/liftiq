import { useState } from "react";
import { Alert, useWindowDimensions, View } from "react-native";
import { MEASURES } from "@/components/ProgressExtras";
import { Button, Card, CardHeader, Chips, IconButton, Input, LineChart, Loading, Row, Screen, SectionHeader, T } from "@/components/ui";
import { api } from "@/lib/api";
import { localDate, prettyDate, shortDay } from "@/lib/date";
import { colors, section } from "@/lib/theme";
import { useToast } from "@/lib/toast";
import { send } from "@/lib/outbox";
import { useApi } from "@/lib/useApi";

type Key = (typeof MEASURES)[number]["key"];
type Entry = { date: string } & Partial<Record<Key, number>>;

/** Enter today's body measurements and see how each has changed. */
export default function Measurements() {
  const toast = useToast();
  const { width } = useWindowDimensions();
  const { data, error, reload } = useApi<{ measurements: Entry[] }>("/measurements");
  const [form, setForm] = useState<Partial<Record<Key, string>>>({});
  const [metric, setMetric] = useState<Key>("waist");
  const [saving, setSaving] = useState(false);
  if (!data) return <Loading error={error} onRetry={reload} />;
  const list = data.measurements;
  const last = (k: Key) => [...list].reverse().find((m) => m[k] != null)?.[k];
  const series = list.filter((m) => m[metric] != null);
  const unit = MEASURES.find((m) => m.key === metric)!.unit;

  async function save() {
    const values = Object.fromEntries(Object.entries(form).map(([k, v]) => [k, Number(String(v).replace(",", "."))]).filter(([, v]) => (v as number) > 0));
    if (!Object.keys(values).length) return toast("Enter at least one measurement", "error");
    setSaving(true);
    try {
      const r = await send({ method: "PUT", path: "/measurements", body: { date: localDate(), ...values } });
      toast(r.queued ? "Saved on this phone. It will sync when you're back online" : "Measurements saved", r.queued ? "info" : "success");
      setForm({});
      void reload();
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setSaving(false);
    }
  }

  function remove(date: string) {
    Alert.alert(`Delete measurements from ${prettyDate(date)}?`, undefined, [
      { text: "Cancel", style: "cancel" },
      { text: "Delete", style: "destructive", onPress: async () => { await api("DELETE", `/measurements/${date}`).catch(() => {}); void reload(); } },
    ]);
  }

  return (
    <Screen>
      <Card>
        <CardHeader icon="resize" color={section.progress} title="Today's measurements" subtitle="Fill in only what you measured" />
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
          {MEASURES.map((m) => (
            <View key={m.key} style={{ flexBasis: "40%", flexGrow: 1 }}>
              <Input label={`${m.label} (${m.unit})`} value={form[m.key] ?? ""} onChangeText={(v) => setForm((f) => ({ ...f, [m.key]: v }))}
                keyboardType="decimal-pad" placeholder={last(m.key) != null ? `last ${last(m.key)}` : m.unit} />
            </View>
          ))}
        </View>
        <T variant="small" color={colors.faint}>Measure in the morning, before eating, with the tape snug but not tight. Waist: at the belly button, relaxed.</T>
        <Button title="Save" icon="checkmark" onPress={save} loading={saving} disabled={!Object.values(form).some((v) => v && Number(v) > 0)} />
      </Card>

      {list.length ? (
        <>
          <Card>
            <CardHeader icon="trending-down" color={section.progress} title="Trend" subtitle={series.length > 1 ? `${MEASURES.find((m) => m.key === metric)!.label} over time` : "Two measurements are needed for a line"} />
            <Chips options={MEASURES.filter((m) => list.some((e) => e[m.key] != null)).map((m) => ({ label: m.label, value: m.key }))} value={metric} onChange={setMetric} />
            {series.length > 1 ? (
              <LineChart width={width - 66} series={[{ values: series.map((m) => m[metric]!), color: section.progress, dots: true, strokeWidth: 3 }]} labels={series.map((m) => shortDay(m.date))} unit="" />
            ) : null}
            {series.length ? <T variant="small">Latest: {series.at(-1)![metric]} {unit}</T> : null}
          </Card>

          <SectionHeader title="History" icon="time" />
          <Card>
            {[...list].reverse().map((m, i) => (
              <Row key={m.date} style={{ paddingVertical: 8, borderTopWidth: i ? 1 : 0, borderTopColor: colors.border, alignItems: "flex-start" }}>
                <View style={{ flex: 1, gap: 2 }}>
                  <T style={{ fontWeight: "700" }}>{prettyDate(m.date)}</T>
                  <T variant="small">{MEASURES.filter((x) => m[x.key] != null).map((x) => `${x.label} ${m[x.key]}${x.unit === "%" ? "%" : ""}`).join(" · ")}</T>
                </View>
                <IconButton icon="trash-outline" label={`Delete measurements from ${prettyDate(m.date)}`} color={colors.faint} size={18} onPress={() => remove(m.date)} />
              </Row>
            ))}
          </Card>
        </>
      ) : null}
    </Screen>
  );
}
