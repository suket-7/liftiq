import type { ReactNode } from "react";
import {
  ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput,
  View, type StyleProp, type TextInputProps, type TextStyle, type ViewStyle,
} from "react-native";
import Svg, { Circle, G, Line, Path, Rect, Text as SvgText } from "react-native-svg";
import { colors, space } from "@/lib/theme";

export function Screen({ children, refreshing, onRefresh }: { children: ReactNode; refreshing?: boolean; onRefresh?: () => void }) {
  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.bg }}
      contentContainerStyle={{ padding: space.lg, gap: space.md, paddingBottom: 48 }}
      keyboardShouldPersistTaps="handled"
      refreshControl={onRefresh ? <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} tintColor={colors.muted} /> : undefined}
    >
      {children}
    </ScrollView>
  );
}

export function Card({ children, style, onPress }: { children: ReactNode; style?: StyleProp<ViewStyle>; onPress?: () => void }) {
  const body = <View style={[styles.card, style]}>{children}</View>;
  return onPress ? <Pressable onPress={onPress} style={({ pressed }) => ({ opacity: pressed ? 0.8 : 1 })}>{body}</Pressable> : body;
}

export function T({ children, style, variant = "body", color, numberOfLines, onPress }: {
  children: ReactNode; style?: StyleProp<TextStyle>; variant?: "h1" | "h2" | "h3" | "body" | "small" | "label"; color?: string; numberOfLines?: number; onPress?: () => void;
}) {
  return <Text numberOfLines={numberOfLines} onPress={onPress} style={[styles[variant], color ? { color } : null, style]}>{children}</Text>;
}

export function Button({ title, onPress, variant = "primary", loading, disabled, style }: {
  title: string; onPress: () => void; variant?: "primary" | "secondary" | "ghost" | "danger"; loading?: boolean; disabled?: boolean; style?: StyleProp<ViewStyle>;
}) {
  const bg = variant === "primary" ? colors.primary : variant === "danger" ? "transparent" : variant === "secondary" ? colors.cardAlt : "transparent";
  const fg = variant === "primary" ? "#05210F" : variant === "danger" ? colors.danger : colors.text;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || loading}
      style={({ pressed }) => [styles.button, { backgroundColor: bg, opacity: disabled ? 0.5 : pressed ? 0.8 : 1 }, variant === "secondary" && { borderWidth: 1, borderColor: colors.border }, style]}
    >
      {loading ? <ActivityIndicator color={fg} /> : <Text style={{ color: fg, fontWeight: "700", fontSize: 16 }}>{title}</Text>}
    </Pressable>
  );
}

export function Input(props: TextInputProps & { label?: string }) {
  const { label, style, ...rest } = props;
  return (
    <View style={{ gap: 6 }}>
      {label ? <T variant="label">{label}</T> : null}
      <TextInput placeholderTextColor={colors.faint} style={[styles.input, style]} {...rest} />
    </View>
  );
}

/** Row of selectable chips. */
export function Chips<V extends string | number>({ options, value, onChange, wrap = true }: {
  options: { label: string; value: V }[]; value: V | null | undefined; onChange: (v: V) => void; wrap?: boolean;
}) {
  return (
    <View style={{ flexDirection: "row", flexWrap: wrap ? "wrap" : "nowrap", gap: 8 }}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable key={String(o.value)} onPress={() => onChange(o.value)} style={[styles.chip, on && { backgroundColor: colors.primary, borderColor: colors.primary }]}>
            <Text style={{ color: on ? "#05210F" : colors.text, fontWeight: on ? "700" : "500" }}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** 1-5 rating picker with end labels. */
export function Rating({ label, value, onChange, low, high }: { label: string; value?: number | null; onChange: (v: number) => void; low: string; high: string }) {
  return (
    <View style={{ gap: 6 }}>
      <T variant="label">{label}</T>
      <Chips options={[1, 2, 3, 4, 5].map((n) => ({ label: String(n), value: n }))} value={value ?? null} onChange={onChange} />
      <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
        <T variant="small">1 = {low}</T>
        <T variant="small">5 = {high}</T>
      </View>
    </View>
  );
}

export function Row({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[{ flexDirection: "row", alignItems: "center", gap: space.sm }, style]}>{children}</View>;
}

export function Loading({ error, onRetry }: { error?: string | null; onRetry?: () => void }) {
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg, alignItems: "center", justifyContent: "center", padding: 24, gap: 12 }}>
      {error ? (
        <>
          <T style={{ textAlign: "center" }}>{error}</T>
          {onRetry ? <Button title="Try again" variant="secondary" onPress={onRetry} /> : null}
        </>
      ) : (
        <ActivityIndicator color={colors.primary} size="large" />
      )}
    </View>
  );
}

/** Circular progress ring. */
export function Ring({ value, max, size = 120, stroke = 12, color = colors.primary, children }: {
  value: number; max: number; size?: number; stroke?: number; color?: string; children?: ReactNode;
}) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const pct = max > 0 ? Math.min(1, Math.max(0, value / max)) : 0;
  return (
    <View style={{ width: size, height: size, alignItems: "center", justifyContent: "center" }}>
      <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={colors.border} strokeWidth={stroke} fill="none" />
        <Circle
          cx={size / 2} cy={size / 2} r={r} stroke={color} strokeWidth={stroke} fill="none"
          strokeDasharray={`${c} ${c}`} strokeDashoffset={c * (1 - pct)} strokeLinecap="round"
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </Svg>
      {children}
    </View>
  );
}

/** Horizontal progress bar with label and value. */
export function Bar({ label, value, max, unit = "", color = colors.primary, kind = "min" }: {
  label: string; value: number; max: number; unit?: string; color?: string; kind?: "min" | "max";
}) {
  const pct = max > 0 ? Math.min(1, value / max) : 0;
  const over = kind === "max" && value > max;
  const barColor = over ? colors.danger : color;
  const fmt = (n: number) => (n >= 100 ? Math.round(n) : Math.round(n * 10) / 10);
  return (
    <View style={{ gap: 4 }}>
      <Row style={{ justifyContent: "space-between" }}>
        <T variant="small" color={colors.text}>{label}</T>
        <T variant="small">{fmt(value)} / {fmt(max)} {unit}{kind === "max" ? " max" : ""}</T>
      </Row>
      <View style={{ height: 8, backgroundColor: colors.border, borderRadius: 4, overflow: "hidden" }}>
        <View style={{ width: `${pct * 100}%`, height: "100%", backgroundColor: barColor, borderRadius: 4 }} />
      </View>
    </View>
  );
}

/** Minimal line chart: one or more series over the same x positions. */
export function LineChart({ series, labels, height = 160, width = 320, unit = "" }: {
  series: { values: (number | null)[]; color: string; dots?: boolean; strokeWidth?: number }[];
  labels?: string[]; height?: number; width?: number; unit?: string;
}) {
  const all = series.flatMap((s) => s.values.filter((v): v is number => v != null));
  if (all.length === 0) return <T variant="small">No data yet.</T>;
  const pad = { l: 36, r: 8, t: 8, b: labels ? 20 : 8 };
  let min = Math.min(...all), max = Math.max(...all);
  if (max - min < 1) { min -= 0.5; max += 0.5; }
  const n = Math.max(...series.map((s) => s.values.length));
  const x = (i: number) => pad.l + (n <= 1 ? 0 : (i / (n - 1)) * (width - pad.l - pad.r));
  const y = (v: number) => pad.t + (1 - (v - min) / (max - min)) * (height - pad.t - pad.b);
  const fmt = (v: number) => (Math.abs(v) >= 100 ? Math.round(v) : Math.round(v * 10) / 10);
  return (
    <Svg width={width} height={height}>
      {[max, (max + min) / 2, min].map((v, i) => (
        <SvgText key={i} x={pad.l - 6} y={y(v) + 4} fill={colors.faint} fontSize={10} textAnchor="end">{fmt(v)}{unit}</SvgText>
      ))}
      <Line x1={pad.l} x2={width - pad.r} y1={y(min)} y2={y(min)} stroke={colors.border} />
      {series.map((s, si) => {
        let d = "";
        s.values.forEach((v, i) => { if (v != null) d += `${d ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`; });
        return (
          <G key={si}>
            <Path d={d} stroke={s.color} strokeWidth={s.strokeWidth ?? 2} fill="none" />
            {s.dots ? s.values.map((v, i) => (v != null ? <Circle key={i} cx={x(i)} cy={y(v)} r={2.5} fill={s.color} /> : null)) : null}
          </G>
        );
      })}
      {labels ? [0, Math.floor((labels.length - 1) / 2), labels.length - 1].filter((v, i, a) => a.indexOf(v) === i && labels[v]).map((i) => (
        <SvgText key={i} x={x(i)} y={height - 4} fill={colors.faint} fontSize={10} textAnchor={i === 0 ? "start" : i === labels.length - 1 ? "end" : "middle"}>{labels[i]}</SvgText>
      )) : null}
    </Svg>
  );
}

/** Simple vertical bar chart with an optional goal line. */
export function BarChart({ values, labels, goal, height = 140, width = 320, color = colors.accent }: {
  values: number[]; labels: string[]; goal?: number; height?: number; width?: number; color?: string;
}) {
  const max = Math.max(goal ?? 0, ...values, 1);
  const pad = { t: 8, b: 20 };
  const bw = width / Math.max(values.length, 1);
  const h = (v: number) => (v / max) * (height - pad.t - pad.b);
  return (
    <Svg width={width} height={height}>
      {values.map((v, i) => (
        <Rect key={i} x={i * bw + bw * 0.2} y={height - pad.b - h(v)} width={bw * 0.6} height={Math.max(1, h(v))} rx={3} fill={goal && v >= goal ? colors.primary : color} />
      ))}
      {goal ? <Line x1={0} x2={width} y1={height - pad.b - h(goal)} y2={height - pad.b - h(goal)} stroke={colors.warn} strokeDasharray="4 4" /> : null}
      {labels.map((l, i) => (
        <SvgText key={i} x={i * bw + bw / 2} y={height - 4} fill={colors.faint} fontSize={10} textAnchor="middle">{l}</SvgText>
      ))}
    </Svg>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.card, borderRadius: 16, padding: space.lg, gap: space.sm, borderWidth: 1, borderColor: colors.border },
  h1: { color: colors.text, fontSize: 28, fontWeight: "800" },
  h2: { color: colors.text, fontSize: 20, fontWeight: "700" },
  h3: { color: colors.text, fontSize: 16, fontWeight: "700" },
  body: { color: colors.text, fontSize: 15, lineHeight: 21 },
  small: { color: colors.muted, fontSize: 13, lineHeight: 18 },
  label: { color: colors.muted, fontSize: 12, fontWeight: "700", textTransform: "uppercase", letterSpacing: 0.6 },
  button: { height: 50, borderRadius: 12, alignItems: "center", justifyContent: "center", paddingHorizontal: 20 },
  input: { backgroundColor: colors.cardAlt, borderColor: colors.border, borderWidth: 1, borderRadius: 10, paddingHorizontal: 14, height: 48, color: colors.text, fontSize: 16 },
  chip: { paddingHorizontal: 14, paddingVertical: 9, borderRadius: 20, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.cardAlt },
});
