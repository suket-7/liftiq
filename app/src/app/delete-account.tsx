import { router } from "expo-router";
import { useState } from "react";
import { Alert } from "react-native";
import { Button, Card, CardHeader, Input, Screen, T } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { colors } from "@/lib/theme";

/** Permanently deletes the account and all its data (required by the App Store and Play Store). */
export default function DeleteAccount() {
  const { user, deleteAccount } = useAuth();
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function doDelete() {
    setError(null);
    setBusy(true);
    try {
      await deleteAccount(password);
      router.replace("/login");
      Alert.alert("Account deleted", "Your account and all your data have been permanently deleted.");
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  function confirm() {
    Alert.alert("Delete your account?", "This can't be undone.", [
      { text: "Cancel", style: "cancel" },
      { text: "Delete forever", style: "destructive", onPress: () => void doDelete() },
    ]);
  }

  return (
    <Screen>
      <Card>
        <CardHeader icon="warning" color={colors.danger} title="This can't be undone" subtitle="Deleting permanently erases:" />
        <T>{`• Your account (${user?.email ?? ""})\n• Every workout, food log, weight, step and sleep entry\n• Workouts you saved and your favourite exercises\n• Your AI coach chat\n• Progress photos saved on this phone\n• Foods you added yourself`}</T>
        <T variant="small">Barcode products you added stay in the shared food database, with no link to you.</T>
      </Card>
      <Input label="Enter your password to confirm" value={password} onChangeText={setPassword} secureTextEntry autoComplete="current-password" />
      {error ? <T color={colors.danger}>{error}</T> : null}
      <Button title="Delete my account" variant="danger" onPress={confirm} loading={busy} disabled={!password} />
    </Screen>
  );
}
