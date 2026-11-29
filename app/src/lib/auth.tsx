import * as SecureStore from "expo-secure-store";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { api, setAuthToken, setUnauthorizedHandler, type User } from "./api";

const TOKEN_KEY = "liftiq_token";

interface AuthState {
  ready: boolean;
  user: User | null;
  login(email: string, password: string): Promise<void>;
  register(name: string, email: string, password: string): Promise<void>;
  logout(): Promise<void>;
  setUser(u: User): void;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);

  const logout = useCallback(async () => {
    setAuthToken(null);
    setUser(null);
    await SecureStore.deleteItemAsync(TOKEN_KEY);
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => void logout());
    (async () => {
      const token = await SecureStore.getItemAsync(TOKEN_KEY);
      if (token) {
        setAuthToken(token);
        try {
          const { user } = await api<{ user: User }>("GET", "/me");
          setUser(user);
        } catch {
          // Server unreachable or token expired: show the login screen.
          setAuthToken(null);
        }
      }
      setReady(true);
    })();
  }, [logout]);

  const finish = async (token: string, u: User) => {
    await SecureStore.setItemAsync(TOKEN_KEY, token);
    setAuthToken(token);
    setUser(u);
  };

  const value = useMemo<AuthState>(() => ({
    ready,
    user,
    setUser,
    logout,
    async login(email, password) {
      const r = await api<{ token: string; user: User }>("POST", "/auth/login", { email, password });
      await finish(r.token, r.user);
    },
    async register(name, email, password) {
      const r = await api<{ token: string; user: User }>("POST", "/auth/register", { name, email, password });
      await finish(r.token, r.user);
    },
  }), [ready, user, logout]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
