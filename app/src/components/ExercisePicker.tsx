import Ionicons from "@expo/vector-icons/Ionicons";
import { router } from "expo-router";
import { useMemo, useState, type ComponentProps, type ReactNode } from "react";
import { FlatList, Modal, Pressable, ScrollView, useWindowDimensions, View } from "react-native";
import { Button, Chips, EmptyState, IconButton, Input, Row, Sheet, Skeleton, T } from "@/components/ui";
import { ExerciseFigure } from "@/components/ExerciseFigure";
import type { Exercise } from "@/lib/api";
import { motionFor } from "@/lib/exerciseMotion";
import { EQUIPMENT_LABEL, MUSCLE_LABEL, targetsText, useExercises, useFavorites } from "@/lib/exercises";
import { haptic } from "@/lib/haptics";
import { colors } from "@/lib/theme";

const MUSCLE_FILTERS = [
  { label: "All", value: "all" },
  { label: "★ Favourites", value: "fav" },
  ...Object.entries(MUSCLE_LABEL).map(([value, label]) => ({ label, value })),
];
const EQUIPMENT_FILTERS = [
  { label: "Any equipment", value: "any" },
  { label: "Bodyweight (home)", value: "bodyweight" },
  { label: "Dumbbells", value: "dumbbell" },
  { label: "Barbell", value: "barbell" },
  { label: "Machine", value: "machine" },
  { label: "Cable", value: "cable" },
];

/** Details for one exercise: animation, muscles worked, how-to cues, and a favourite star. */
export function ExerciseSheet({ exercise, onClose, action }: {
  exercise: Exercise | null; onClose: () => void; action?: { title: string; onPress: (e: Exercise) => void };
}) {
  const { isFavorite, toggle } = useFavorites();
  const { height } = useWindowDimensions();
  const [shown, setShown] = useState<Exercise | null>(exercise);
  if (exercise && exercise !== shown) setShown(exercise); // keep content while the sheet slides away
  const e = exercise ?? shown;
  if (!e) return null;
  const cues = motionFor(e.pattern)?.cues ?? [];
  const fav = isFavorite(e.id);

  return (
    <Sheet visible={!!exercise} onClose={onClose} title={e.name}>
      <ScrollView style={{ maxHeight: height * 0.62 }} contentContainerStyle={{ gap: 12 }}>
        <View style={{ alignItems: "center" }}>
          <ExerciseFigure exercise={e} size={Math.min(220, height * 0.28)} />
        </View>
        <Row style={{ flexWrap: "wrap" }}>
          <Tag text={EQUIPMENT_LABEL[e.equipment] ?? e.equipment} icon="barbell-outline" />
          <Tag text={e.compound ? "Compound (several joints)" : "Isolation (one joint)"} icon="git-merge-outline" />
        </Row>
        <View style={{ gap: 6 }}>
          <T variant="label">Muscles worked</T>
          <Row style={{ flexWrap: "wrap" }}>
            {e.primary.map((m) => <Tag key={m} text={MUSCLE_LABEL[m] ?? m} strong />)}
            {e.secondary.map((m) => <Tag key={m} text={MUSCLE_LABEL[m] ?? m} />)}
          </Row>
          <T variant="small" color={colors.faint}>Bright green = main muscles, dark green = helpers. They&apos;re highlighted on the figure too.</T>
        </View>
        {cues.length ? (
          <View style={{ gap: 6 }}>
            <T variant="label">How to do it</T>
            {cues.map((c, i) => (
              <Row key={i} style={{ alignItems: "flex-start" }}>
                <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: colors.primarySoft, alignItems: "center", justifyContent: "center", marginTop: 1 }}>
                  <T variant="small" color={colors.primary} style={{ fontWeight: "700" }}>{i + 1}</T>
                </View>
                <T style={{ flex: 1 }}>{c}</T>
              </Row>
            ))}
          </View>
        ) : null}
      </ScrollView>
      <Row>
        <View style={{ flex: 1 }}><Button title={fav ? "Favourited" : "Favourite"} icon={fav ? "star" : "star-outline"} variant="secondary" onPress={() => void toggle(e.id)} accessibilityHint={fav ? "Removes it from your favourites" : "Adds it to your favourites"} /></View>
        <View style={{ flex: 1 }}><Button title="History" icon="stats-chart-outline" variant="secondary" onPress={() => { onClose(); router.push(`/exercise/${e.id}`); }} /></View>
      </Row>
      {action ? <Button title={action.title} icon="add" onPress={() => action.onPress(e)} /> : null}
    </Sheet>
  );
}

function Tag({ text, strong, icon }: { text: string; strong?: boolean; icon?: ComponentProps<typeof Ionicons>["name"] }) {
  return (
    <Row style={{ gap: 4, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 12, backgroundColor: strong ? colors.primarySoft : colors.cardAlt, borderWidth: 1, borderColor: strong ? colors.primary : colors.border }}>
      {icon ? <Ionicons name={icon} size={13} color={colors.muted} /> : null}
      <T variant="small" color={strong ? colors.primary : colors.text} style={{ fontWeight: strong ? "700" : "500" }}>{text}</T>
    </Row>
  );
}

/**
 * Searchable, filterable exercise list. Favourites come first. Tap a row to pick it
 * (or open its details if there's no `onPick`); the ⓘ button always opens details.
 */
export function ExerciseList({ onPick, pickLabel = "Add to workout", header }: {
  onPick?: (e: Exercise) => void; pickLabel?: string; header?: ReactNode;
}) {
  const { exercises, error } = useExercises();
  const { isFavorite, toggle, favorites } = useFavorites();
  const [q, setQ] = useState("");
  const [muscle, setMuscle] = useState("all");
  const [equipment, setEquipment] = useState("any");
  const [details, setDetails] = useState<Exercise | null>(null);

  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    return (exercises ?? [])
      .filter((e) => !s || e.name.toLowerCase().includes(s) || [...e.primary, ...e.secondary].some((m) => m.includes(s)))
      .filter((e) => (muscle === "all" ? true : muscle === "fav" ? favorites.includes(e.id) : e.primary.includes(muscle)))
      .filter((e) => equipment === "any" || e.equipment === equipment)
      .sort((a, b) => Number(favorites.includes(b.id)) - Number(favorites.includes(a.id)));
  }, [exercises, q, muscle, equipment, favorites]);

  return (
    <View style={{ flex: 1 }}>
      <FlatList
        data={list}
        keyExtractor={(e) => e.id}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={{ paddingBottom: 40 }}
        initialNumToRender={12}
        ListHeaderComponent={
          <View style={{ gap: 10, paddingBottom: 6 }}>
            {header}
            <Input placeholder="Search: bench, curl, legs…" value={q} onChangeText={setQ} />
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingRight: 8 }}>
              <Chips options={MUSCLE_FILTERS} value={muscle} onChange={setMuscle} wrap={false} />
            </ScrollView>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingRight: 8 }}>
              <Chips options={EQUIPMENT_FILTERS} value={equipment} onChange={setEquipment} wrap={false} />
            </ScrollView>
            {exercises ? <T variant="small">{list.length} exercise{list.length === 1 ? "" : "s"}</T> : null}
          </View>
        }
        ListEmptyComponent={
          error ? <EmptyState icon="cloud-offline-outline" title="Couldn't load exercises" text={error} />
            : !exercises ? <View style={{ gap: 8 }}>{[0, 1, 2, 3].map((i) => <Skeleton key={i} height={64} radius={12} />)}</View>
              : muscle === "fav" ? <EmptyState icon="star-outline" title="No favourites yet" text="Tap the ☆ next to any exercise to keep it here." />
                : <EmptyState icon="search" title="No exercises match" text="Try another name or clear the filters." />
        }
        renderItem={({ item }) => (
          <Pressable
            onPress={() => { haptic.tap(); if (onPick) onPick(item); else setDetails(item); }}
            accessibilityRole="button"
            accessibilityLabel={`${item.name}. ${targetsText(item)}. ${onPick ? pickLabel : "Show details"}`}
            style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: colors.border, opacity: pressed ? 0.6 : 1 })}
          >
            <ExerciseFigure exercise={item} size={56} animate={false} />
            <View style={{ flex: 1, gap: 2 }}>
              <T style={{ fontWeight: "600" }} numberOfLines={1}>{item.name}</T>
              <T variant="small" numberOfLines={1}>{targetsText(item)}</T>
              <T variant="small" color={colors.faint}>{EQUIPMENT_LABEL[item.equipment]}</T>
            </View>
            <IconButton icon="information-circle-outline" label={`About ${item.name}`} color={colors.muted} size={22} onPress={() => setDetails(item)} />
            <IconButton
              icon={isFavorite(item.id) ? "star" : "star-outline"}
              label={isFavorite(item.id) ? `Remove ${item.name} from favourites` : `Add ${item.name} to favourites`}
              color={isFavorite(item.id) ? colors.warn : colors.muted} size={22}
              onPress={() => void toggle(item.id)}
            />
          </Pressable>
        )}
      />
      <ExerciseSheet
        exercise={details}
        onClose={() => setDetails(null)}
        action={onPick ? { title: pickLabel, onPress: (e) => { setDetails(null); onPick(e); } } : undefined}
      />
    </View>
  );
}

/** Full-screen picker used while logging a workout and when building one. */
export function ExercisePicker({ visible, onPick, onClose, title = "Add exercise" }: {
  visible: boolean; onPick: (e: Exercise) => void; onClose: () => void; title?: string;
}) {
  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: colors.bg, padding: 16, gap: 8 }}>
        <Row style={{ justifyContent: "space-between" }}>
          <T variant="h2">{title}</T>
          <Button title="Close" variant="ghost" onPress={onClose} />
        </Row>
        <ExerciseList onPick={onPick} />
      </View>
    </Modal>
  );
}
