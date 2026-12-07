/**
 * Whether the server is reachable, as learned from real requests: a request that couldn't connect
 * means offline, any reply means online. Screens subscribe to show an "offline" notice.
 */
let online = true;
const listeners = new Set<(online: boolean) => void>();

export const isOnline = () => online;

export function setOnline(value: boolean) {
  if (value === online) return;
  online = value;
  listeners.forEach((l) => l(value));
}

export function onOnlineChange(fn: (online: boolean) => void) {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}
