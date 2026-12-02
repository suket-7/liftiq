import { router } from "expo-router";
import { useState } from "react";
import { Alert, KeyboardAvoidingView, Platform, View } from "react-native";
import { Button, Input, Screen, T } from "@/components/ui";
import { API_URL } from "@/lib/api";
import { useAuth, type NeedsVerification } from "@/lib/auth";
import { suggestEmail } from "@/lib/email";
import { openUrl, PRIVACY_URL, TERMS_URL } from "@/lib/legal";
import { colors } from "@/lib/theme";

export default function Login() {
  const { login, register, verifyEmail } = useAuth();
  const [mode, setMode] = useState<"login" | "register">("register");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [verify, setVerify] = useState<(NeedsVerification & { email: string }) | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /** Codes go to this address, so catch typos like gmai.com before the account is created. */
  function confirmEmail() {
    const better = mode === "register" ? suggestEmail(email.trim()) : null;
    if (!better) return void submit(email.trim());
    Alert.alert("Check your email", `You entered ${email.trim()}. Did you mean ${better}?`, [
      { text: "Keep as typed", style: "cancel", onPress: () => void submit(email.trim()) },
      { text: `Use ${better}`, onPress: () => { setEmail(better); void submit(better); } },
    ]);
  }

  async function submit(address: string) {
    setError(null);
    setBusy(true);
    try {
      const pending = mode === "register" ? await register(name.trim(), address, password) : await login(address, password);
      if (pending) {
        setMode("login"); // the account exists now
        setCode("");
        setVerify({ ...pending, email: address });
      } else router.replace("/");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function submitCode() {
    if (!verify) return;
    setError(null);
    setBusy(true);
    try {
      await verifyEmail(verify.email, password, code.trim());
      router.replace("/");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (verify) {
    return (
      <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.bg }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <Screen>
          <View style={{ marginTop: 80, marginBottom: 24, gap: 6 }}>
            <T variant="h1">Verify your email</T>
            {verify.sent && !verify.notice ? (
              <T color={colors.muted}>{`We sent a 6-digit code to ${verify.email}. Check your spam folder too. It expires in 15 minutes.`}</T>
            ) : (
              <T color={colors.muted}>{`Enter the 6-digit code for ${verify.email}.`}</T>
            )}
            {verify.notice ? <T color={colors.warn}>{verify.notice}</T> : null}
          </View>
          <Input label="Code" value={code} onChangeText={setCode} placeholder="123456" keyboardType="number-pad" maxLength={6} autoComplete="one-time-code" />
          {error ? <T color={colors.danger}>{error}</T> : null}
          <Button title="Verify and continue" onPress={submitCode} loading={busy} disabled={code.trim().length !== 6} />
          <Button title="Send a new code" variant="ghost" onPress={() => void submit(verify.email)} disabled={busy} />
          <Button title="Use a different email" variant="ghost" onPress={() => { setVerify(null); setCode(""); setError(null); }} disabled={busy} />
        </Screen>
      </KeyboardAvoidingView>
    );
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.bg }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <Screen>
        <View style={{ marginTop: 80, marginBottom: 24, gap: 6 }}>
          <T variant="h1">Lift<T variant="h1" color={colors.primary}>IQ</T></T>
          <T color={colors.muted}>Train, eat and recover with science. Built for Indian lifters.</T>
        </View>
        {mode === "register" ? <Input label="Name" value={name} onChangeText={setName} placeholder="Your name" autoCapitalize="words" /> : null}
        <Input label="Email" value={email} onChangeText={setEmail} placeholder="you@example.com" autoCapitalize="none" keyboardType="email-address" autoComplete="email" />
        <Input label="Password" value={password} onChangeText={setPassword} placeholder={mode === "register" ? "At least 8 characters" : "Password"} secureTextEntry />
        {error ? <T color={colors.danger}>{error}</T> : null}
        <Button title={mode === "register" ? "Create account" : "Log in"} onPress={confirmEmail} loading={busy} disabled={!email || !password || (mode === "register" && !name)} />
        {mode === "login" ? (
          <Button variant="ghost" title="Forgot password?" onPress={() => router.push(`/forgot?email=${encodeURIComponent(email.trim())}`)} />
        ) : null}
        <Button
          variant="ghost"
          title={mode === "register" ? "I already have an account" : "Create a new account"}
          onPress={() => { setMode(mode === "register" ? "login" : "register"); setError(null); }}
        />
        {mode === "register" && (PRIVACY_URL || TERMS_URL) ? (
          <T variant="small" style={{ textAlign: "center" }} color={colors.faint}>
            By creating an account you agree to the{" "}
            {TERMS_URL ? <T variant="small" color={colors.primary} onPress={() => openUrl(TERMS_URL)}>Terms</T> : null}
            {TERMS_URL && PRIVACY_URL ? " and " : null}
            {PRIVACY_URL ? <T variant="small" color={colors.primary} onPress={() => openUrl(PRIVACY_URL)}>Privacy Policy</T> : null}.
          </T>
        ) : null}
        {__DEV__ ? <T variant="small" style={{ textAlign: "center", marginTop: 24 }} color={colors.faint}>Server: {API_URL}</T> : null}
      </Screen>
    </KeyboardAvoidingView>
  );
}
