import { CameraView, useCameraPermissions, type BarcodeScanningResult } from "expo-camera";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Animated, Easing, Linking, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Button, EmptyState, IconButton, Input, Row, Sheet, T } from "@/components/ui";
import { api, ApiError, type Food } from "@/lib/api";
import { haptic } from "@/lib/haptics";
import { useReducedMotion } from "@/lib/motion";
import { colors } from "@/lib/theme";

const FRAME_HEIGHT = 170;

/** Scan a packet's barcode (or type its number) and jump to adding that food. */
export default function Scan() {
  const { meal, date } = useLocalSearchParams<{ meal?: string; date?: string }>();
  const insets = useSafeAreaInsets();
  const [permission, requestPermission] = useCameraPermissions();
  const [status, setStatus] = useState<string | null>(null);
  const [looking, setLooking] = useState(false);
  const [torch, setTorch] = useState(false);
  const [typing, setTyping] = useState(false);
  const [typed, setTyped] = useState("");
  /** Blocks new scans while one is being looked up or the type-in sheet is open. */
  const busy = useRef(false);

  const query = `meal=${meal ?? "lunch"}&date=${date ?? ""}`;

  async function lookUp(code: string) {
    if (busy.current) return;
    busy.current = true;
    setLooking(true);
    setStatus(`Looking up ${code}…`);
    try {
      const { food } = await api<{ food: Food }>("GET", `/foods/barcode/${encodeURIComponent(code)}`);
      haptic.success();
      setTorch(false);
      router.replace(`/food/add?${query}&foodId=${food._id}`);
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) {
        // Not in any database yet: add it once from the label.
        haptic.tap();
        setTorch(false);
        router.replace(`/food/custom?${query}&barcode=${encodeURIComponent(code)}`);
        return;
      }
      haptic.error();
      setLooking(false);
      setStatus((e as Error).message);
      setTimeout(() => { busy.current = false; setStatus(null); }, 2500);
    }
  }

  function onScan({ data }: BarcodeScanningResult) {
    if (busy.current) return;
    haptic.tap(); // felt the moment the code is read
    void lookUp(data);
  }

  const digits = typed.replace(/\D/g, "");
  const typedValid = digits.length >= 8 && digits.length <= 14;

  function openTyping() {
    busy.current = true; // pause the camera while typing
    setTyping(true);
  }
  function closeTyping() {
    setTyping(false);
    busy.current = false;
  }
  function submitTyped() {
    if (!typedValid) return;
    setTyping(false);
    busy.current = false;
    void lookUp(digits);
  }

  const typeSheet = (
    <Sheet visible={typing} onClose={closeTyping} title="Type the barcode">
      <T variant="small">Enter the numbers printed under the barcode on the packet (usually 13 digits).</T>
      <Input
        label="Barcode number" value={typed} onChangeText={setTyped} keyboardType="number-pad" maxLength={18}
        placeholder="8901234567890" autoFocus onSubmitEditing={submitTyped}
        style={{ fontSize: 20, letterSpacing: 2, textAlign: "center" }}
        hint={digits.length > 0 && !typedValid ? "A barcode has 8 to 14 digits" : undefined}
      />
      <Button title="Look it up" icon="search" onPress={submitTyped} disabled={!typedValid} />
    </Sheet>
  );

  if (!permission) return <View style={styles.center}><ActivityIndicator color={colors.primary} /></View>;

  if (!permission.granted) {
    const blocked = !permission.canAskAgain;
    return (
      <View style={[styles.center, { padding: 24 }]}>
        <EmptyState
          icon="camera-outline"
          title="Camera access needed"
          text={blocked
            ? "Camera access is turned off for LiftIQ. Turn it on in your phone's settings to scan barcodes."
            : "LiftIQ uses the camera only to read barcodes on food packets."}
          action={blocked
            ? { title: "Open settings", icon: "settings-outline", onPress: () => void Linking.openSettings() }
            : { title: "Allow camera", icon: "camera", onPress: () => void requestPermission() }}
        />
        <Button title="Type the barcode instead" icon="keypad-outline" variant="ghost" onPress={openTyping} loading={looking} style={{ alignSelf: "stretch", marginTop: 8 }} />
        {status && !looking ? <T color={colors.danger} style={{ textAlign: "center" }}>{status}</T> : null}
        {typeSheet}
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: "black" }}>
      <CameraView
        style={StyleSheet.absoluteFill}
        facing="back"
        enableTorch={torch}
        barcodeScannerSettings={{ barcodeTypes: ["ean13", "ean8", "upc_a", "upc_e"] }}
        onBarcodeScanned={onScan}
      />

      <ScanFrame active={!looking} />

      <View style={[styles.topBar, { top: 12 }]}>
        <IconButton
          icon={torch ? "flashlight" : "flashlight-outline"}
          label={torch ? "Turn off flashlight" : "Turn on flashlight"}
          onPress={() => setTorch((t) => !t)}
          color={torch ? colors.onPrimary : colors.text}
          filled={torch}
          style={!torch ? { backgroundColor: "rgba(0,0,0,0.55)" } : undefined}
        />
      </View>

      <View style={[styles.footer, { bottom: 24 + insets.bottom }]} accessibilityLiveRegion="polite">
        <Row style={{ justifyContent: "center" }}>
          {looking ? <ActivityIndicator color={colors.primary} /> : null}
          <T style={{ textAlign: "center", flexShrink: 1 }}>{status ?? "Point the camera at the barcode on the packet"}</T>
        </Row>
        <Button title="Type the barcode instead" icon="keypad-outline" variant="secondary" onPress={openTyping} disabled={looking} style={{ height: 44 }} />
      </View>

      {typeSheet}
    </View>
  );
}

/** The aiming box: green corners and a scan line that sweeps up and down while scanning. */
function ScanFrame({ active }: { active: boolean }) {
  const reduced = useReducedMotion();
  const sweep = useState(() => new Animated.Value(0))[0];
  useEffect(() => {
    if (!active || reduced) return;
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(sweep, { toValue: 1, duration: 1400, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      Animated.timing(sweep, { toValue: 0, duration: 1400, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [active, reduced, sweep]);

  const corner = { position: "absolute" as const, width: 34, height: 34, borderColor: colors.primary };
  return (
    <View style={styles.frame} pointerEvents="none" accessible={false}>
      <View style={[corner, { top: 0, left: 0, borderTopWidth: 4, borderLeftWidth: 4, borderTopLeftRadius: 16 }]} />
      <View style={[corner, { top: 0, right: 0, borderTopWidth: 4, borderRightWidth: 4, borderTopRightRadius: 16 }]} />
      <View style={[corner, { bottom: 0, left: 0, borderBottomWidth: 4, borderLeftWidth: 4, borderBottomLeftRadius: 16 }]} />
      <View style={[corner, { bottom: 0, right: 0, borderBottomWidth: 4, borderRightWidth: 4, borderBottomRightRadius: 16 }]} />
      {active && !reduced ? (
        <Animated.View
          style={{
            position: "absolute", left: 14, right: 14, height: 2, borderRadius: 1, backgroundColor: colors.primary,
            shadowColor: colors.primary, shadowOpacity: 0.9, shadowRadius: 8, elevation: 4,
            transform: [{ translateY: sweep.interpolate({ inputRange: [0, 1], outputRange: [12, FRAME_HEIGHT - 14] }) }],
          }}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, backgroundColor: colors.bg, alignItems: "center", justifyContent: "center" },
  frame: { position: "absolute", top: "32%", left: "10%", right: "10%", height: FRAME_HEIGHT },
  topBar: { position: "absolute", right: 16 },
  footer: { position: "absolute", left: 20, right: 20, backgroundColor: "rgba(0,0,0,0.72)", padding: 14, borderRadius: 16, gap: 12 },
});
