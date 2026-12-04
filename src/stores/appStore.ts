import { create } from "zustand";
import i18n, { type LanguageCode } from "@/lib/i18n";
import { loadPersistedSettings, savePersistedSettings } from "@/lib/settingsStorage";

export type ThemeMode = "dark" | "light" | "system";

export interface PersistedSettings {
  theme: ThemeMode;
  language: LanguageCode;
  reduceMotion: boolean;
  sidebarCollapsed: boolean;
  runAtStartup: boolean;
  autoCleanSchedule: boolean;
  notifications: boolean;
  quarantineFiles: boolean;
  backupRegistry: boolean;
  protectedPaths: string[];
  cookieWhitelist: string[];
}

export const DEFAULT_SETTINGS: PersistedSettings = {
  theme: "dark",
  language: "en",
  reduceMotion: false,
  sidebarCollapsed: false,
  runAtStartup: true,
  autoCleanSchedule: true,
  notifications: true,
  quarantineFiles: true,
  backupRegistry: true,
  protectedPaths: ["C:\\Windows\\System32", "C:\\Program Files", "D:\\Projects"],
  cookieWhitelist: [
    "github.com",
    "google.com",
    "claude.ai",
    "tokopedia.com",
    "youtube.com",
    "microsoft.com",
    "notion.so",
    "figma.com",
    "stackoverflow.com",
    "vercel.com",
    "cloudflare.com",
    "linear.app",
  ],
};

interface AppState extends PersistedSettings {
  hydrated: boolean;
  hydrateSettings: () => Promise<void>;
  setTheme: (theme: ThemeMode) => void;
  setLanguage: (language: LanguageCode) => void;
  setReduceMotion: (reduceMotion: boolean) => void;
  setSidebarCollapsed: (collapsed: boolean) => void;
  toggleSidebar: () => void;
  setRunAtStartup: (value: boolean) => void;
  setAutoCleanSchedule: (value: boolean) => void;
  setNotifications: (value: boolean) => void;
  setQuarantineFiles: (value: boolean) => void;
  setBackupRegistry: (value: boolean) => void;
  addProtectedPath: (path: string) => void;
  removeProtectedPath: (path: string) => void;
  addCookieWhitelist: (domain: string) => void;
  removeCookieWhitelist: (domain: string) => void;
  applyImportedSettings: (partial: Partial<PersistedSettings>) => void;
}

function extractPersisted(state: AppState): PersistedSettings {
  return {
    theme: state.theme,
    language: state.language,
    reduceMotion: state.reduceMotion,
    sidebarCollapsed: state.sidebarCollapsed,
    runAtStartup: state.runAtStartup,
    autoCleanSchedule: state.autoCleanSchedule,
    notifications: state.notifications,
    quarantineFiles: state.quarantineFiles,
    backupRegistry: state.backupRegistry,
    protectedPaths: state.protectedPaths,
    cookieWhitelist: state.cookieWhitelist,
  };
}

export const useAppStore = create<AppState>((set, get) => {
  const updateAndPersist = (partial: Partial<PersistedSettings>) => {
    set(partial);
    if (partial.language) {
      void i18n.changeLanguage(partial.language);
    }
    void savePersistedSettings(extractPersisted(get()));
  };

  return {
    ...DEFAULT_SETTINGS,
    hydrated: false,

    hydrateSettings: async () => {
      const saved = await loadPersistedSettings<PersistedSettings>();
      if (saved) {
        const merged: PersistedSettings = { ...DEFAULT_SETTINGS, ...saved };
        set({ ...merged, hydrated: true });
        await i18n.changeLanguage(merged.language);
      } else {
        set({ hydrated: true });
      }
    },

    setTheme: (theme) => updateAndPersist({ theme }),
    setLanguage: (language) => updateAndPersist({ language }),
    setReduceMotion: (reduceMotion) => updateAndPersist({ reduceMotion }),
    setSidebarCollapsed: (sidebarCollapsed) => updateAndPersist({ sidebarCollapsed }),
    toggleSidebar: () => updateAndPersist({ sidebarCollapsed: !get().sidebarCollapsed }),
    setRunAtStartup: (runAtStartup) => updateAndPersist({ runAtStartup }),
    setAutoCleanSchedule: (autoCleanSchedule) => updateAndPersist({ autoCleanSchedule }),
    setNotifications: (notifications) => updateAndPersist({ notifications }),
    setQuarantineFiles: (quarantineFiles) => updateAndPersist({ quarantineFiles }),
    setBackupRegistry: (backupRegistry) => updateAndPersist({ backupRegistry }),

    addProtectedPath: (path) => {
      const trimmed = path.trim();
      if (!trimmed) return;
      const current = get().protectedPaths;
      if (!current.includes(trimmed)) {
        updateAndPersist({ protectedPaths: [...current, trimmed] });
      }
    },
    removeProtectedPath: (path) => {
      updateAndPersist({
        protectedPaths: get().protectedPaths.filter((p) => p !== path),
      });
    },

    addCookieWhitelist: (domain) => {
      const normalized = domain.trim().toLowerCase();
      if (!normalized) return;
      const current = get().cookieWhitelist;
      if (!current.includes(normalized)) {
        updateAndPersist({ cookieWhitelist: [...current, normalized] });
      }
    },
    removeCookieWhitelist: (domain) => {
      updateAndPersist({
        cookieWhitelist: get().cookieWhitelist.filter((d) => d !== domain),
      });
    },
    applyImportedSettings: (partial) => {
      const merged: PersistedSettings = { ...DEFAULT_SETTINGS, ...partial };
      updateAndPersist(merged);
    },
  };
});
