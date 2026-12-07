import AsyncStorage from "@react-native-async-storage/async-storage";
import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, ApiError } from "./api";

const CACHE = "liftiq_cache:";

/** Forgets every saved screen (on log out, so another account never sees it). */
export async function clearApiCache() {
  const keys = (await AsyncStorage.getAllKeys()).filter((k) => k.startsWith(CACHE));
  await AsyncStorage.multiRemove(keys).catch(() => {});
}

/**
 * GET a path; refetches whenever the screen comes into focus or `path` changes.
 * The last good response is kept on the phone, so without internet the screen still shows it
 * (`stale` is then true).
 */
export function useApi<T>(path: string | null) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [stale, setStale] = useState(false);
  // Ignore responses for a path the screen has since moved away from.
  const latest = useRef(path);
  useEffect(() => { latest.current = path; }, [path]);

  const reload = useCallback(async () => {
    if (!path) return;
    setLoading(true);
    try {
      const d = await api<T>("GET", path);
      if (latest.current === path) { setData(d); setError(null); setStale(false); }
      void AsyncStorage.setItem(CACHE + path, JSON.stringify(d)).catch(() => {});
    } catch (e) {
      if (latest.current !== path) return;
      // Offline: fall back to what we showed last time.
      const cached = e instanceof ApiError && e.status === 0 ? await AsyncStorage.getItem(CACHE + path).catch(() => null) : null;
      if (cached) { setData(JSON.parse(cached) as T); setStale(true); setError(null); }
      else setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [path]);

  useFocusEffect(useCallback(() => { void reload(); }, [reload]));

  return { data, error, loading, reload, setData, stale };
}
