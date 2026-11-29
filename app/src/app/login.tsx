import { router } from "expo-router";
import { useState } from "react";
import { KeyboardAvoidingView, Platform, View } from "react-native";
import { Button, Input, Screen, T } from "@/components/ui";
import { API_URL } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { colors } from "@/lib/theme";

export default function Login() {
  const { login, register } = useAuth();
  const [mode, setMode] = useState<"login" | "register">("register");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    setError(null);
    setBusy(true);
    try {
      if (mode === "register") await register(name.trim(), email.trim(), password);
      else await login(email.trim(), password);
      router.replace("/");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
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
        <Button title={mode === "register" ? "Create account" : "Log in"} onPress={submit} loading={busy} disabled={!email || !password || (mode === "register" && !name)} />
        <Button
          variant="ghost"
          title={mode === "register" ? "I already have an account" : "Create a new account"}
          onPress={() => { setMode(mode === "register" ? "login" : "register"); setError(null); }}
        />
        <T variant="small" style={{ textAlign: "center", marginTop: 24 }} color={colors.faint}>Server: {API_URL}</T>
      </Screen>
    </KeyboardAvoidingView>
  );
}
