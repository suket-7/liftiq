import { View } from "react-native";
import { ExerciseList } from "@/components/ExercisePicker";
import { T } from "@/components/ui";
import { colors } from "@/lib/theme";

/** Browse every exercise: how to do it, what it works, and star the ones you like. */
export default function ExerciseLibrary() {
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg, paddingHorizontal: 16, paddingTop: 8 }}>
      <ExerciseList header={<T variant="small">Tap an exercise to see how it&apos;s done and which muscles it works. Star your favourites to find them fast when building workouts.</T>} />
    </View>
  );
}
