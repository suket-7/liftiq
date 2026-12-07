import Ionicons from "@expo/vector-icons/Ionicons";
import { useEffect, useState } from "react";
import { Pressable } from "react-native";
import { Row, T } from "@/components/ui";
import { isOnline, onOnlineChange } from "@/lib/network";
import { flush, useOutbox } from "@/lib/outbox";
import { colors } from "@/lib/theme";

export function useOnline() {
  const [online, setOnlineState] = useState(isOnline());
  useEffect(() => onOnlineChange(setOnlineState), []);
  return online;
}

/** A thin notice when there's no connection, or when changes are still waiting to be sent. Tap to retry. */
export function SyncStatus({ stale }: { stale?: boolean }) {
  const online = useOnline();
  const pending = useOutbox().length;
  if (online && !stale && !pending) return null;
  const offline = !online || stale;
  const text = offline
    ? pending ? `Offline · ${pending} change${pending === 1 ? "" : "s"} saved on this phone` : "Offline · showing what was saved last time"
    : `Syncing ${pending} change${pending === 1 ? "" : "s"}…`;
  return (
    <Pressable onPress={() => void flush()} accessibilityRole="button" accessibilityLabel={`${text}. Tap to try sending now.`}>
      <Row style={{ gap: 8, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 12, backgroundColor: colors.warn + "1A", borderWidth: 1, borderColor: colors.warn + "40" }}>
        <Ionicons name={offline ? "cloud-offline-outline" : "cloud-upload-outline"} size={16} color={colors.warn} />
        <T variant="small" color={colors.warn} style={{ flex: 1 }}>{text}</T>
        <T variant="small" color={colors.warn} style={{ fontWeight: "700" }}>Retry</T>
      </Row>
    </Pressable>
  );
}
