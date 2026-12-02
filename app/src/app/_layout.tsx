import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { AuthProvider } from "@/lib/auth";
import { colors } from "@/lib/theme";

export default function RootLayout() {
  return (
    <AuthProvider>
      <StatusBar style="light" />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: colors.bg },
          headerTintColor: colors.text,
          headerShadowVisible: false,
          contentStyle: { backgroundColor: colors.bg },
        }}
      >
        <Stack.Screen name="index" options={{ headerShown: false }} />
        <Stack.Screen name="login" options={{ headerShown: false }} />
        <Stack.Screen name="onboarding" options={{ title: "Set up your plan", headerBackVisible: false }} />
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="workout/[id]" options={{ title: "Workout", headerBackTitle: "Back" }} />
        <Stack.Screen name="food/add" options={{ title: "Add food", presentation: "modal" }} />
        <Stack.Screen name="food/scan" options={{ title: "Scan barcode", presentation: "modal" }} />
        <Stack.Screen name="food/photo" options={{ title: "Log from photo", presentation: "modal" }} />
        <Stack.Screen name="food/custom" options={{ title: "Add from label", presentation: "modal" }} />
        <Stack.Screen name="checkin" options={{ title: "Morning check-in", presentation: "modal" }} />
        <Stack.Screen name="coach" options={{ title: "AI Coach" }} />
        <Stack.Screen name="forgot" options={{ title: "Reset password" }} />
        <Stack.Screen name="delete-account" options={{ title: "Delete account" }} />
      </Stack>
    </AuthProvider>
  );
}
