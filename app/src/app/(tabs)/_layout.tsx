import Ionicons from "@expo/vector-icons/Ionicons";
import { Redirect, Tabs } from "expo-router";
import { useEffect, useState, type ComponentProps } from "react";
import { Animated } from "react-native";
import { Loading } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { haptic } from "@/lib/haptics";
import { useReducedMotion } from "@/lib/motion";
import { colors, section } from "@/lib/theme";

type IconName = ComponentProps<typeof Ionicons>["name"];

/** Tab icon: outline when idle; filled, coloured and on a soft glowing pill when selected, with a small bounce. */
const icon = (name: string, tint: string) =>
  function TabIcon({ focused }: { focused: boolean }) {
    const reduced = useReducedMotion();
    const scale = useState(() => new Animated.Value(1))[0];
    useEffect(() => {
      if (!focused || reduced) return;
      scale.setValue(0.8);
      Animated.spring(scale, { toValue: 1, useNativeDriver: true, speed: 14, bounciness: 14 }).start();
    }, [focused, reduced, scale]);
    return (
      <Animated.View style={{
        width: 44, height: 26, borderRadius: 13, alignItems: "center", justifyContent: "center", transform: [{ scale }],
        backgroundColor: focused ? tint + "24" : "transparent", borderWidth: 1, borderColor: focused ? tint + "40" : "transparent",
      }}>
        <Ionicons name={(focused ? name : `${name}-outline`) as IconName} color={focused ? tint : colors.faint} size={18} />
      </Animated.View>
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
      screenListeners={{ tabPress: () => haptic.select() }}
      screenOptions={{
        headerStyle: { backgroundColor: colors.bg },
        headerTintColor: colors.text,
        headerTitleStyle: { fontWeight: "800", fontSize: 20 },
        headerShadowVisible: false,
        tabBarStyle: { backgroundColor: colors.surface, borderTopColor: colors.highlight, borderTopWidth: 1 },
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
