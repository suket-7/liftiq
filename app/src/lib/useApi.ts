import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "./api";

/** GET a path; refetches whenever the screen comes into focus or `path` changes. */
export function useApi<T>(path: string | null) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  // Ignore responses for a path the screen has since moved away from.
  const latest = useRef(path);
  useEffect(() => { latest.current = path; }, [path]);

  const reload = useCallback(async () => {
    if (!path) return;
    setLoading(true);
    try {
      const d = await api<T>("GET", path);
      if (latest.current === path) { setData(d); setError(null); }
    } catch (e) {
      if (latest.current === path) setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [path]);

  useFocusEffect(useCallback(() => { void reload(); }, [reload]));

  return { data, error, loading, reload, setData };
}
