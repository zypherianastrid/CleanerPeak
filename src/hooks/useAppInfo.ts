import { useQuery } from "@tanstack/react-query";
import { commands, type AppInfo } from "@/lib/bindings";

const FALLBACK_INFO: AppInfo = {
  name: "CleanerPeak",
  version: "0.1.0",
  platform: "web-preview",
  arch: "x86_64",
  is_tauri: false,
};

function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export function useAppInfo() {
  return useQuery({
    queryKey: ["appInfo"],
    queryFn: async (): Promise<AppInfo> => {
      if (!isTauriRuntime()) {
        return FALLBACK_INFO;
      }
      return commands.getAppInfo();
    },
    initialData: FALLBACK_INFO,
  });
}
