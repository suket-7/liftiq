import Ionicons from "@expo/vector-icons/Ionicons";
import { Redirect, Tabs } from "expo-router";
import type { ComponentProps } from "react";
import type { ColorValue } from "react-native";
import { useAuth } from "@/lib/auth";
import { colors } from "@/lib/theme";

type IconName = ComponentProps<typeof Ionicons>["name"];
const icon = (name: IconName) =>
  function TabIcon({ color, size }: { color: ColorValue; size: number }) {
    return <Ionicons name={name} color={typeof color === "string" ? color : colors.faint} size={size} />;
  };

export default function TabsLayout() {
  const { ready, user, startError } = useAuth();
  if (!ready && startError) return <Redirect href="/" />;
  if (ready && !user) return <Redirect href="/login" />;
  if (ready && user && !user.onboarded) return <Redirect href="/onboarding" />;

  return (
    <Tabs
      screenOptions={{
        headerStyle: { backgroundColor: colors.bg },
        headerTintColor: colors.text,
        headerShadowVisible: false,
        tabBarStyle: { backgroundColor: colors.card, borderTopColor: colors.border },
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.faint,
        sceneStyle: { backgroundColor: colors.bg },
      }}
    >
      <Tabs.Screen name="index" options={{ title: "Today", tabBarIcon: icon("today") }} />
      <Tabs.Screen name="train" options={{ title: "Train", tabBarIcon: icon("barbell") }} />
      <Tabs.Screen name="food" options={{ title: "Food", tabBarIcon: icon("restaurant") }} />
      <Tabs.Screen name="recovery" options={{ title: "Recovery", tabBarIcon: icon("battery-charging") }} />
      <Tabs.Screen name="progress" options={{ title: "Progress", tabBarIcon: icon("trending-up") }} />
    </Tabs>
  );
}
