import React, {createContext, useCallback, useContext, useState} from 'react';
import {AlertTriangle, CheckCircle2, Info, X, XCircle} from 'lucide-react';

type ToastVariant = 'success' | 'error' | 'warning' | 'info';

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
  variant?: 'danger' | 'primary';
}

interface ToastContextValue {
  toast: (title: string, description?: string, variant?: ToastVariant) => void;
  confirm: (options: ConfirmOptions) => Promise<boolean>;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export const ToastProvider: React.FC<{children: React.ReactNode}> = ({children}) => {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [confirmState, setConfirmState] = useState<{
    options: ConfirmOptions;
    resolve: (ok: boolean) => void;
  } | null>(null);

  const toast = useCallback(
    (title: string, description?: string, variant: ToastVariant = 'success') => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [...prev, {id, title, description, variant}]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4200);
    },
    []
  );

  const confirm = useCallback((options: ConfirmOptions) => {
    return new Promise<boolean>((resolve) => {
      setConfirmState({options, resolve});
    });
  }, []);

  const handleConfirmChoice = (ok: boolean) => {
    if (confirmState) {
      confirmState.resolve(ok);
      setConfirmState(null);
    }
  };

  return (
    <ToastContext.Provider value={{toast, confirm}}>
      {children}

      {/* Toast Stack */}
      <div
        aria-live="polite"
        className="fixed bottom-4 right-4 z-[90] flex flex-col gap-2 w-full max-w-sm pointer-events-none px-4 sm:px-0 no-print"
      >
        {toasts.map((t) => {
          const Icon =
            t.variant === 'success'
              ? CheckCircle2
              : t.variant === 'error'
              ? XCircle
              : t.variant === 'warning'
              ? AlertTriangle
              : Info;
          const colorCls =
            t.variant === 'success'
              ? 'text-emerald-600 dark:text-emerald-400'
              : t.variant === 'error'
              ? 'text-red-600 dark:text-red-400'
              : t.variant === 'warning'
              ? 'text-amber-600 dark:text-amber-400'
              : 'text-[var(--brand-primary)]';

          return (
            <div
              key={t.id}
              className="pointer-events-auto flex items-start gap-3 rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-900 p-3.5 shadow-lg"
            >
              <Icon className={`w-5 h-5 shrink-0 mt-0.5 ${colorCls}`} />
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold" style={{color: 'var(--brand-primary)'}}>
                  {t.title}
                </p>
                {t.description && (
                  <p className="text-xs text-black dark:text-white mt-0.5">
                    {t.description}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setToasts((prev) => prev.filter((x) => x.id !== t.id))}
                className="text-black dark:text-white hover:opacity-75 p-0.5"
                aria-label="Dismiss notification"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          );
        })}
      </div>

      {/* Confirm / Soft-Delete Modal */}
      {confirmState && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4 no-print"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-2xl border border-[var(--brand-primary)] bg-white dark:bg-slate-900 p-6 shadow-2xl">
            <div className="flex items-start gap-3.5">
              <div
                className={`p-2.5 rounded-xl shrink-0 ${
                  confirmState.options.variant === 'danger'
                    ? 'bg-red-50 dark:bg-red-950/50 text-red-600 dark:text-red-400'
                    : 'bg-sky-50 dark:bg-sky-950/50 text-[var(--brand-primary)]'
                }`}
              >
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="flex-1">
                <h3 className="text-base font-semibold" style={{color: 'var(--brand-primary)'}}>
                  {confirmState.options.title}
                </h3>
                <p className="mt-1.5 text-sm text-black dark:text-white leading-relaxed">
                  {confirmState.options.message}
                </p>
              </div>
            </div>
            <div className="mt-6 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => handleConfirmChoice(false)}
                className="px-4 py-2 text-sm font-medium rounded-lg border border-[var(--brand-primary)] text-black dark:text-white hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                {confirmState.options.cancelLabel || 'Cancel'}
              </button>
              <button
                type="button"
                onClick={() => handleConfirmChoice(true)}
                style={
                  confirmState.options.variant === 'danger'
                    ? undefined
                    : {backgroundColor: 'var(--brand-btn)'}
                }
                className={`px-4 py-2 text-sm font-semibold rounded-lg text-white ${
                  confirmState.options.variant === 'danger'
                    ? 'bg-red-600 hover:bg-red-700'
                    : 'hover:opacity-95'
                }`}
              >
                {confirmState.options.confirmLabel || 'Confirm'}
              </button>
            </div>
          </div>
        </div>
      )}
    </ToastContext.Provider>
  );
};

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used inside ToastProvider');
  return ctx;
}
