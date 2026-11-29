import { CameraView, useCameraPermissions, type BarcodeScanningResult } from "expo-camera";
import { router, useLocalSearchParams } from "expo-router";
import { useRef, useState } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import { Button, T } from "@/components/ui";
import { api, ApiError, type Food } from "@/lib/api";
import { colors } from "@/lib/theme";

export default function Scan() {
  const { meal, date } = useLocalSearchParams<{ meal?: string; date?: string }>();
  const [permission, requestPermission] = useCameraPermissions();
  const [status, setStatus] = useState<string | null>(null);
  const busy = useRef(false);

  const query = `meal=${meal ?? "lunch"}&date=${date ?? ""}`;

  async function onScan({ data }: BarcodeScanningResult) {
    if (busy.current) return;
    busy.current = true;
    setStatus(`Looking up ${data}...`);
    try {
      const { food } = await api<{ food: Food }>("GET", `/foods/barcode/${encodeURIComponent(data)}`);
      router.replace(`/food/add?${query}&foodId=${food._id}`);
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) {
        router.replace(`/food/custom?${query}&barcode=${encodeURIComponent(data)}`);
      } else {
        setStatus((e as Error).message);
        setTimeout(() => { busy.current = false; setStatus(null); }, 2500);
      }
    }
  }

  if (!permission) return <View style={styles.center}><ActivityIndicator color={colors.primary} /></View>;
  if (!permission.granted) {
    return (
      <View style={[styles.center, { gap: 16, padding: 24 }]}>
        <T style={{ textAlign: "center" }}>LiftIQ needs camera access to scan barcodes on food packets.</T>
        <Button title="Allow camera" onPress={requestPermission} />
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: "black" }}>
      <CameraView
        style={StyleSheet.absoluteFill}
        facing="back"
        barcodeScannerSettings={{ barcodeTypes: ["ean13", "ean8", "upc_a", "upc_e"] }}
        onBarcodeScanned={onScan}
      />
      <View style={styles.frame} pointerEvents="none" />
      <View style={styles.footer}>
        <T style={{ textAlign: "center" }}>{status ?? "Point the camera at the barcode on the packet"}</T>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, backgroundColor: colors.bg, alignItems: "center", justifyContent: "center" },
  frame: { position: "absolute", top: "35%", left: "10%", right: "10%", height: 160, borderWidth: 3, borderColor: colors.primary, borderRadius: 16 },
  footer: { position: "absolute", bottom: 60, left: 20, right: 20, backgroundColor: "rgba(0,0,0,0.7)", padding: 16, borderRadius: 12 },
});
