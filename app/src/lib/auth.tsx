import { secureStorage } from "./secureStorage";
import { clearOutbox } from "./outbox";
import { clearApiCache } from "./useApi";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { api, ApiError, markAuthLoaded, setAuthToken, setUnauthorizedHandler, type User } from "./api";
import { clearDrafts } from "./workoutDraft";
import { photosSupported, removeAllPhotos } from "./photos";

const TOKEN_KEY = "liftiq_token";

/** The account's email must be confirmed with an emailed code before logging in. */
export interface NeedsVerification { needsVerification: true; sent: boolean; notice?: string }
type Session = { needsVerification?: undefined; token: string; user: User };

interface AuthState {
  ready: boolean;
  /** Set when a saved session couldn't be checked at launch (e.g. no internet). The session is kept. */
  startError: string | null;
  retryStart(): void;
  user: User | null;
  /** Resolves to null when logged in, or to the verification request. */
  login(email: string, password: string): Promise<NeedsVerification | null>;
  register(name: string, email: string, password: string): Promise<NeedsVerification | null>;
  verifyEmail(email: string, password: string, code: string): Promise<void>;
  logout(): Promise<void>;
  resetPassword(email: string, code: string, password: string): Promise<void>;
  deleteAccount(password: string): Promise<void>;
  /** Changes the password; other devices are logged out, this one stays logged in. */
  changePassword(current: string, next: string): Promise<void>;
  /** Ends the session on every device, including this one. */
  logoutEverywhere(): Promise<void>;
  setUser(u: User): void;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [startError, setStartError] = useState<string | null>(null);

  const logout = useCallback(async () => {
    setAuthToken(null);
    setUser(null);
    await secureStorage.remove(TOKEN_KEY);
    await Promise.all([clearOutbox(), clearApiCache()]);
  }, []);

  const [attempt, setAttempt] = useState(0); // bumped by retryStart
  useEffect(() => {
    setUnauthorizedHandler(() => void logout());
    (async () => {
      try {
        let token: string | null = null;
        try {
          token = await secureStorage.get(TOKEN_KEY);
        } finally {
          // Hand the login to the request code first, then let waiting requests go.
          if (token) setAuthToken(token);
          markAuthLoaded();
        }
        if (token) {
          const { user } = await api<{ user: User }>("GET", "/me");
          setUser(user);
        }
      } catch (e) {
        // A 401 means the session really ended (api() already logged out). Anything else: keep it and offer a retry.
        if (!(e instanceof ApiError && e.status === 401)) {
          setStartError((e as Error).message);
          return;
        }
      }
      setReady(true);
    })();
  }, [logout, attempt]);

  const retryStart = useCallback(() => {
    setStartError(null);
    setAttempt((n) => n + 1);
  }, []);

  const finish = async (token: string, u: User) => {
    await secureStorage.set(TOKEN_KEY, token);
    setAuthToken(token);
    setUser(u);
  };

  const value = useMemo<AuthState>(() => ({
    ready,
    startError,
    retryStart,
    user,
    setUser,
    logout,
    async login(email, password) {
      const r = await api<Session | NeedsVerification>("POST", "/auth/login", { email, password });
      if (r.needsVerification) return r;
      await finish(r.token, r.user);
      return null;
    },
    async register(name, email, password) {
      const r = await api<Session | NeedsVerification>("POST", "/auth/register", { name, email, password });
      if (r.needsVerification) return r;
      await finish(r.token, r.user);
      return null;
    },
    async verifyEmail(email, password, code) {
      const r = await api<Session>("POST", "/auth/verify", { email, password, code });
      await finish(r.token, r.user);
    },
    async resetPassword(email, code, password) {
      const r = await api<{ token: string; user: User }>("POST", "/auth/reset", { email, code, password });
      await finish(r.token, r.user);
    },
    async changePassword(current, next) {
      const r = await api<{ token: string; user: User }>("PUT", "/me/password", { current, next });
      await finish(r.token, r.user);
    },
    async logoutEverywhere() {
      await api("POST", "/me/logout-all");
      await logout();
    },
    async deleteAccount(password) {
      await api("DELETE", "/me", { password });
      await clearDrafts();
      if (photosSupported) await removeAllPhotos().catch(() => {});
      await logout();
    },
  }), [ready, startError, retryStart, user, logout]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
