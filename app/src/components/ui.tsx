import Ionicons from "@expo/vector-icons/Ionicons";
import {
  Children, Fragment, isValidElement, useEffect, useId, useState,
  type ComponentProps, type ReactElement, type ReactNode,
} from "react";
import {
  ActivityIndicator, Animated, Easing, KeyboardAvoidingView, Modal, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput,
  View, type PressableProps, type PressableStateCallbackType, type StyleProp, type TextInputProps, type TextStyle, type ViewStyle,
} from "react-native";
import { BlurView } from "expo-blur";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Circle, Defs, G, Line, LinearGradient, Path, RadialGradient, Rect, Stop, Text as SvgText } from "react-native-svg";
import { haptic } from "@/lib/haptics";
import { useReducedMotion } from "@/lib/motion";
import { colors, gradients, space } from "@/lib/theme";

type IconName = ComponentProps<typeof Ionicons>["name"];

// ---------- Motion ----------

/** Fades and slides its children in once, when first shown. `delay` staggers a list. */
export function FadeIn({ children, delay = 0, style }: { children: ReactNode; delay?: number; style?: StyleProp<ViewStyle> }) {
  const reduced = useReducedMotion();
  const anim = useState(() => new Animated.Value(reduced ? 1 : 0))[0];
  useEffect(() => {
    if (reduced) return anim.setValue(1);
    Animated.timing(anim, { toValue: 1, duration: 320, delay, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [anim, delay, reduced]);
  return (
    <Animated.View style={[style, { opacity: anim, transform: [{ translateY: anim.interpolate({ inputRange: [0, 1], outputRange: [14, 0] }) }] }]}>
      {children}
    </Animated.View>
  );
}

/**
 * Shrinks slightly while pressed, then springs back with a little bounce: makes taps feel physical.
 * `glow` goes 0 → 1 while pressed, for a soft light-up on top of the pressed element.
 */
function usePressScale(amount = 0.97) {
  const reduced = useReducedMotion();
  const scale = useState(() => new Animated.Value(1))[0];
  const glow = useState(() => new Animated.Value(0))[0];
  const to = (v: number) => () => {
    const down = v !== 1;
    Animated.timing(glow, { toValue: down ? 1 : 0, duration: down ? 90 : 260, easing: Easing.out(Easing.quad), useNativeDriver: true }).start();
    if (!reduced) Animated.spring(scale, { toValue: v, useNativeDriver: true, speed: down ? 50 : 18, bounciness: down ? 0 : 10 }).start();
  };
  return { scale, glow, onPressIn: to(amount), onPressOut: to(1) };
}

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

/**
 * Use instead of Pressable for anything tappable: it presses in and springs back, like the app's buttons.
 * Takes the same props as Pressable, including a style function of { pressed }.
 */
export function Tap({ style, onPressIn, onPressOut, scaleTo = 0.96, ...rest }: PressableProps & { scaleTo?: number }) {
  const press = usePressScale(scaleTo);
  const [pressed, setPressed] = useState(false);
  const resolved = typeof style === "function" ? style({ pressed, hovered: false } as PressableStateCallbackType) : style;
  return (
    <AnimatedPressable
      {...rest}
      onPressIn={(e) => { setPressed(true); press.onPressIn(); onPressIn?.(e); }}
      onPressOut={(e) => { setPressed(false); press.onPressOut(); onPressOut?.(e); }}
      style={[resolved, { transform: [{ scale: press.scale }] }]}
    />
  );
}

/** A soft white light over a pressed element. Place it last inside a view with overflow hidden. */
function PressGlow({ glow, strength = 0.12, radius = 0 }: { glow: Animated.Value; strength?: number; radius?: number }) {
  return (
    <Animated.View
      pointerEvents="none"
      style={[StyleSheet.absoluteFill, { borderRadius: radius, backgroundColor: "#FFFFFF", opacity: glow.interpolate({ inputRange: [0, 1], outputRange: [0, strength] }) }]}
    />
  );
}

/**
 * The soft coloured light behind every screen. The glass cards are see-through, so this is what gives them depth.
 * Fixed in place: it doesn't scroll with the page.
 */
export function Backdrop() {
  return (
    <View pointerEvents="none" accessible={false} style={[StyleSheet.absoluteFill, { overflow: "hidden" }]}>
      <Glow color={colors.primary} size={520} opacity={0.16} style={{ top: -260, right: -200 }} />
      <Glow color="#A78BFA" size={480} opacity={0.12} style={{ top: 220, left: -260 }} />
      <Glow color={colors.accent} size={520} opacity={0.1} style={{ bottom: -280, right: -180 }} />
    </View>
  );
}

/** Each top-level child of a Screen, with fragments opened up so their children keep the screen's spacing. */
function flatten(children: ReactNode, prefix = ""): { key: string; node: ReactNode }[] {
  const out: { key: string; node: ReactNode }[] = [];
  Children.forEach(children, (child, i) => {
    if (child == null || typeof child === "boolean") return;
    if (isValidElement(child) && child.type === Fragment) {
      out.push(...flatten((child as ReactElement<{ children?: ReactNode }>).props.children, `${prefix}${i}.`));
    } else {
      out.push({ key: `${prefix}${isValidElement(child) && child.key != null ? child.key : i}`, node: child });
    }
  });
  return out;
}

// ---------- Gradients ----------

/** A safe id for SVG gradient references (React's ids contain ":" which SVG urls dislike). */
function useSvgId(prefix: string) {
  return prefix + useId().replace(/[^a-zA-Z0-9]/g, "");
}

/** Fills its box with a diagonal gradient, behind its children. */
export function Gradient({ from, to, children, style, angle = "diagonal", fromOpacity = 1, toOpacity = 1 }: {
  from: string; to: string; children?: ReactNode; style?: StyleProp<ViewStyle>; angle?: "diagonal" | "vertical" | "horizontal";
  fromOpacity?: number; toOpacity?: number;
}) {
  const id = useSvgId("g");
  const [x2, y2] = angle === "vertical" ? ["0", "1"] : angle === "horizontal" ? ["1", "0"] : ["1", "1"];
  return (
    <View style={[{ overflow: "hidden" }, style]}>
      <Svg style={StyleSheet.absoluteFill} width="100%" height="100%" preserveAspectRatio="none">
        <Defs>
          <LinearGradient id={id} x1="0" y1="0" x2={x2} y2={y2}>
            <Stop offset="0" stopColor={from} stopOpacity={fromOpacity} />
            <Stop offset="1" stopColor={to} stopOpacity={toOpacity} />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="100%" height="100%" fill={`url(#${id})`} />
      </Svg>
      {children}
    </View>
  );
}

/** A soft circle of coloured light, for decorating headers and empty space. Purely decorative. */
export function Glow({ color = colors.primary, size = 260, opacity = 0.35, style }: { color?: string; size?: number; opacity?: number; style?: StyleProp<ViewStyle> }) {
  const id = useSvgId("r");
  return (
    <View pointerEvents="none" accessible={false} style={[{ position: "absolute", width: size, height: size }, style]}>
      <Svg width={size} height={size}>
        <Defs>
          <RadialGradient id={id} cx="50%" cy="50%" r="50%">
            <Stop offset="0" stopColor={color} stopOpacity={opacity} />
            <Stop offset="1" stopColor={color} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Circle cx={size / 2} cy={size / 2} r={size / 2} fill={`url(#${id})`} />
      </Svg>
    </View>
  );
}

/** A rounded, tinted square holding an icon: gives each section its colour. */
export function IconBadge({ icon, color = colors.primary, size = 40 }: { icon: IconName; color?: string; size?: number }) {
  return (
    <View style={{ width: size, height: size, borderRadius: size * 0.32, backgroundColor: color + "22", borderWidth: 1, borderColor: color + "40", alignItems: "center", justifyContent: "center" }}>
      <Ionicons name={icon} size={size * 0.5} color={color} />
    </View>
  );
}

/** A heading for a group of cards, with an optional action on the right. */
export function SectionHeader({ title, icon, color = colors.muted, action }: {
  title: string; icon?: IconName; color?: string; action?: { title: string; onPress: () => void; icon?: IconName };
}) {
  return (
    <Row style={{ justifyContent: "space-between", marginTop: 6 }}>
      <Row style={{ gap: 6 }}>
        {icon ? <Ionicons name={icon} size={14} color={color} /> : null}
        <T variant="label" color={color === colors.muted ? undefined : color}>{title}</T>
      </Row>
      {action ? <Button title={action.title} icon={action.icon} variant="ghost" style={{ height: 30, paddingHorizontal: 6 }} onPress={action.onPress} /> : null}
    </Row>
  );
}

// ---------- Layout ----------

/** A scrolling page. Its sections fade in one after another the first time it opens. */
export function Screen({ children, refreshing, onRefresh, animate = true }: {
  children: ReactNode; refreshing?: boolean; onRefresh?: () => void; animate?: boolean;
}) {
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <Backdrop />
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ padding: space.lg, gap: space.md, paddingBottom: 48 }}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        refreshControl={onRefresh ? <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} tintColor={colors.muted} colors={[colors.primary]} progressBackgroundColor={colors.surface} /> : undefined}
      >
        {animate
          ? flatten(children).map(({ key, node }, i) => <FadeIn key={key} delay={Math.min(i, 8) * 45}>{node}</FadeIn>)
          : children}
      </ScrollView>
    </View>
  );
}

/**
 * The one card style used everywhere. `tint` makes a highlighted card: a soft wash of that one colour
 * over the card, with a matching border and glow (so colours inside a card never clash).
 */
export function Card({ children, style, onPress, accessibilityLabel, tint }: {
  children: ReactNode; style?: StyleProp<ViewStyle>; onPress?: () => void; accessibilityLabel?: string; tint?: string;
}) {
  const press = usePressScale(0.985);
  // Size and placement (flex, width, alignSelf) must apply to the outermost view, or side-by-side cards won't share a row.
  const flat = StyleSheet.flatten(style) ?? {};
  const outer: ViewStyle = { flex: flat.flex, width: flat.width, alignSelf: flat.alignSelf };
  const body = (
    <View style={[styles.card, tint ? { borderColor: tint + "45" } : null, style, onPress ? { flex: undefined, width: undefined, alignSelf: undefined } : null, onPress && flat.flex ? { flexGrow: 1 } : null]}>
      {tint ? <Gradient from={tint} to={tint} fromOpacity={0.09} toOpacity={0} style={StyleSheet.absoluteFill} /> : null}
      {tint ? <Glow color={tint} size={220} opacity={0.13} style={{ top: -110, right: -70 }} /> : null}
      {children}
      {onPress ? <PressGlow glow={press.glow} strength={0.06} /> : null}
    </View>
  );
  if (!onPress) return body;
  return (
    <Pressable onPress={() => { haptic.tap(); onPress(); }} onPressIn={press.onPressIn} onPressOut={press.onPressOut} accessibilityRole="button" accessibilityLabel={accessibilityLabel} style={outer}>
      <Animated.View style={{ flexGrow: 1, transform: [{ scale: press.scale }] }}>{body}</Animated.View>
    </Pressable>
  );
}

/** A settings-style row: icon, label, optional detail, chevron. Rows in one card get dividers between them. */
export function ListRow({ icon, label, detail, onPress, danger, first }: {
  icon: IconName; label: string; detail?: string; onPress: () => void; danger?: boolean; first?: boolean;
}) {
  const tint = danger ? colors.danger : colors.text;
  const press = usePressScale(0.98);
  return (
    <Pressable
      onPress={() => { haptic.tap(); onPress(); }}
      onPressIn={press.onPressIn}
      onPressOut={press.onPressOut}
      accessibilityRole="button" accessibilityLabel={detail ? `${label}. ${detail}` : label}
      style={{ borderTopWidth: first ? 0 : StyleSheet.hairlineWidth, borderTopColor: colors.border }}
    >
      <Animated.View style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 13, paddingHorizontal: 6, marginHorizontal: -6, borderRadius: 12, overflow: "hidden", transform: [{ scale: press.scale }] }}>
        <Ionicons name={icon} size={20} color={danger ? colors.danger : colors.muted} />
        <View style={{ flex: 1 }}>
          <T color={tint} style={{ fontWeight: "600" }}>{label}</T>
          {detail ? <T variant="small">{detail}</T> : null}
        </View>
        <Ionicons name="chevron-forward" size={16} color={colors.faint} />
        <PressGlow glow={press.glow} strength={0.07} radius={12} />
      </Animated.View>
    </Pressable>
  );
}

/** The standard top row of a card: coloured icon badge, title, optional subtitle, optional right-hand element. */
export function CardHeader({ icon, color = colors.primary, title, subtitle, right }: {
  icon: IconName; color?: string; title: string; subtitle?: string; right?: ReactNode;
}) {
  return (
    <Row style={{ gap: 12 }}>
      <IconBadge icon={icon} color={color} size={36} />
      <View style={{ flex: 1 }}>
        <T variant="h3" numberOfLines={1}>{title}</T>
        {subtitle ? <T variant="small" numberOfLines={1}>{subtitle}</T> : null}
      </View>
      {right}
    </Row>
  );
}

export function Row({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[{ flexDirection: "row", alignItems: "center", gap: space.sm }, style]}>{children}</View>;
}

// ---------- Text ----------

export function T({ children, style, variant = "body", color, numberOfLines, onPress, accessibilityLabel, selectable }: {
  children: ReactNode; style?: StyleProp<TextStyle>; variant?: "h1" | "h2" | "h3" | "body" | "small" | "label"; color?: string; numberOfLines?: number; onPress?: () => void;
  accessibilityLabel?: string;
  /** Lets the user long-press to copy the text. */
  selectable?: boolean;
}) {
  return (
    <Text
      numberOfLines={numberOfLines}
      selectable={selectable}
      onPress={onPress}
      accessibilityLabel={accessibilityLabel}
      accessibilityRole={variant === "h1" || variant === "h2" ? "header" : onPress ? "link" : undefined}
      style={[styles[variant], color ? { color } : null, style]}
    >
      {children}
    </Text>
  );
}

/** A number that counts up to its value (e.g. calories left), instead of jumping. */
export function CountUp({ value, style, variant = "h2", color, format = (n) => String(Math.round(n)) }: {
  value: number; style?: StyleProp<TextStyle>; variant?: "h1" | "h2" | "h3" | "body"; color?: string; format?: (n: number) => string;
}) {
  const reduced = useReducedMotion();
  const anim = useState(() => new Animated.Value(reduced ? value : 0))[0];
  const [shown, setShown] = useState(reduced ? value : 0);
  useEffect(() => {
    const id = anim.addListener(({ value: v }) => setShown(v));
    return () => anim.removeListener(id);
  }, [anim]);
  useEffect(() => {
    if (reduced) return anim.setValue(value);
    Animated.timing(anim, { toValue: value, duration: 700, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start();
  }, [anim, value, reduced]);
  return <T variant={variant} color={color} style={style}>{format(reduced ? value : shown)}</T>;
}

// ---------- Buttons ----------

export function Button({ title, onPress, variant = "primary", loading, disabled, style, icon, accessibilityHint }: {
  title: string; onPress: () => void; variant?: "primary" | "secondary" | "ghost" | "danger"; loading?: boolean; disabled?: boolean;
  style?: StyleProp<ViewStyle>; icon?: IconName; accessibilityHint?: string;
}) {
  const press = usePressScale();
  const flat = StyleSheet.flatten(style) ?? {};
  const outer: ViewStyle = { flex: flat.flex, width: flat.width, alignSelf: flat.alignSelf, marginTop: flat.marginTop };
  const off = disabled || loading;
  // A disabled main button turns plain grey rather than a faded gradient.
  const look = variant === "primary" && disabled ? "secondary" : variant;
  const bg = look === "primary" ? colors.primary : look === "secondary" ? colors.cardAlt : "transparent";
  const fg = disabled && variant === "primary" ? colors.faint : look === "primary" ? colors.onPrimary : look === "danger" ? colors.danger : look === "ghost" ? colors.accent : colors.text;
  return (
    <Pressable
      onPress={() => { haptic.tap(); onPress(); }}
      onPressIn={press.onPressIn}
      onPressOut={press.onPressOut}
      disabled={off}
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: !!off, busy: !!loading }}
      style={outer}
    >
      <Animated.View
        style={[
          styles.button, { backgroundColor: bg, opacity: disabled && variant !== "primary" ? 0.45 : 1, transform: [{ scale: press.scale }] },
          look === "primary" && styles.primaryShadow,
          look === "secondary" && { borderWidth: 1, borderColor: colors.border },
          variant === "danger" && { borderWidth: 1, borderColor: "rgba(248, 113, 113, 0.35)" },
          style,
          { flex: undefined, width: undefined, alignSelf: undefined, marginTop: undefined },
        ]}
      >
        {look === "primary" ? <Gradient from={gradients.primary[0]} to={gradients.primary[1]} angle="horizontal" style={[StyleSheet.absoluteFill, { borderRadius: 14 }]} /> : null}
        {/* Glass sheen across the top half of the main button. */}
        {look === "primary" ? <Gradient from="#FFFFFF" to="#FFFFFF" angle="vertical" fromOpacity={0.28} toOpacity={0} style={[StyleSheet.absoluteFill, { bottom: "50%", borderRadius: 14 }]} /> : null}
        {loading ? <ActivityIndicator color={fg} /> : (
          <Row style={{ gap: 8 }}>
            {icon ? <Ionicons name={icon} size={18} color={fg} /> : null}
            <Text style={{ color: fg, fontWeight: "700", fontSize: 16 }}>{title}</Text>
          </Row>
        )}
        <PressGlow glow={press.glow} strength={look === "primary" ? 0.22 : 0.1} radius={14} />
      </Animated.View>
    </Pressable>
  );
}

/** A round icon-only button. `label` is read out by screen readers, since there's no visible text. */
export function IconButton({ icon, label, onPress, color = colors.text, size = 24, filled, disabled, style }: {
  icon: IconName; label: string; onPress: () => void; color?: string; size?: number; filled?: boolean; disabled?: boolean; style?: StyleProp<ViewStyle>;
}) {
  const press = usePressScale(0.88);
  return (
    <Pressable
      onPress={() => { haptic.tap(); onPress(); }}
      onPressIn={press.onPressIn}
      onPressOut={press.onPressOut}
      disabled={disabled}
      hitSlop={10}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
    >
      <Animated.View
        style={[
          { width: size + 16, height: size + 16, borderRadius: (size + 16) / 2, alignItems: "center", justifyContent: "center", opacity: disabled ? 0.35 : 1 },
          filled && { backgroundColor: colors.primary },
          { transform: [{ scale: press.scale }] },
          style,
        ]}
      >
        <Ionicons name={icon} size={size} color={filled ? colors.onPrimary : color} />
        <PressGlow glow={press.glow} strength={0.14} radius={(size + 16) / 2} />
      </Animated.View>
    </Pressable>
  );
}

// ---------- Inputs ----------

/** Text field with an optional label. Password fields (secureTextEntry) get a show/hide eye button. */
export function Input(props: TextInputProps & { label?: string; hint?: string }) {
  const { label, hint, style, secureTextEntry, ...rest } = props;
  const [hidden, setHidden] = useState(true);
  const [focused, setFocused] = useState(false);
  // flex/width/minWidth size the whole field (label included), not just the text box.
  const flat = (StyleSheet.flatten(style) ?? {}) as TextStyle;
  const outer: ViewStyle = { gap: 6, flex: flat.flex, width: flat.width, minWidth: flat.minWidth };
  const boxStyle = { ...flat, flex: undefined, width: undefined, minWidth: undefined };
  return (
    <View style={outer}>
      {label ? <T variant="label" color={focused ? colors.primary : undefined}>{label}</T> : null}
      <View style={{ justifyContent: "center" }}>
        <TextInput
          placeholderTextColor={colors.faint}
          accessibilityLabel={label ?? rest.placeholder}
          {...rest}
          secureTextEntry={secureTextEntry && hidden}
          onFocus={(e) => { setFocused(true); rest.onFocus?.(e); }}
          onBlur={(e) => { setFocused(false); rest.onBlur?.(e); }}
          style={[styles.input, focused && styles.inputFocused, secureTextEntry && { paddingRight: 48 }, boxStyle]}
        />
        {secureTextEntry ? (
          <Pressable
            onPress={() => setHidden((h) => !h)}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={hidden ? "Show password" : "Hide password"}
            style={{ position: "absolute", right: 12, padding: 4 }}
          >
            <Ionicons name={hidden ? "eye-outline" : "eye-off-outline"} size={22} color={colors.muted} />
          </Pressable>
        ) : null}
      </View>
      {hint ? <T variant="small" color={colors.faint}>{hint}</T> : null}
    </View>
  );
}

/** Row of selectable chips. */
export function Chips<V extends string | number>({ options, value, onChange, wrap = true }: {
  options: { label: string; value: V }[]; value: V | null | undefined; onChange: (v: V) => void; wrap?: boolean;
}) {
  return (
    <View style={{ flexDirection: "row", flexWrap: wrap ? "wrap" : "nowrap", gap: 8 }} accessibilityRole="radiogroup">
      {options.map((o) => <Chip key={String(o.value)} label={o.label} on={o.value === value} onPress={() => { haptic.select(); onChange(o.value); }} />)}
    </View>
  );
}

function Chip({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  const press = usePressScale(0.94);
  return (
    <Pressable onPress={onPress} onPressIn={press.onPressIn} onPressOut={press.onPressOut} accessibilityRole="radio" accessibilityState={{ selected: on, checked: on }} accessibilityLabel={label}>
      <Animated.View style={[styles.chip, on && { backgroundColor: colors.primary, borderColor: colors.primary }, on && styles.selectedGlow, { transform: [{ scale: press.scale }] }]}>
        <Text style={{ color: on ? colors.onPrimary : colors.text, fontWeight: on ? "700" : "500" }}>{label}</Text>
      </Animated.View>
    </Pressable>
  );
}

/** 1-5 rating picker with end labels. */
export function Rating({ label, value, onChange, low, high }: { label: string; value?: number | null; onChange: (v: number) => void; low: string; high: string }) {
  return (
    <View style={{ gap: 6 }}>
      <T variant="label">{label}</T>
      <View style={{ flexDirection: "row", gap: 8 }} accessibilityRole="radiogroup">
        {[1, 2, 3, 4, 5].map((n) => {
          const on = value === n;
          return (
            <Tap key={n} onPress={() => { haptic.select(); onChange(n); }} style={{ flex: 1 }} scaleTo={0.9}
              accessibilityRole="radio" accessibilityState={{ selected: on, checked: on }} accessibilityLabel={`${label}: ${n}`}>
              <View style={[{ height: 42, borderRadius: 12, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: on ? colors.primary : colors.border, backgroundColor: on ? colors.primary : colors.cardAlt }, on && styles.selectedGlow]}>
                <Text style={{ color: on ? colors.onPrimary : colors.text, fontWeight: "700", fontSize: 16 }}>{n}</Text>
              </View>
            </Tap>
          );
        })}
      </View>
      <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
        <T variant="small">1 = {low}</T>
        <T variant="small">5 = {high}</T>
      </View>
    </View>
  );
}

/** A +/- control for a number, e.g. servings. */
export function Stepper({ value, onChange, step = 1, min = 0, max = 9999, format = (n) => String(n), label }: {
  value: number; onChange: (v: number) => void; step?: number; min?: number; max?: number; format?: (n: number) => string; label: string;
}) {
  const round = (n: number) => Math.round(n * 100) / 100;
  return (
    <Row style={{ justifyContent: "space-between" }} >
      <IconButton icon="remove" label={`Less ${label}`} disabled={value - step < min} onPress={() => onChange(round(Math.max(min, value - step)))} style={{ backgroundColor: colors.cardAlt }} />
      <T variant="h2" style={{ minWidth: 90, textAlign: "center" }}>{format(value)}</T>
      <IconButton icon="add" label={`More ${label}`} disabled={value + step > max} onPress={() => onChange(round(Math.min(max, value + step)))} style={{ backgroundColor: colors.cardAlt }} />
    </Row>
  );
}

// ---------- Feedback ----------

/** Shown while a screen loads: a pulsing outline of the page, and a hint if it takes a while. */
export function Loading({ error, onRetry }: { error?: string | null; onRetry?: () => void }) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (error) return;
    const t = setTimeout(() => setSlow(true), 6000);
    return () => clearTimeout(t);
  }, [error]);

  if (error) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg, alignItems: "center", justifyContent: "center", padding: 24 }}>
        <EmptyState
          icon="cloud-offline-outline"
          title="Couldn't load this"
          text={error}
          action={onRetry ? { title: "Try again", onPress: onRetry } : undefined}
        />
      </View>
    );
  }
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg, padding: space.lg, gap: space.md }} accessibilityLabel="Loading" accessibilityRole="progressbar">
      <Backdrop />
      <Skeleton height={120} />
      <Skeleton height={180} />
      <Skeleton height={90} />
      {slow ? <FadeIn><T variant="small" style={{ textAlign: "center" }}>Still loading… this can take up to a minute if LiftIQ was asleep.</T></FadeIn> : null}
    </View>
  );
}

/** A grey block that gently pulses, standing in for content that's loading. */
export function Skeleton({ height = 20, width = "100%", radius = 16 }: { height?: number; width?: ViewStyle["width"]; radius?: number }) {
  const reduced = useReducedMotion();
  const pulse = useState(() => new Animated.Value(0.5))[0];
  useEffect(() => {
    if (reduced) return;
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(pulse, { toValue: 1, duration: 700, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      Animated.timing(pulse, { toValue: 0.5, duration: 700, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [pulse, reduced]);
  return <Animated.View style={{ height, width, borderRadius: radius, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, opacity: pulse }} />;
}

/** Friendly placeholder for "nothing here yet", with an optional next step. */
export function EmptyState({ icon, title, text, action }: {
  icon: IconName; title: string; text?: string; action?: { title: string; onPress: () => void; icon?: IconName };
}) {
  return (
    <View style={{ alignItems: "center", gap: 8, paddingVertical: 12 }}>
      <View style={{ width: 56, height: 56, borderRadius: 28, backgroundColor: colors.primarySoft, alignItems: "center", justifyContent: "center" }}>
        <Ionicons name={icon} size={28} color={colors.primary} />
      </View>
      <T variant="h3" style={{ textAlign: "center" }}>{title}</T>
      {text ? <T variant="small" style={{ textAlign: "center" }}>{text}</T> : null}
      {action ? <Button title={action.title} icon={action.icon} variant="secondary" onPress={action.onPress} style={{ marginTop: 4, alignSelf: "stretch" }} /> : null}
    </View>
  );
}

/** A panel that slides up from the bottom, for quick edits without leaving the screen. */
export function Sheet({ visible, onClose, title, children }: { visible: boolean; onClose: () => void; title: string; children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const anim = useState(() => new Animated.Value(0))[0];
  const [mounted, setMounted] = useState(visible);
  if (visible && !mounted) setMounted(true); // opened: render it now, then animate in

  useEffect(() => {
    Animated.timing(anim, {
      toValue: visible ? 1 : 0, duration: reduced ? 0 : visible ? 280 : 200,
      easing: visible ? Easing.out(Easing.cubic) : Easing.in(Easing.quad), useNativeDriver: true,
    }).start(() => { if (!visible) setMounted(false); });
  }, [visible, anim, reduced]);

  if (!mounted) return null;
  return (
    <Modal transparent visible onRequestClose={onClose} statusBarTranslucent animationType="none">
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <Animated.View style={[StyleSheet.absoluteFill, { opacity: anim }]}>
          {/* Blurs the screen behind on iPhone; on Android it's a plain dim (real blur there needs a wrapper around every screen). */}
          <BlurView intensity={30} tint="dark" style={StyleSheet.absoluteFill} />
          <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.overlay }]} />
          <Pressable style={{ flex: 1 }} onPress={onClose} accessibilityLabel="Close" accessibilityRole="button" />
        </Animated.View>
        <View style={{ flex: 1 }} pointerEvents="box-none" />
        <Animated.View
          accessibilityViewIsModal
          style={{
            backgroundColor: colors.surface, borderTopLeftRadius: 28, borderTopRightRadius: 28, borderWidth: 1, borderColor: colors.surfaceBorder, borderTopColor: colors.highlight,
            padding: space.lg, paddingBottom: space.lg + insets.bottom, gap: space.md,
            transform: [{ translateY: anim.interpolate({ inputRange: [0, 1], outputRange: [400, 0] }) }],
          }}
        >
          <View style={{ alignSelf: "center", width: 40, height: 4, borderRadius: 2, backgroundColor: colors.border }} />
          <Row style={{ justifyContent: "space-between" }}>
            <T variant="h2" style={{ flex: 1 }}>{title}</T>
            <IconButton icon="close" label="Close" onPress={onClose} color={colors.muted} size={22} />
          </Row>
          {children}
        </Animated.View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

// ---------- Charts ----------

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

/** Circular progress ring that fills up when shown and when its value changes. */
export function Ring({ value, max, size = 120, stroke = 12, color = colors.primary, children, label }: {
  value: number; max: number; size?: number; stroke?: number; color?: string; children?: ReactNode; label?: string;
}) {
  const reduced = useReducedMotion();
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const pct = max > 0 ? Math.min(1, Math.max(0, value / max)) : 0;
  const anim = useState(() => new Animated.Value(reduced ? pct : 0))[0];
  useEffect(() => {
    if (reduced) return anim.setValue(pct);
    Animated.timing(anim, { toValue: pct, duration: 900, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start();
  }, [anim, pct, reduced]);
  return (
    <View style={{ width: size, height: size, alignItems: "center", justifyContent: "center" }} accessible={!!label} accessibilityLabel={label}>
      <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={colors.border} strokeWidth={stroke} fill="none" />
        <AnimatedCircle
          cx={size / 2} cy={size / 2} r={r} stroke={color} strokeWidth={stroke} fill="none"
          strokeDasharray={`${c} ${c}`}
          strokeDashoffset={anim.interpolate({ inputRange: [0, 1], outputRange: [c, 0] })}
          strokeLinecap="round"
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </Svg>
      {children}
    </View>
  );
}

/** Horizontal progress bar with label and value; the fill slides in. */
export function Bar({ label, value, max, unit = "", color = colors.primary, kind = "min" }: {
  label: string; value: number; max: number; unit?: string; color?: string; kind?: "min" | "max";
}) {
  const reduced = useReducedMotion();
  const pct = max > 0 ? Math.min(1, value / max) : 0;
  const over = kind === "max" && value > max;
  const barColor = over ? colors.danger : color;
  const fmt = (n: number) => (n >= 100 ? Math.round(n) : Math.round(n * 10) / 10);
  const anim = useState(() => new Animated.Value(reduced ? pct : 0))[0];
  useEffect(() => {
    if (reduced) return anim.setValue(pct);
    Animated.timing(anim, { toValue: pct, duration: 800, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start();
  }, [anim, pct, reduced]);
  return (
    <View style={{ gap: 4 }} accessible accessibilityLabel={`${label}: ${fmt(value)} of ${fmt(max)} ${unit}${kind === "max" ? " maximum" : ""}`}>
      <Row style={{ justifyContent: "space-between" }}>
        <T variant="small" color={colors.text}>{label}</T>
        <T variant="small" color={value > max * 1.05 ? (kind === "max" ? colors.danger : colors.warn) : undefined}>{fmt(value)} / {fmt(max)} {unit}{kind === "max" ? " max" : ""}</T>
      </Row>
      <View style={{ height: 8, backgroundColor: colors.border, borderRadius: 4, overflow: "hidden" }}>
        <Animated.View style={{ width: anim.interpolate({ inputRange: [0, 1], outputRange: ["0%", "100%"] }), height: "100%", backgroundColor: barColor, borderRadius: 4 }} />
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
    <FadeIn>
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
              <Path d={d} stroke={s.color} strokeWidth={s.strokeWidth ?? 2} fill="none" strokeLinejoin="round" strokeLinecap="round" />
              {s.dots ? s.values.map((v, i) => (v != null ? <Circle key={i} cx={x(i)} cy={y(v)} r={2.5} fill={s.color} /> : null)) : null}
            </G>
          );
        })}
        {labels ? [0, Math.floor((labels.length - 1) / 2), labels.length - 1].filter((v, i, a) => a.indexOf(v) === i && labels[v]).map((i) => (
          <SvgText key={i} x={x(i)} y={height - 4} fill={colors.faint} fontSize={10} textAnchor={i === 0 ? "start" : i === labels.length - 1 ? "end" : "middle"}>{labels[i]}</SvgText>
        )) : null}
      </Svg>
    </FadeIn>
  );
}

/** Simple vertical bar chart with an optional goal line; bars grow in when shown. */
export function BarChart({ values, labels, goal, height = 140, width = 320, color = colors.accent }: {
  values: number[]; labels: string[]; goal?: number; height?: number; width?: number; color?: string;
}) {
  const reduced = useReducedMotion();
  const grow = useState(() => new Animated.Value(reduced ? 1 : 0))[0];
  useEffect(() => {
    if (reduced) return grow.setValue(1);
    Animated.timing(grow, { toValue: 1, duration: 700, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [grow, reduced]);
  const max = Math.max(goal ?? 0, ...values, 1);
  const pad = { t: 8, b: 20 };
  const bw = width / Math.max(values.length, 1);
  const h = (v: number) => (v / max) * (height - pad.t - pad.b);
  const base = height - pad.b;
  return (
    <View style={{ width, height }}>
      {/* Bars grow upward from the baseline (scaled around their bottom edge). */}
      <Animated.View style={[StyleSheet.absoluteFill, { transform: [{ translateY: grow.interpolate({ inputRange: [0, 1], outputRange: [base - height / 2, 0] }) }, { scaleY: grow }] }]}>
        <Svg width={width} height={height}>
          {values.map((v, i) => (
            <Rect key={i} x={i * bw + bw * 0.2} y={base - h(v)} width={bw * 0.6} height={Math.max(1, h(v))} rx={4} fill={color} fillOpacity={!goal || v >= goal ? 1 : 0.45} />
          ))}
        </Svg>
      </Animated.View>
      <Svg width={width} height={height} style={StyleSheet.absoluteFill}>
        {goal ? <Line x1={0} x2={width} y1={base - h(goal)} y2={base - h(goal)} stroke={colors.muted} strokeDasharray="4 4" /> : null}
        {labels.map((l, i) => (
          <SvgText key={i} x={i * bw + bw / 2} y={height - 4} fill={colors.faint} fontSize={10} textAnchor="middle">{l}</SvgText>
        ))}
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.card, borderRadius: 22, padding: space.lg, gap: space.sm, borderWidth: 1, borderColor: colors.border, borderTopColor: colors.highlight, overflow: "hidden" },
  h1: { color: colors.text, fontSize: 28, fontWeight: "800", letterSpacing: -0.5 },
  h2: { color: colors.text, fontSize: 20, fontWeight: "700", letterSpacing: -0.2 },
  h3: { color: colors.text, fontSize: 16, fontWeight: "700" },
  body: { color: colors.text, fontSize: 15, lineHeight: 21 },
  small: { color: colors.muted, fontSize: 13, lineHeight: 18 },
  label: { color: colors.muted, fontSize: 12, fontWeight: "700", textTransform: "uppercase", letterSpacing: 0.6 },
  button: { height: 50, borderRadius: 14, alignItems: "center", justifyContent: "center", paddingHorizontal: 20 },
  primaryShadow: { shadowColor: colors.primary, shadowOpacity: 0.35, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 4 },
  input: { backgroundColor: colors.cardAlt, borderColor: colors.border, borderWidth: 1, borderRadius: 12, paddingHorizontal: 14, height: 50, color: colors.text, fontSize: 16 },
  inputFocused: { borderColor: colors.primary, backgroundColor: "rgba(74, 222, 128, 0.06)", shadowColor: colors.primary, shadowOpacity: 0.3, shadowRadius: 8, shadowOffset: { width: 0, height: 0 } },
  /** Selected chips and ratings glow softly in the primary colour. */
  selectedGlow: { shadowColor: colors.primary, shadowOpacity: 0.45, shadowRadius: 10, shadowOffset: { width: 0, height: 2 }, elevation: 3 },
  chip: { paddingHorizontal: 14, paddingVertical: 9, borderRadius: 20, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.cardAlt },
});
