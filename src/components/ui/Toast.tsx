import { Toaster as SonnerToaster } from "sonner";
import { useAppStore } from "@/stores/appStore";

export function Toaster() {
  const theme = useAppStore((state) => state.theme);

  return (
    <SonnerToaster
      theme={theme}
      position="bottom-right"
      toastOptions={{
        style: {
          background: "var(--cp-bg-surface)",
          color: "var(--cp-text-primary)",
          border: "1px solid var(--cp-border-strong)",
          borderRadius: "12px",
          fontFamily: "Inter Variable, Inter, system-ui, sans-serif",
          fontSize: "13px",
          boxShadow: "var(--cp-shadow-md)",
        },
      }}
    />
  );
}
