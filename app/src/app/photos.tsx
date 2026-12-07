import Ionicons from "@expo/vector-icons/Ionicons";
import * as ImagePicker from "expo-image-picker";
import { useCallback, useEffect, useState } from "react";
import { Alert, Image, Modal, Pressable, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Button, Card, CardHeader, Chips, EmptyState, IconButton, Row, Screen, T } from "@/components/ui";
import { localDate, prettyDate } from "@/lib/date";
import { haptic } from "@/lib/haptics";
import { addPhoto, listPhotos, photosSupported, photoUri, removePhoto, type Pose, type ProgressPhoto } from "@/lib/photos";
import { colors, section } from "@/lib/theme";
import { useToast } from "@/lib/toast";

const POSES: { label: string; value: Pose }[] = [{ label: "Front", value: "front" }, { label: "Side", value: "side" }, { label: "Back", value: "back" }];

/** Progress photos, private to this phone. Pick two to compare side by side. */
export default function Photos() {
  const toast = useToast();
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [photos, setPhotos] = useState<ProgressPhoto[]>([]);
  const [pose, setPose] = useState<Pose>("front");
  const [busy, setBusy] = useState(false);
  const [comparing, setComparing] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const [viewing, setViewing] = useState<ProgressPhoto[] | null>(null);

  const refresh = useCallback(() => { void listPhotos().then(setPhotos); }, []);
  useEffect(() => { if (photosSupported) refresh(); }, [refresh]);

  if (!photosSupported) {
    return <Screen><Card><EmptyState icon="images-outline" title="Photos are kept on your phone" text="Open LiftIQ on your phone to take and compare progress photos." /></Card></Screen>;
  }

  async function take(source: "camera" | "library") {
    const perm = source === "camera" ? await ImagePicker.requestCameraPermissionsAsync() : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) return toast(source === "camera" ? "Allow camera access in Settings" : "Allow photo access in Settings", "error");
    const opts: ImagePicker.ImagePickerOptions = { mediaTypes: "images", quality: 0.7, allowsEditing: true, aspect: [3, 4] };
    const result = source === "camera" ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
    if (result.canceled || !result.assets[0]) return;
    setBusy(true);
    try {
      await addPhoto(result.assets[0].uri, localDate(), pose);
      toast("Photo saved to this phone");
      refresh();
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setBusy(false);
    }
  }

  function onTap(p: ProgressPhoto) {
    if (!comparing) return setViewing([p]);
    haptic.select();
    const next = picked.includes(p.id) ? picked.filter((x) => x !== p.id) : [...picked, p.id].slice(-2);
    setPicked(next);
    if (next.length === 2) {
      const pair = photos.filter((x) => next.includes(x.id)).sort((a, b) => (a.date < b.date ? -1 : 1));
      setViewing(pair);
      setComparing(false);
      setPicked([]);
    }
  }

  function remove(p: ProgressPhoto) {
    Alert.alert("Delete this photo?", "It's removed from this phone.", [
      { text: "Cancel", style: "cancel" },
      { text: "Delete", style: "destructive", onPress: async () => { await removePhoto(p); refresh(); } },
    ]);
  }

  const cell = (width - 32 - 16) / 3;
  const byDate = photos.reduce<Record<string, ProgressPhoto[]>>((acc, p) => { (acc[p.date] ??= []).push(p); return acc; }, {});

  return (
    <>
      <Screen>
        <Card>
          <CardHeader icon="camera" color={section.progress} title="Add a photo" subtitle="Same spot, same light, every 2–4 weeks" />
          <Chips options={POSES} value={pose} onChange={setPose} />
          <Row>
            <View style={{ flex: 1 }}><Button title="Take photo" icon="camera" onPress={() => void take("camera")} loading={busy} /></View>
            <View style={{ flex: 1 }}><Button title="Gallery" icon="images-outline" variant="secondary" onPress={() => void take("library")} disabled={busy} /></View>
          </Row>
          <Row style={{ gap: 6 }}>
            <Ionicons name="lock-closed" size={13} color={colors.faint} />
            <T variant="small" color={colors.faint}>Saved only on this phone. Never uploaded.</T>
          </Row>
        </Card>

        {photos.length >= 2 ? (
          <Button title={comparing ? `Pick ${2 - picked.length} more to compare` : "Compare two photos"} icon="git-compare-outline" variant={comparing ? "primary" : "secondary"}
            onPress={() => { setComparing((c) => !c); setPicked([]); }} />
        ) : null}

        {photos.length ? Object.entries(byDate).map(([date, list]) => (
          <View key={date} style={{ gap: 8 }}>
            <T variant="label">{prettyDate(date)}</T>
            <Row style={{ gap: 8, flexWrap: "wrap" }}>
              {list.map((p) => {
                const on = picked.includes(p.id);
                return (
                  <Pressable key={p.id} onPress={() => onTap(p)} onLongPress={() => remove(p)}
                    accessibilityRole="button" accessibilityLabel={`${p.pose} photo from ${prettyDate(p.date)}${comparing ? (on ? ", selected" : ", tap to select") : ""}`}>
                    <Image source={{ uri: photoUri(p) }} style={{ width: cell, height: cell * (4 / 3), borderRadius: 12, backgroundColor: colors.cardAlt, borderWidth: on ? 3 : 0, borderColor: colors.primary }} />
                    <T variant="small" style={{ textTransform: "capitalize", marginTop: 2 }}>{p.pose}</T>
                  </Pressable>
                );
              })}
            </Row>
          </View>
        )) : <Card><EmptyState icon="images-outline" title="No photos yet" text="The mirror changes slowly. Photos make progress you can't see day to day obvious." /></Card>}
        {photos.length ? <T variant="small" color={colors.faint}>Long-press a photo to delete it.</T> : null}
      </Screen>

      <Modal visible={!!viewing} transparent animationType="fade" onRequestClose={() => setViewing(null)} statusBarTranslucent>
        <View style={{ flex: 1, backgroundColor: "#000", paddingTop: insets.top + 8, paddingBottom: insets.bottom + 8 }}>
          <Row style={{ justifyContent: "space-between", paddingHorizontal: 12 }}>
            <T variant="h3">{viewing && viewing.length === 2 ? "Before and after" : viewing ? prettyDate(viewing[0].date) : ""}</T>
            <IconButton icon="close" label="Close" onPress={() => setViewing(null)} />
          </Row>
          <Row style={{ flex: 1, gap: 4, paddingHorizontal: 4 }}>
            {viewing?.map((p) => (
              <View key={p.id} style={{ flex: 1, gap: 6 }}>
                <Image source={{ uri: photoUri(p) }} style={{ flex: 1, borderRadius: 12 }} resizeMode="contain" accessibilityLabel={`${p.pose} photo from ${prettyDate(p.date)}`} />
                <T style={{ textAlign: "center" }}>{prettyDate(p.date)} · {p.pose}</T>
              </View>
            ))}
          </Row>
        </View>
      </Modal>
    </>
  );
}
