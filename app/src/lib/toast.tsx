import Ionicons from "@expo/vector-icons/Ionicons";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { AccessibilityInfo, Animated, Easing, Pressable, Text } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { haptic } from "./haptics";
import { useReducedMotion } from "./motion";
import { colors } from "./theme";

type Kind = "success" | "error" | "info";
interface Toast { id: number; message: string; kind: Kind }

/** Shows a short message at the top of the screen that disappears by itself. */
const ToastContext = createContext<(message: string, kind?: Kind) => void>(() => {});

export const useToast = () => useContext(ToastContext);

const ICON = { success: "checkmark-circle", error: "alert-circle", info: "information-circle" } as const;
const TINT = { success: colors.primary, error: colors.danger, info: colors.accent };

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<Toast | null>(null);
  const nextId = useRef(1);

  const show = useCallback((message: string, kind: Kind = "success") => {
    if (kind === "success") haptic.success();
    if (kind === "error") haptic.error();
    AccessibilityInfo.announceForAccessibility(message); // screen readers read it aloud
    setToast({ id: nextId.current++, message, kind });
  }, []);

  return (
    <ToastContext.Provider value={show}>
      {children}
      {toast ? <ToastView key={toast.id} toast={toast} onDone={() => setToast((t) => (t?.id === toast.id ? null : t))} /> : null}
    </ToastContext.Provider>
  );
}

function ToastView({ toast, onDone }: { toast: Toast; onDone: () => void }) {
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const anim = useState(() => new Animated.Value(0))[0];

  const hide = useCallback(() => {
    Animated.timing(anim, { toValue: 0, duration: reduced ? 0 : 180, easing: Easing.in(Easing.quad), useNativeDriver: true }).start(onDone);
  }, [anim, onDone, reduced]);

  useEffect(() => {
    Animated.spring(anim, { toValue: 1, useNativeDriver: true, damping: 16, stiffness: 180, mass: 0.8 }).start();
    const t = setTimeout(hide, toast.kind === "error" ? 3500 : 2200);
    return () => clearTimeout(t);
  }, [anim, hide, toast.kind]);

  return (
    <Animated.View
      pointerEvents="box-none"
      style={{
        position: "absolute", left: 16, right: 16, top: insets.top + 8, zIndex: 1000,
        opacity: anim,
        transform: [{ translateY: anim.interpolate({ inputRange: [0, 1], outputRange: [reduced ? 0 : -24, 0] }) }],
      }}
    >
      <Pressable
        onPress={hide}
        accessibilityRole="alert"
        style={{
          flexDirection: "row", alignItems: "center", gap: 10, padding: 14, borderRadius: 14,
          backgroundColor: colors.cardAlt, borderWidth: 1, borderColor: TINT[toast.kind],
          shadowColor: "#000", shadowOpacity: 0.35, shadowRadius: 12, shadowOffset: { width: 0, height: 6 }, elevation: 8,
        }}
      >
        <Ionicons name={ICON[toast.kind]} size={22} color={TINT[toast.kind]} />
        <Text style={{ color: colors.text, fontSize: 15, fontWeight: "600", flex: 1 }}>{toast.message}</Text>
      </Pressable>
    </Animated.View>
  );
}
