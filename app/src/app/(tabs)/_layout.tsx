import Ionicons from "@expo/vector-icons/Ionicons";
import { Redirect, Tabs } from "expo-router";
import type { ComponentProps } from "react";
import { View } from "react-native";
import { Loading } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { colors, section } from "@/lib/theme";

type IconName = ComponentProps<typeof Ionicons>["name"];

/** Tab icon: outline when idle; filled, coloured and on a soft pill when selected. */
const icon = (name: string, tint: string) =>
  function TabIcon({ focused }: { focused: boolean }) {
    return (
      <View style={{ width: 40, height: 24, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: focused ? tint + "22" : "transparent" }}>
        <Ionicons name={(focused ? name : `${name}-outline`) as IconName} color={focused ? tint : colors.faint} size={18} />
      </View>
    );
  };

export default function TabsLayout() {
  const { ready, user, startError } = useAuth();
  if (!ready && startError) return <Redirect href="/" />;
  // Wait for the saved login before any tab loads data.
  if (!ready) return <Loading />;
  if (ready && !user) return <Redirect href="/login" />;
  if (ready && user && !user.onboarded) return <Redirect href="/onboarding" />;
  // First time in the app: show the tour once (it can be replayed from Progress).
  if (ready && user && user.tourSeen === false) return <Redirect href="/tour" />;

  return (
    <Tabs
      screenOptions={{
        headerStyle: { backgroundColor: colors.bg },
        headerTintColor: colors.text,
        headerTitleStyle: { fontWeight: "800", fontSize: 20 },
        headerShadowVisible: false,
        tabBarStyle: { backgroundColor: colors.card, borderTopColor: colors.border },
        tabBarLabelStyle: { fontSize: 11, fontWeight: "700" },
        tabBarInactiveTintColor: colors.faint,
        sceneStyle: { backgroundColor: colors.bg },
      }}
    >
      <Tabs.Screen name="index" options={{ title: "Today", headerShown: false, tabBarActiveTintColor: section.today, tabBarIcon: icon("today", section.today) }} />
      <Tabs.Screen name="train" options={{ title: "Train", tabBarActiveTintColor: section.train, tabBarIcon: icon("barbell", section.train) }} />
      <Tabs.Screen name="food" options={{ title: "Food", tabBarActiveTintColor: section.food, tabBarIcon: icon("restaurant", section.food) }} />
      <Tabs.Screen name="recovery" options={{ title: "Recovery", tabBarActiveTintColor: section.recovery, tabBarIcon: icon("battery-charging", section.recovery) }} />
      <Tabs.Screen name="progress" options={{ title: "Progress", tabBarActiveTintColor: section.progress, tabBarIcon: icon("trending-up", section.progress) }} />
    </Tabs>
  );
}
