import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Button, Input, Screen, T } from "@/components/ui";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { colors } from "@/lib/theme";

/** Forgot password: email a 6-digit code, then set a new password with it. */
export default function Forgot() {
  const { resetPassword } = useAuth();
  const params = useLocalSearchParams<{ email?: string }>();
  const [step, setStep] = useState<"email" | "code">("email");
  const [email, setEmail] = useState(params.email ?? "");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [devNotice, setDevNotice] = useState<string | null>(null);

  async function run(fn: () => Promise<void>) {
    setError(null);
    setBusy(true);
    try { await fn(); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }

  const sendCode = () => run(async () => {
    const r = await api<{ ok: boolean; devNotice?: string }>("POST", "/auth/forgot", { email: email.trim() });
    setDevNotice(r.devNotice ?? null);
    setStep("code");
  });

  const reset = () => run(async () => {
    await resetPassword(email.trim(), code.trim(), password);
    router.replace("/");
  });

  return (
    <Screen>
      {step === "email" ? (
        <>
          <T color={colors.muted}>Enter your account email. We&apos;ll send you a 6-digit code to reset your password.</T>
          <Input label="Email" value={email} onChangeText={setEmail} placeholder="you@example.com" autoCapitalize="none" keyboardType="email-address" autoComplete="email" />
          {error ? <T color={colors.danger}>{error}</T> : null}
          <Button title="Send code" onPress={sendCode} loading={busy} disabled={!email.includes("@")} />
        </>
      ) : (
        <>
          {devNotice ? (
            <T color={colors.warn}>{devNotice}</T>
          ) : (
            <T color={colors.muted}>{`If an account exists for ${email.trim()}, a code is on its way. Check your spam folder too. The code expires in 15 minutes.`}</T>
          )}
          <Input label="Code" value={code} onChangeText={setCode} placeholder="123456" keyboardType="number-pad" maxLength={6} autoComplete="one-time-code" />
          <Input label="New password" value={password} onChangeText={setPassword} placeholder="At least 8 characters" secureTextEntry autoComplete="new-password" />
          {error ? <T color={colors.danger}>{error}</T> : null}
          <Button title="Set new password" onPress={reset} loading={busy} disabled={code.length !== 6 || password.length < 8} />
          <Button title="Send a new code" variant="ghost" onPress={sendCode} disabled={busy} />
        </>
      )}
    </Screen>
  );
}
