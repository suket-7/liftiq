import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

/**
 * Where the login token is kept: the phone's encrypted keychain/keystore on iOS and Android.
 * expo-secure-store has no web version, so in a browser it falls back to localStorage.
 */
const web = Platform.OS === "web";

export const secureStorage = {
  get: (key: string): Promise<string | null> =>
    web ? Promise.resolve(globalThis.localStorage?.getItem(key) ?? null) : SecureStore.getItemAsync(key),
  set: (key: string, value: string): Promise<void> =>
    web ? Promise.resolve(globalThis.localStorage?.setItem(key, value)) : SecureStore.setItemAsync(key, value),
  remove: (key: string): Promise<void> =>
    web ? Promise.resolve(globalThis.localStorage?.removeItem(key)) : SecureStore.deleteItemAsync(key),
};
