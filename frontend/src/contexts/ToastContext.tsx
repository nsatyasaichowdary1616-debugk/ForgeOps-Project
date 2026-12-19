import React, { createContext, useCallback, useContext, useState } from "react";
import { CheckCircle2, Info, X, XCircle } from "lucide-react";

type ToastKind = "success" | "error" | "info";

interface ToastItem {
  id: number;
  kind: ToastKind;
  message: string;
}

interface ToastContextValue {
  notify: (message: string, kind?: ToastKind) => void;
}

const ToastContext = createContext<ToastContextValue | undefined>(undefined);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const dismiss = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const notify = useCallback(
    (message: string, kind: ToastKind = "info") => {
      const id = Date.now() + Math.floor(Math.random() * 1000);
      setToasts((prev) => [...prev.slice(-3), { id, kind, message }]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4500);
    },
    []
  );

  return (
    <ToastContext.Provider value={{ notify }}>
      {children}
      <div
        aria-live="polite"
        className="fixed bottom-4 right-4 z-50 flex w-full max-w-sm flex-col gap-2 px-4 sm:px-0"
      >
        {toasts.map((t) => {
          const style =
            t.kind === "success"
              ? "border-[#2E6F5E]/35 bg-[#FCFBF7] text-[#1D4E42]"
              : t.kind === "error"
                ? "border-[#9F2B2B]/35 bg-[#FCFBF7] text-[#7F1D1D]"
                : "border-[#9A6B2F]/35 bg-[#FCFBF7] text-[#18181B]";
          const Icon =
            t.kind === "success"
              ? CheckCircle2
              : t.kind === "error"
                ? XCircle
                : Info;
          const iconTone =
            t.kind === "success"
              ? "text-[#2E6F5E]"
              : t.kind === "error"
                ? "text-[#9F2B2B]"
                : "text-[#9A6B2F]";
          return (
            <div
              key={t.id}
              className={`flex items-start gap-2.5 rounded-lg border px-3.5 py-2.5 text-xs shadow-paper ${style}`}
            >
              <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${iconTone}`} />
              <span className="flex-1 leading-relaxed">{t.message}</span>
              <button
                type="button"
                onClick={() => dismiss(t.id)}
                className="text-[#52525B] hover:text-[#18181B]"
                aria-label="Dismiss notification"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    return { notify: () => {} };
  }
  return ctx;
}
