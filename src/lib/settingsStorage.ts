import { LazyStore } from "@tauri-apps/plugin-store";

const SETTINGS_STORE_FILE = "settings.json";
const SETTINGS_KEY = "app_settings";
const WEB_STORAGE_KEY = "cleanerpeak.settings.v1";

let tauriStore: LazyStore | null = null;

function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

function getTauriStore(): LazyStore {
  if (!tauriStore) {
    tauriStore = new LazyStore(SETTINGS_STORE_FILE);
  }
  return tauriStore;
}

export async function loadPersistedSettings<T>(): Promise<Partial<T> | null> {
  try {
    if (isTauriRuntime()) {
      const store = getTauriStore();
      const saved = await store.get<Partial<T>>(SETTINGS_KEY);
      return saved ?? null;
    }
    const raw = window.localStorage.getItem(WEB_STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as Partial<T>;
  } catch {
    return null;
  }
}

export async function savePersistedSettings<T>(data: T): Promise<void> {
  try {
    if (isTauriRuntime()) {
      const store = getTauriStore();
      await store.set(SETTINGS_KEY, data);
      await store.save();
      return;
    }
    window.localStorage.setItem(WEB_STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Ignore persistence write failures in restricted environments
  }
}
