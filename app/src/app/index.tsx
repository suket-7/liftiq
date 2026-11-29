import { Redirect } from "expo-router";
import { Loading } from "@/components/ui";
import { useAuth } from "@/lib/auth";

/** Entry point: send the user to login, onboarding, or the app. */
export default function Index() {
  const { ready, user } = useAuth();
  if (!ready) return <Loading />;
  if (!user) return <Redirect href="/login" />;
  if (!user.onboarded) return <Redirect href="/onboarding" />;
  return <Redirect href="/(tabs)" />;
}
