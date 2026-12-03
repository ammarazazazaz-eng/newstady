import React, { createContext, useCallback, useContext, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { AlertCircle, CheckCircle2, Info, AlertTriangle, X } from 'lucide-react';
import { useThemeAndI18n } from './ThemeAndI18nContext';

export type ToastVariant = 'success' | 'error' | 'warning' | 'info';

interface ToastItem {
  id: string;
  title: string;
  description?: string;
  variant: ToastVariant;
}

interface ConfirmOptions {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
}

interface ToastContextValue {
  showToast: (title: string, variant?: ToastVariant, description?: string) => void;
  confirmDialog: (options: ConfirmOptions) => Promise<boolean>;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const { tr } = useThemeAndI18n();
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [pendingConfirm, setPendingConfirm] = useState<{
    options: ConfirmOptions;
    resolve: (ok: boolean) => void;
  } | null>(null);

  const removeToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const showToast = useCallback(
    (title: string, variant: ToastVariant = 'info', description?: string) => {
      const id = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev.slice(-3), { id, title, description, variant }]);
      window.setTimeout(() => removeToast(id), 4200);
    },
    [removeToast]
  );

  const confirmDialog = useCallback((options: ConfirmOptions) => {
    return new Promise<boolean>((resolve) => {
      setPendingConfirm({ options, resolve });
    });
  }, []);

  const closeConfirm = (result: boolean) => {
    if (pendingConfirm) {
      pendingConfirm.resolve(result);
      setPendingConfirm(null);
    }
  };

  return (
    <ToastContext.Provider value={{ showToast, confirmDialog }}>
      {children}

      {/* Animated Toast Viewport */}
      <div
        aria-live="polite"
        className="fixed bottom-16 lg:bottom-5 end-4 z-[90] flex flex-col gap-2 max-w-sm w-[calc(100vw-2rem)] pointer-events-none"
      >
        <AnimatePresence>
          {toasts.map((toast) => {
            const Icon =
              toast.variant === 'success'
                ? CheckCircle2
                : toast.variant === 'error'
                ? AlertCircle
                : toast.variant === 'warning'
                ? AlertTriangle
                : Info;
            const palette =
              toast.variant === 'success'
                ? 'border-[#2ECC91]/40 bg-white/95 dark:bg-[#171B2E]/95 text-slate-900 dark:text-slate-100'
                : toast.variant === 'error'
                ? 'border-[#FF647C]/50 bg-white/95 dark:bg-[#171B2E]/95 text-slate-900 dark:text-slate-100'
                : toast.variant === 'warning'
                ? 'border-[#FFB547]/50 bg-white/95 dark:bg-[#171B2E]/95 text-slate-900 dark:text-slate-100'
                : 'border-[#725CFF]/40 bg-white/95 dark:bg-[#171B2E]/95 text-slate-900 dark:text-slate-100';
            const iconColor =
              toast.variant === 'success'
                ? 'text-[#2ECC91]'
                : toast.variant === 'error'
                ? 'text-[#FF647C]'
                : toast.variant === 'warning'
                ? 'text-[#FFB547]'
                : 'text-[#725CFF]';

            return (
              <motion.div
                key={toast.id}
                initial={{ opacity: 0, y: 18, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 10, scale: 0.95 }}
                transition={{ duration: 0.22 }}
                className={`pointer-events-auto rounded-xl border shadow-lg backdrop-blur-md p-3.5 flex items-start gap-3 ${palette}`}
              >
                <Icon className={`w-5 h-5 shrink-0 mt-0.5 ${iconColor}`} />
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-semibold leading-snug">{toast.title}</div>
                  {toast.description && (
                    <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{toast.description}</div>
                  )}
                </div>
                <button
                  onClick={() => removeToast(toast.id)}
                  aria-label={tr('common.close')}
                  className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                >
                  <X className="w-4 h-4" />
                </button>
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>

      {/* Confirmation Dialog Modal */}
      <AnimatePresence>
        {pendingConfirm && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[100] bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4"
            onClick={() => closeConfirm(false)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.94, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.94, y: 12 }}
              transition={{ duration: 0.2 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md rounded-2xl bg-white dark:bg-[#171B2E] border border-slate-200 dark:border-slate-800 shadow-2xl p-6 space-y-4"
            >
              <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                {pendingConfirm.options.title}
              </h3>
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                {pendingConfirm.options.message}
              </p>
              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  onClick={() => closeConfirm(false)}
                  className="px-4 py-2 text-sm font-medium rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                >
                  {pendingConfirm.options.cancelLabel || tr('common.cancel')}
                </button>
                <button
                  onClick={() => closeConfirm(true)}
                  className={`px-4 py-2 text-sm font-semibold rounded-xl text-white transition-colors ${
                    pendingConfirm.options.danger
                      ? 'bg-[#FF647C] hover:bg-[#eb4e68]'
                      : 'bg-[#725CFF] hover:bg-[#5e48eb]'
                  }`}
                >
                  {pendingConfirm.options.confirmLabel || tr('common.confirm')}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used inside ToastProvider');
  return ctx;
}
