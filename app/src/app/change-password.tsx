import { router } from "expo-router";
import { useState } from "react";
import { Button, Card, Input, Screen, T } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { colors } from "@/lib/theme";
import { useToast } from "@/lib/toast";

/** Change the password while logged in. Other devices are logged out. */
export default function ChangePassword() {
  const { changePassword } = useAuth();
  const toast = useToast();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const mismatch = confirm.length > 0 && confirm !== next;
  const tooShort = next.length > 0 && next.length < 8;

  async function save() {
    setError(null);
    setBusy(true);
    try {
      await changePassword(current, next);
      toast("Password changed");
      router.back();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <Card>
        <Input label="Current password" value={current} onChangeText={setCurrent} secureTextEntry autoComplete="current-password" />
        <Input label="New password" value={next} onChangeText={setNext} secureTextEntry autoComplete="new-password"
          hint={tooShort ? "Use at least 8 characters" : "At least 8 characters"} />
        <Input label="Confirm new password" value={confirm} onChangeText={setConfirm} secureTextEntry autoComplete="new-password"
          hint={mismatch ? "The passwords don't match" : undefined} />
      </Card>
      <T variant="small">You&apos;ll stay logged in on this phone. Any other phone using your account will be logged out.</T>
      {error ? <T color={colors.danger}>{error}</T> : null}
      <Button title="Change password" icon="lock-closed" onPress={save} loading={busy} disabled={!current || next.length < 8 || next !== confirm} />
    </Screen>
  );
}
