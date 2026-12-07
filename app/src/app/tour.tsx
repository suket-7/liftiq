import Ionicons from "@expo/vector-icons/Ionicons";
import { router, useLocalSearchParams } from "expo-router";
import { useRef, useState, type ComponentProps, type ReactNode } from "react";
import { Animated, ScrollView, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ExerciseFigure } from "@/components/ExerciseFigure";
import { Bar, Button, Glow, IconBadge, LineChart, Ring, Row, T } from "@/components/ui";
import { api, type User } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { haptic } from "@/lib/haptics";
import { useReducedMotion } from "@/lib/motion";
import { colors, section } from "@/lib/theme";

type IconName = ComponentProps<typeof Ionicons>["name"];
interface Slide { key: string; color: string; icon: IconName; title: string; points: string[]; tip?: string; art: (w: number) => ReactNode }

const DEMO_SQUAT = { name: "Squat", pattern: "squat_back", equipment: "barbell" as const, primary: ["quads", "glutes"], secondary: ["hamstrings", "back"] };

function slides(name: string): Slide[] {
  return [
    {
      key: "welcome", color: section.today, icon: "sparkles",
      title: `Welcome to LiftIQ${name ? `, ${name}` : ""}`,
      points: [
        "Your coach for training, food and recovery, built for Indian lifters",
        "Everything is worked out from what you log, so the more you log, the smarter it gets",
        "Here's a one-minute tour of how it all works",
      ],
      art: () => (
        <View style={{ width: 120, height: 120, borderRadius: 36, backgroundColor: colors.primary, alignItems: "center", justifyContent: "center", shadowColor: colors.primary, shadowOpacity: 0.6, shadowRadius: 30, elevation: 12 }}>
          <Ionicons name="barbell" size={64} color={colors.onPrimary} />
        </View>
      ),
    },
    {
      key: "today", color: section.today, icon: "today",
      title: "Start every day on Today",
      points: [
        "Your readiness score shows how recovered you are, from sleep, soreness and recent training",
        "See the calories and protein you have left for the day",
        "Today's workout is waiting, with the weights to lift",
      ],
      tip: "Do the 10-second morning check-in for an accurate score",
      art: () => (
        <Row style={{ gap: 24 }}>
          <Ring value={82} max={100} size={120} stroke={12} color={colors.primary}>
            <T variant="h1">82</T>
            <T variant="small">ready</T>
          </Ring>
          <Ring value={1350} max={2400} size={96} stroke={10} color={colors.warn}>
            <T variant="h3">1050</T>
            <T variant="small">kcal left</T>
          </Ring>
        </Row>
      ),
    },
    {
      key: "train", color: section.train, icon: "barbell",
      title: "Train smarter",
      points: [
        "Follow your plan: LiftIQ suggests the weight and reps for every set",
        "Tick ✓ after each set and a rest timer starts",
        "See what you lifted last time, so you know what to beat",
        "Build My workouts and ★ your favourite exercises",
        "Tap any exercise to watch how it's done and which muscles it works",
      ],
      art: () => <ExerciseFigure exercise={DEMO_SQUAT} size={170} />,
    },
    {
      key: "food", color: section.food, icon: "restaurant",
      title: "Log food in seconds",
      points: [
        "Tap + on a meal and search 380+ Indian foods: roti, dal, biryani, chaat…",
        "Scan a packet's barcode, or snap a photo of your plate",
        "⚡ Quick add for restaurant meals",
        "Tap any entry to change the amount, or copy yesterday's meal in one tap",
      ],
      art: (w) => (
        <View style={{ gap: 14, width: Math.min(280, w - 80) }}>
          <Row style={{ justifyContent: "space-between" }}>
            {(["search", "barcode-outline", "camera-outline", "flash-outline"] as IconName[]).map((i) => <IconBadge key={i} icon={i} color={section.food} size={52} />)}
          </Row>
          <Bar label="Protein" value={96} max={140} unit="g" color={colors.protein} />
          <Bar label="Carbs" value={180} max={290} unit="g" color={colors.carbs} />
          <Bar label="Fat" value={48} max={70} unit="g" color={colors.fat} />
        </View>
      ),
    },
    {
      key: "recovery", color: section.recovery, icon: "battery-charging",
      title: "Recover well",
      points: [
        "Morning check-in: sleep, soreness, energy and stress",
        "See which muscles are ready, recovering or still tired",
        "On low-readiness days, your workout gets lighter automatically",
      ],
      art: (w) => (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, width: Math.min(300, w - 60), justifyContent: "center" }}>
          {([["Chest", colors.primary, "ready"], ["Back", colors.warn, "recovering"], ["Quads", colors.danger, "tired"], ["Triceps", colors.primary, "ready"], ["Glutes", colors.warn, "recovering"], ["Biceps", colors.primary, "ready"]] as const).map(([m, c, s]) => (
            <View key={m} style={{ width: "30%", padding: 10, borderRadius: 12, backgroundColor: colors.cardAlt, borderLeftWidth: 4, borderLeftColor: c }}>
              <T style={{ fontWeight: "700" }}>{m}</T>
              <T variant="small" color={c}>{s}</T>
            </View>
          ))}
        </View>
      ),
    },
    {
      key: "progress", color: section.progress, icon: "trending-up",
      title: "Watch your progress",
      points: [
        "Weigh in most mornings: the trend line smooths out daily water swings",
        "Your calorie target adjusts as LiftIQ learns your real maintenance",
        "Strength charts show every lift going up",
      ],
      art: (w) => {
        const scale = [74.2, 73.8, 74.1, 73.5, 73.6, 73.1, 73.3, 72.8, 72.9, 72.5, 72.6, 72.2];
        const trend = scale.map((_, i, a) => Math.round(a.slice(Math.max(0, i - 3), i + 1).reduce((s, x, _j, arr) => s + x / arr.length, 0) * 10) / 10);
        return (
          <LineChart width={Math.min(300, w - 60)} height={150}
            series={[{ values: scale, color: colors.faint, dots: true, strokeWidth: 0 }, { values: trend, color: section.progress, strokeWidth: 3 }]} />
        );
      },
    },
    {
      key: "coach", color: section.coach, icon: "chatbubbles",
      title: "Ask your AI coach",
      points: [
        "Questions about training, diet or recovery, answered using your own data",
        "Find it on Today: tap \"Ask the AI coach\"",
      ],
      tip: "You can replay this tour any time from Progress → Help",
      art: (w) => (
        <View style={{ gap: 8, width: Math.min(300, w - 60) }}>
          <View style={{ alignSelf: "flex-end", maxWidth: "85%", padding: 12, borderRadius: 16, borderBottomRightRadius: 4, backgroundColor: colors.primaryDark }}>
            <T>Veg dinner ideas to hit my protein?</T>
          </View>
          <View style={{ alignSelf: "flex-start", maxWidth: "90%", padding: 12, borderRadius: 16, borderBottomLeftRadius: 4, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border }}>
            <T>You have ~45 g protein left. Try 200 g paneer bhurji with 2 roti (~45 g), or soya chunk pulao with curd (~35 g).</T>
          </View>
        </View>
      ),
    },
  ];
}

/** First-run tour: swipe through what each part of the app does. */
export default function Tour() {
  /** replay: opened from Progress (don't record anything). start: open at a given slide (0-based). */
  const { replay, start } = useLocalSearchParams<{ replay?: string; start?: string }>();
  const { user, setUser } = useAuth();
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const list = slides(user?.name.split(" ")[0] ?? "");
  const first = Math.min(list.length - 1, Math.max(0, Number(start) || 0));
  const [index, setIndex] = useState(first);
  const [finishing, setFinishing] = useState(false);
  const scrollX = useState(() => new Animated.Value(first * width))[0];
  const pager = useRef<{ scrollTo: (o: { x: number; animated?: boolean }) => void } | null>(null);
  const last = index === list.length - 1;

  function goTo(i: number) {
    haptic.select();
    pager.current?.scrollTo({ x: i * width, animated: !reduced });
    setIndex(i);
  }

  async function finish() {
    haptic.success();
    if (replay) return router.back();
    setFinishing(true);
    try {
      const r = await api<{ user: User }>("PUT", "/me/tour", { seen: true });
      setUser(r.user);
    } catch {
      // Offline: still let them in. The tour may show once more next time.
      if (user) setUser({ ...user, tourSeen: true });
    }
    router.replace("/(tabs)");
  }

  const slideColor = list[index].color;

  return (
    <View style={{ flex: 1, width: "100%", overflow: "hidden", backgroundColor: colors.bg, paddingTop: insets.top, paddingBottom: insets.bottom + 12 }}>
      <Glow color={slideColor} size={width * 1.3} opacity={0.22} style={{ top: -width * 0.45, left: -width * 0.15 }} />

      <Row style={{ justifyContent: "space-between", paddingHorizontal: 16, height: 48 }}>
        <T variant="small" color={colors.faint}>{index + 1} of {list.length}</T>
        {!last ? <Button title="Skip" variant="ghost" style={{ height: 40, paddingHorizontal: 10 }} onPress={finish} accessibilityHint="Closes the tour" /> : <View />}
      </Row>

      <Animated.ScrollView
        ref={pager as never}
        horizontal
        pagingEnabled
        onLayout={() => { if (first > 0) pager.current?.scrollTo({ x: first * width, animated: false }); }}
        showsHorizontalScrollIndicator={false}
        scrollEventThrottle={16}
        onScroll={Animated.event([{ nativeEvent: { contentOffset: { x: scrollX } } }], { useNativeDriver: true })}
        onMomentumScrollEnd={(e) => setIndex(Math.round(e.nativeEvent.contentOffset.x / width))}
        style={{ flex: 1 }}
      >
        {list.map((s, i) => {
          const range = [(i - 1) * width, i * width, (i + 1) * width];
          const artStyle = reduced ? {} : {
            opacity: scrollX.interpolate({ inputRange: range, outputRange: [0, 1, 0], extrapolate: "clamp" }),
            transform: [
              { scale: scrollX.interpolate({ inputRange: range, outputRange: [0.75, 1, 0.75], extrapolate: "clamp" }) },
              { translateX: scrollX.interpolate({ inputRange: range, outputRange: [width * 0.25, 0, -width * 0.25], extrapolate: "clamp" }) },
            ],
          };
          return (
            <ScrollView key={s.key} style={{ width }} contentContainerStyle={{ paddingHorizontal: 24, gap: 18, paddingBottom: 16 }} showsVerticalScrollIndicator={false} accessibilityLabel={`${s.title}. ${s.points.join(". ")}`}>
              <Animated.View style={[{ height: 230, alignItems: "center", justifyContent: "center" }, artStyle]}>{s.art(width)}</Animated.View>
              <Row style={{ gap: 10 }}>
                <IconBadge icon={s.icon} color={s.color} size={36} />
                <T variant="h1" style={{ flex: 1, fontSize: 26 }}>{s.title}</T>
              </Row>
              <View style={{ gap: 10 }}>
                {s.points.map((p) => (
                  <Row key={p} style={{ alignItems: "flex-start", gap: 10 }}>
                    <Ionicons name="checkmark-circle" size={20} color={s.color} style={{ marginTop: 1 }} />
                    <T style={{ flex: 1 }}>{p}</T>
                  </Row>
                ))}
              </View>
              {s.tip ? (
                <Row style={{ gap: 8, padding: 12, borderRadius: 14, backgroundColor: s.color + "18", borderWidth: 1, borderColor: s.color + "40" }}>
                  <Ionicons name="bulb-outline" size={18} color={s.color} />
                  <T variant="small" color={colors.text} style={{ flex: 1 }}>{s.tip}</T>
                </Row>
              ) : null}
            </ScrollView>
          );
        })}
      </Animated.ScrollView>

      {/* Page dots: the current one is wider and coloured */}
      <View style={{ flexDirection: "row", justifyContent: "center", gap: 6, paddingVertical: 12 }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {list.map((s, i) => (
          <View key={s.key} style={{ width: i === index ? 22 : 8, height: 8, borderRadius: 4, backgroundColor: i === index ? slideColor : colors.border }} />
        ))}
      </View>

      <Row style={{ paddingHorizontal: 24, gap: 12 }}>
        {index > 0 ? <View style={{ flex: 1 }}><Button title="Back" variant="secondary" onPress={() => goTo(index - 1)} /></View> : null}
        <View style={{ flex: 2 }}>
          <Button
            title={last ? (replay ? "Done" : "Let's go") : "Next"} icon={last ? "rocket-outline" : "arrow-forward"}
            onPress={() => (last ? void finish() : goTo(index + 1))} loading={finishing}
          />
        </View>
      </Row>
    </View>
  );
}
