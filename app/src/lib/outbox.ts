import AsyncStorage from "@react-native-async-storage/async-storage";
import { useEffect, useState } from "react";
import { AppState } from "react-native";
import { api, ApiError, type Meal, type Nutrients } from "./api";
import { onOnlineChange } from "./network";

/**
 * Logging without internet. Changes that can't reach the server are kept on the phone (in order)
 * and sent when the connection is back. Food entries carry a clientId, so a retry is never logged twice;
 * daily totals (water, weight, steps, check-in, measurements) replace an earlier queued value for the same day.
 */

export interface FoodPreview { kind: "food"; date: string; meal: Meal; foodName: string; grams: number; servingLabel?: string; quantity?: number; nutrients: Nutrients }
export interface OutboxItem {
  id: string;
  method: "POST" | "PUT";
  path: string;
  body: unknown;
  /** Items with the same key replace each other (e.g. "water:2026-12-07"). */
  key?: string;
  createdAt: number;
  /** What to show on screen until it's sent. */
  preview?: FoodPreview;
}

const KEY = "liftiq_outbox";
let items: OutboxItem[] = [];
let loaded = false;
const listeners = new Set<(items: OutboxItem[]) => void>();
const emit = () => listeners.forEach((l) => l(items));

async function load() {
  if (loaded) return;
  loaded = true;
  try { items = JSON.parse((await AsyncStorage.getItem(KEY)) ?? "[]"); } catch { items = []; }
  emit();
}
const persist = () => AsyncStorage.setItem(KEY, JSON.stringify(items)).catch(() => {});

export const newClientId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

/**
 * Sends a change now, or keeps it for later if there's no connection.
 * Returns { queued: true } when it was saved for later; other errors are thrown as usual.
 */
export async function send<T = unknown>(item: Omit<OutboxItem, "id" | "createdAt">): Promise<{ queued: false; result: T } | { queued: true }> {
  await load();
  try {
    const result = await api<T>(item.method, item.path, item.body);
    void flush(); // the connection works: send anything still waiting
    return { queued: false, result };
  } catch (e) {
    if (!(e instanceof ApiError) || e.status !== 0) throw e;
    if (item.key) items = items.filter((x) => x.key !== item.key);
    items = [...items, { ...item, id: newClientId(), createdAt: Date.now() }];
    await persist();
    emit();
    return { queued: true };
  }
}

let flushing: Promise<void> | null = null;

/** Sends waiting changes in order. Stops at the first connection failure; drops ones the server rejects. */
export function flush(): Promise<void> {
  flushing ??= (async () => {
    await load();
    while (items.length) {
      const next = items[0];
      try {
        await api(next.method, next.path, next.body);
      } catch (e) {
        if (e instanceof ApiError && (e.status === 0 || e.status === 401 || e.status >= 500 || e.status === 429)) break;
        // Rejected for good (e.g. the food was deleted): don't block the rest.
        console.warn("[outbox] dropped", next.path, (e as Error).message);
      }
      items = items.filter((x) => x.id !== next.id);
      await persist();
      emit();
    }
  })().finally(() => { flushing = null; });
  return flushing;
}

/** Sends waiting changes when the app comes to the front, when the connection returns, and every 30 s. */
export function startOutbox() {
  void load().then(flush);
  const sub = AppState.addEventListener("change", (s) => { if (s === "active") void flush(); });
  const off = onOnlineChange((online) => { if (online) void flush(); });
  const timer = setInterval(() => { if (items.length) void flush(); }, 30_000);
  return () => { sub.remove(); off(); clearInterval(timer); };
}

/** Removes everything waiting (on log out, so one account's changes never go to another). */
export async function clearOutbox() {
  items = [];
  await AsyncStorage.removeItem(KEY).catch(() => {});
  emit();
}

export function useOutbox() {
  const [list, setList] = useState(items);
  useEffect(() => {
    listeners.add(setList);
    void load();
    return () => { listeners.delete(setList); };
  }, []);
  return list;
}
