import { Suspense, lazy, useEffect, useMemo, useState } from "react";
import { QueryClientProvider } from "@tanstack/react-query";
import { listen } from "@tauri-apps/api/event";
import {
  Activity,
  Copy,
  FolderKanban,
  Languages,
  Monitor,
  Package,
  Palette,
  PieChart,
  Settings,
  Shield,
  Sparkles,
  SunMoon,
  Trash2,
  Zap,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { HashRouter, Route, Routes, useLocation, useNavigate } from "react-router";
import {
  Box,
  CommandPalette,
  ErrorBoundary,
  PageTransition,
  Sidebar,
  Skeleton,
  ThemeProvider,
  TitleBar,
  toast,
  type CommandItemEntry,
  type SidebarNavItem,
} from "@/components/ui";
import { HealthCheckPage } from "@/features/health/HealthCheckPage";

const DiskAnalyzerPage = lazy(() =>
  import("@/features/disk/DiskAnalyzerPage").then((m) => ({ default: m.DiskAnalyzerPage })),
);
const FolderSizePage = lazy(() =>
  import("@/features/foldersize/FolderSizePage").then((m) => ({ default: m.FolderSizePage })),
);
const DuplicatesPage = lazy(() =>
  import("@/features/duplicates/DuplicatesPage").then((m) => ({ default: m.DuplicatesPage })),
);
const JunkCleanerPage = lazy(() =>
  import("@/features/junk/JunkCleanerPage").then((m) => ({ default: m.JunkCleanerPage })),
);
const MiniWidgetPage = lazy(() =>
  import("@/features/widget/MiniWidgetPage").then((m) => ({ default: m.MiniWidgetPage })),
);
const MonitorPage = lazy(() =>
  import("@/features/monitor/MonitorPage").then((m) => ({ default: m.MonitorPage })),
);
const PrivacyPage = lazy(() =>
  import("@/features/privacy/PrivacyPage").then((m) => ({ default: m.PrivacyPage })),
);
const ProcessesPage = lazy(() =>
  import("@/features/processes/ProcessesPage").then((m) => ({ default: m.ProcessesPage })),
);
const RegistryPage = lazy(() =>
  import("@/features/registry/RegistryPage").then((m) => ({ default: m.RegistryPage })),
);
const SettingsPage = lazy(() =>
  import("@/features/settings/SettingsPage").then((m) => ({ default: m.SettingsPage })),
);
const ShowcasePage = lazy(() =>
  import("@/features/showcase/ShowcasePage").then((m) => ({ default: m.ShowcasePage })),
);
const StartupPage = lazy(() =>
  import("@/features/startup/StartupPage").then((m) => ({ default: m.StartupPage })),
);
const UninstallerPage = lazy(() =>
  import("@/features/uninstaller/UninstallerPage").then((m) => ({ default: m.UninstallerPage })),
);
import { queryClient } from "@/lib/queryClient";
import { useAppStore, type ThemeMode } from "@/stores/appStore";

function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

function AppShell() {
  const { t } = useTranslation();
  const location = useLocation();
  const navigate = useNavigate();

  const [paletteOpen, setPaletteOpen] = useState(false);

  const sidebarCollapsed = useAppStore((s) => s.sidebarCollapsed);
  const toggleSidebar = useAppStore((s) => s.toggleSidebar);
  const theme = useAppStore((s) => s.theme);
  const setTheme = useAppStore((s) => s.setTheme);
  const language = useAppStore((s) => s.language);
  const setLanguage = useAppStore((s) => s.setLanguage);
  const reduceMotion = useAppStore((s) => s.reduceMotion);
  const setReduceMotion = useAppStore((s) => s.setReduceMotion);
  const hydrateSettings = useAppStore((s) => s.hydrateSettings);

  useEffect(() => {
    void hydrateSettings();
  }, [hydrateSettings]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setPaletteOpen((open) => !open);
      } else if (event.ctrlKey && event.altKey && event.key.toLowerCase() === "c") {
        // [QuickWin-#5] Global Quick Clean shortcut (Ctrl+Alt+C)
        event.preventDefault();
        navigate("/junk");
        toast.info(t("commandPalette.quickClean"));
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [navigate, t]);

  useEffect(() => {
    if (!isTauriRuntime()) return;
    let unlisten: (() => void) | undefined;
    void listen<string>("tray:navigate", (event) => {
      navigate(event.payload);
    }).then((fn) => {
      unlisten = fn;
    });
    return () => {
      if (unlisten) unlisten();
    };
  }, [navigate]);

  const navItems = useMemo<SidebarNavItem[]>(
    () => [
      {
        id: "health",
        label: t("nav.healthCheck"),
        path: "/",
        icon: <Activity className="h-[18px] w-[18px]" aria-hidden="true" />,
      },
      {
        id: "junk",
        label: t("nav.junkCleaner"),
        path: "/junk",
        icon: <Trash2 className="h-[18px] w-[18px]" aria-hidden="true" />,
      },
      {
        id: "privacy",
        label: t("nav.privacy"),
        path: "/privacy",
        icon: <Shield className="h-[18px] w-[18px]" aria-hidden="true" />,
      },
      {
        id: "disk",
        label: t("nav.diskAnalyzer"),
        path: "/disk",
        icon: <PieChart className="h-[18px] w-[18px]" aria-hidden="true" />,
      },
      {
        id: "folder-size",
        label: t("nav.folderSize"),
        path: "/folder-size",
        icon: <FolderKanban className="h-[18px] w-[18px]" aria-hidden="true" />,
      },
      {
        id: "duplicates",
        label: t("nav.duplicates"),
        path: "/duplicates",
        icon: <Copy className="h-[18px] w-[18px]" aria-hidden="true" />,
      },
      {
        id: "startup",
        label: t("nav.startup"),
        path: "/startup",
        icon: <Zap className="h-[18px] w-[18px]" aria-hidden="true" />,
      },
      {
        id: "apps",
        label: t("nav.appManager"),
        path: "/apps",
        icon: <Package className="h-[18px] w-[18px]" aria-hidden="true" />,
      },
      {
        id: "monitor",
        label: t("nav.monitor"),
        path: "/monitor",
        icon: <Monitor className="h-[18px] w-[18px]" aria-hidden="true" />,
      },
      {
        id: "settings",
        label: t("nav.settings"),
        path: "/settings",
        icon: <Settings className="h-[18px] w-[18px]" aria-hidden="true" />,
        pinnedBottom: true,
      },
    ],
    [t],
  );

  const commandItems = useMemo<CommandItemEntry[]>(() => {
    const nextThemeOrder: Record<ThemeMode, ThemeMode> = {
      dark: "light",
      light: "system",
      system: "dark",
    };
    return [
      ...navItems.map((item) => ({
        id: `nav-${item.id}`,
        label: item.label,
        group: t("commandPalette.navigation"),
        icon: item.icon,
        onSelect: () => navigate(item.path),
      })),
      {
        id: "nav-registry",
        label: t("commandPalette.registry"),
        group: t("commandPalette.navigation"),
        icon: <Shield className="h-[18px] w-[18px]" aria-hidden="true" />,
        keywords: ["registry", "backup", "dll", "reg"],
        onSelect: () => navigate("/registry"),
      },
      {
        id: "nav-processes",
        label: t("commandPalette.processes"),
        group: t("commandPalette.navigation"),
        icon: <Monitor className="h-[18px] w-[18px]" aria-hidden="true" />,
        keywords: ["processes", "ram", "memory", "task"],
        onSelect: () => navigate("/processes"),
      },
      {
        id: "nav-uninstaller",
        label: t("commandPalette.uninstaller"),
        group: t("commandPalette.navigation"),
        icon: <Package className="h-[18px] w-[18px]" aria-hidden="true" />,
        keywords: ["uninstall", "apps", "manager", "winget", "update"],
        onSelect: () => navigate("/apps"),
      },
      {
        id: "nav-folder-size",
        label: t("commandPalette.folderSize"),
        group: t("commandPalette.navigation"),
        icon: <FolderKanban className="h-[18px] w-[18px]" aria-hidden="true" />,
        keywords: ["folder", "size", "directory", "storage", "files"],
        onSelect: () => navigate("/folder-size"),
      },
      {
        id: "nav-showcase",
        label: t("commandPalette.showcase"),
        group: t("commandPalette.navigation"),
        icon: <Palette className="h-[18px] w-[18px]" aria-hidden="true" />,
        keywords: ["design", "system", "ui", "components"],
        onSelect: () => navigate("/showcase"),
      },
      {
        id: "action-quick-clean",
        label: t("commandPalette.quickClean"),
        group: t("commandPalette.actions"),
        icon: <Zap className="h-[18px] w-[18px]" aria-hidden="true" />,
        shortcut: "Ctrl+Alt+C",
        onSelect: () => {
          navigate("/junk");
          toast.info(t("commandPalette.quickClean"));
        },
      },
      {
        id: "action-theme",
        label: t("commandPalette.toggleTheme"),
        group: t("commandPalette.actions"),
        icon: <SunMoon className="h-[18px] w-[18px]" aria-hidden="true" />,
        onSelect: () => setTheme(nextThemeOrder[theme]),
      },
      {
        id: "action-lang",
        label: t("commandPalette.toggleLanguage"),
        group: t("commandPalette.actions"),
        icon: <Languages className="h-[18px] w-[18px]" aria-hidden="true" />,
        onSelect: () => setLanguage(language === "en" ? "id" : "en"),
      },
      {
        id: "action-sidebar",
        label: t("commandPalette.toggleSidebar"),
        group: t("commandPalette.actions"),
        icon: <Sparkles className="h-[18px] w-[18px]" aria-hidden="true" />,
        onSelect: toggleSidebar,
      },
      {
        id: "action-motion",
        label: t("commandPalette.toggleMotion"),
        group: t("commandPalette.actions"),
        icon: <Activity className="h-[18px] w-[18px]" aria-hidden="true" />,
        onSelect: () => setReduceMotion(!reduceMotion),
      },
    ];
  }, [
    language,
    navItems,
    navigate,
    reduceMotion,
    setLanguage,
    setReduceMotion,
    setTheme,
    t,
    theme,
    toggleSidebar,
  ]);

  if (location.pathname === "/widget") {
    return (
      <Suspense fallback={<Skeleton className="h-full w-full" />}>
        <MiniWidgetPage />
      </Suspense>
    );
  }

  return (
    <Box className="flex h-full w-full flex-col bg-[var(--cp-bg-canvas)] text-[var(--cp-text-primary)]">
      <TitleBar
        hintText={t("titlebar.hint")}
        minimizeLabel={t("titlebar.minimize")}
        maximizeLabel={t("titlebar.maximize")}
        restoreLabel={t("titlebar.restore")}
        closeLabel={t("titlebar.close")}
        onOpenCommandPalette={() => setPaletteOpen(true)}
      />

      <Box className="flex min-h-0 flex-1">
        <Sidebar
          items={navItems}
          activePath={location.pathname === "/uninstaller" ? "/apps" : location.pathname}
          collapsed={sidebarCollapsed}
          onToggleCollapse={toggleSidebar}
          onNavigate={(path) => navigate(path)}
          collapseLabel={t("nav.collapseSidebar")}
          expandLabel={t("nav.expandSidebar")}
        />

        <PageTransition routeKey={location.pathname}>
          <ErrorBoundary onReset={() => navigate("/")}>
            <Suspense fallback={<Skeleton className="h-72 w-full rounded-[16px]" />}>
              <Routes location={location}>
                <Route path="/" element={<HealthCheckPage />} />
                <Route path="/junk" element={<JunkCleanerPage />} />
                <Route path="/privacy" element={<PrivacyPage />} />
                <Route path="/registry" element={<RegistryPage />} />
                <Route path="/disk" element={<DiskAnalyzerPage />} />
                <Route path="/folder-size" element={<FolderSizePage />} />
                <Route path="/duplicates" element={<DuplicatesPage />} />
                <Route path="/startup" element={<StartupPage />} />
                <Route path="/processes" element={<ProcessesPage />} />
                <Route path="/apps" element={<UninstallerPage />} />
                <Route path="/uninstaller" element={<UninstallerPage />} />
                <Route path="/monitor" element={<MonitorPage />} />
                <Route path="/settings" element={<SettingsPage />} />
                <Route path="/showcase" element={<ShowcasePage />} />
                <Route path="/widget" element={<MiniWidgetPage />} />
              </Routes>
            </Suspense>
          </ErrorBoundary>
        </PageTransition>
      </Box>

      <CommandPalette
        open={paletteOpen}
        onOpenChange={setPaletteOpen}
        placeholder={t("commandPalette.placeholder")}
        emptyText={t("commandPalette.empty")}
        items={commandItems}
      />
    </Box>
  );
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <HashRouter>
          <AppShell />
        </HashRouter>
      </ThemeProvider>
    </QueryClientProvider>
  );
}

export default App;
