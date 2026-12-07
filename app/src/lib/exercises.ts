import { useCallback, useEffect, useState } from "react";
import { api, type Exercise, type User } from "./api";
import { useAuth } from "./auth";
import { haptic } from "./haptics";

/** The exercise list rarely changes, so it's fetched once and shared by every screen. */
let cache: Exercise[] | null = null;
let pending: Promise<Exercise[]> | null = null;

function load(): Promise<Exercise[]> {
  if (cache) return Promise.resolve(cache);
  pending ??= api<{ exercises: Exercise[] }>("GET", "/exercises")
    .then((r) => (cache = r.exercises))
    .finally(() => { pending = null; });
  return pending;
}

export function useExercises() {
  const [list, setList] = useState<Exercise[] | null>(cache);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (cache) return;
    load().then(setList).catch((e: Error) => setError(e.message));
  }, []);
  const byId = useCallback((id: string) => list?.find((e) => e.id === id), [list]);
  return { exercises: list, error, byId };
}

export const MUSCLE_LABEL: Record<string, string> = {
  chest: "Chest", back: "Back", shoulders: "Shoulders", biceps: "Biceps", triceps: "Triceps",
  quads: "Quads", hamstrings: "Hamstrings", glutes: "Glutes", calves: "Calves", abs: "Abs",
};
export const EQUIPMENT_LABEL: Record<string, string> = {
  barbell: "Barbell", dumbbell: "Dumbbells", machine: "Machine", cable: "Cable", bodyweight: "Bodyweight",
};

/** "Chest · also triceps, shoulders" */
export function targetsText(e: Pick<Exercise, "primary" | "secondary">) {
  const main = e.primary.map((m) => MUSCLE_LABEL[m] ?? m).join(", ");
  const also = e.secondary.map((m) => (MUSCLE_LABEL[m] ?? m).toLowerCase()).join(", ");
  return also ? `${main} · also ${also}` : main;
}

/** Starred exercises, kept on the account so they follow the user to a new phone. */
export function useFavorites() {
  const { user, setUser } = useAuth();
  const favorites = user?.favoriteExercises ?? [];
  const isFavorite = (id: string) => favorites.includes(id);
  async function toggle(id: string) {
    if (!user) return;
    const favorite = !favorites.includes(id);
    haptic.select();
    // Show the change straight away; undo it if the server says no.
    setUser({ ...user, favoriteExercises: favorite ? [...favorites, id] : favorites.filter((f) => f !== id) });
    try {
      const r = await api<{ favoriteExercises: string[] }>("PUT", "/me/favorites", { exerciseId: id, favorite });
      setUser({ ...user, favoriteExercises: r.favoriteExercises } as User);
    } catch {
      setUser(user);
    }
  }
  return { favorites, isFavorite, toggle };
}
