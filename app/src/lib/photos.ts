import AsyncStorage from "@react-native-async-storage/async-storage";
import { Directory, File, Paths } from "expo-file-system";
import { Platform } from "react-native";

/**
 * Progress photos, kept only on this phone (in the app's private folder). They are never uploaded,
 * and they're removed if the app is uninstalled.
 */

export type Pose = "front" | "side" | "back";
export interface ProgressPhoto { id: string; date: string; pose: Pose; file: string }

const KEY = "liftiq_progress_photos";
export const photosSupported = Platform.OS !== "web";

function folder() {
  const dir = new Directory(Paths.document, "progress-photos");
  if (!dir.exists) dir.create();
  return dir;
}

/** Where a saved photo is on the phone. */
export const photoUri = (p: ProgressPhoto) => new File(folder(), p.file).uri;

export async function listPhotos(): Promise<ProgressPhoto[]> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    const list: ProgressPhoto[] = raw ? JSON.parse(raw) : [];
    return list.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.id.localeCompare(a.id)));
  } catch {
    return [];
  }
}

/** Copies a picked or taken photo into the app's private folder and records it. */
export async function addPhoto(sourceUri: string, date: string, pose: Pose): Promise<ProgressPhoto> {
  const id = `${Date.now()}`;
  const name = `${date}-${pose}-${id}.jpg`;
  new File(sourceUri).copySync(new File(folder(), name));
  const photo: ProgressPhoto = { id, date, pose, file: name };
  const list = await listPhotos();
  await AsyncStorage.setItem(KEY, JSON.stringify([photo, ...list]));
  return photo;
}

export async function removePhoto(p: ProgressPhoto) {
  try {
    const f = new File(folder(), p.file);
    if (f.exists) f.delete();
  } catch {
    // Already gone: just drop it from the list.
  }
  const list = await listPhotos();
  await AsyncStorage.setItem(KEY, JSON.stringify(list.filter((x) => x.id !== p.id)));
}

/** Deletes every progress photo (used when the account is deleted). */
export async function removeAllPhotos() {
  for (const p of await listPhotos()) await removePhoto(p);
  await AsyncStorage.removeItem(KEY);
}
