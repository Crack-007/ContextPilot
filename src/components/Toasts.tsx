import { AlertTriangle, CheckCircle2, Info, X } from "lucide-react";
import { useApp } from "@/store/AppStore";
import { cn } from "@/utils/cn";

export function Toasts() {
  const { toasts, dismissToast } = useApp();
  if (!toasts.length) return null;
  return (
    <div
      aria-live="polite"
      aria-atomic="false"
      className="pointer-events-none fixed bottom-4 right-4 z-[120] flex w-[min(360px,calc(100vw-32px))] flex-col gap-2"
    >
      {toasts.map((toast) => {
        const Icon = toast.tone === "success" ? CheckCircle2 : toast.tone === "warning" || toast.tone === "danger" ? AlertTriangle : Info;
        return (
          <div
            key={toast.id}
            className={cn(
              "animate-enter pointer-events-auto flex items-start gap-2.5 rounded-xl border bg-[#101a2b] px-3.5 py-3 shadow-[0_18px_50px_-12px_rgba(0,0,0,.85)]",
              toast.tone === "success"
                ? "border-green/30"
                : toast.tone === "warning"
                  ? "border-amber/30"
                  : toast.tone === "danger"
                    ? "border-rose/30"
                    : "border-line-strong",
            )}
          >
            <Icon
              className={cn(
                "mt-0.5 size-4 shrink-0",
                toast.tone === "success" ? "text-green" : toast.tone === "warning" ? "text-amber" : toast.tone === "danger" ? "text-rose" : "text-violet",
              )}
            />
            <div className="min-w-0 flex-1">
              <p className="text-[12px] font-medium text-ink">{toast.title}</p>
              {toast.description && <p className="mt-0.5 text-[10.5px] leading-relaxed text-muted">{toast.description}</p>}
            </div>
            <button
              type="button"
              onClick={() => dismissToast(toast.id)}
              className="mt-0.5 rounded p-0.5 text-faint hover:text-ink"
              aria-label="Dismiss notification"
            >
              <X className="size-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
