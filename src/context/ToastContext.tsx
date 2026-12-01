import React, { createContext, useCallback, useContext, useState } from 'react';
import { Icon } from '../components/ui/Icon';

export type ToastVariant = 'success' | 'info' | 'warning' | 'error';

export interface ToastItem {
  id: string;
  title: string;
  description?: string;
  variant: ToastVariant;
}

interface ToastContextValue {
  addToast: (toast: Omit<ToastItem, 'id'>) => void;
  dismissToast: (id: string) => void;
}

const ToastContext = createContext<ToastContextValue | undefined>(undefined);

const VARIANT_STYLES: Record<ToastVariant, { icon: string; ring: string; iconColor: string }> = {
  success: {
    icon: 'check_circle',
    ring: 'border-tertiary/35 bg-surface-container-lowest dark:bg-surface-container-high',
    iconColor: 'text-tertiary',
  },
  info: {
    icon: 'info',
    ring: 'border-secondary/35 bg-surface-container-lowest dark:bg-surface-container-high',
    iconColor: 'text-secondary',
  },
  warning: {
    icon: 'warning',
    ring: 'border-warning/35 bg-surface-container-lowest dark:bg-surface-container-high',
    iconColor: 'text-warning',
  },
  error: {
    icon: 'error',
    ring: 'border-error/35 bg-surface-container-lowest dark:bg-surface-container-high',
    iconColor: 'text-error',
  },
};

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const addToast = useCallback(
    (toast: Omit<ToastItem, 'id'>) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev.slice(-3), { ...toast, id }]);
      window.setTimeout(() => {
        dismissToast(id);
      }, 4200);
    },
    [dismissToast]
  );

  return (
    <ToastContext.Provider value={{ addToast, dismissToast }}>
      {children}
      <div
        aria-live="polite"
        className="fixed bottom-4 right-4 z-[100] flex flex-col gap-2 max-w-sm w-full pointer-events-none px-4 sm:px-0"
      >
        {toasts.map((toast) => {
          const style = VARIANT_STYLES[toast.variant];
          return (
            <div
              key={toast.id}
              className={`pointer-events-auto flex items-start gap-3 p-3.5 rounded-xl border shadow-lg backdrop-blur-md transition-all ${style.ring}`}
            >
              <Icon name={style.icon} className={`text-[20px] shrink-0 mt-0.5 ${style.iconColor}`} />
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold text-on-surface leading-tight">{toast.title}</p>
                {toast.description && (
                  <p className="text-xs text-on-surface-variant mt-1 leading-relaxed">{toast.description}</p>
                )}
              </div>
              <button
                type="button"
                onClick={() => dismissToast(toast.id)}
                className="w-6 h-6 rounded-md flex items-center justify-center text-on-surface-variant hover:text-on-surface hover:bg-surface-container transition-colors shrink-0"
                aria-label="Dismiss notification"
              >
                <Icon name="close" className="text-[16px]" />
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
    throw new Error('useToast must be used inside ToastProvider');
  }
  return ctx;
}
