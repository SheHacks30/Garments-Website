import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Check, Info, TriangleAlert, X } from 'lucide-react';

const ToastContext = createContext(null);

const ICONS = {
  success: Check,
  error: TriangleAlert,
  info: Info,
};

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const timers = useRef(new Map());

  const dismiss = useCallback((id) => {
    setToasts((current) => current.filter((toast) => toast.id !== id));
    const timer = timers.current.get(id);
    if (timer) clearTimeout(timer);
    timers.current.delete(id);
  }, []);

  const push = useCallback(
    (message, tone = 'info', detail = '') => {
      const id = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
      setToasts((current) => [...current.slice(-3), { id, message, tone, detail }]);
      timers.current.set(
        id,
        setTimeout(() => dismiss(id), tone === 'error' ? 7000 : 4200),
      );
    },
    [dismiss],
  );

  const value = useMemo(
    () => ({
      push,
      success: (message, detail) => push(message, 'success', detail),
      error: (message, detail) => push(message, 'error', detail),
      info: (message, detail) => push(message, 'info', detail),
    }),
    [push],
  );

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="toast-viewport" role="region" aria-live="polite" aria-label="Notifications">
        <AnimatePresence initial={false}>
          {toasts.map((toast) => {
            const Icon = ICONS[toast.tone] || Info;
            return (
              <motion.div
                key={toast.id}
                className={`toast toast--${toast.tone}`}
                initial={{ opacity: 0, y: 18, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 8, scale: 0.98 }}
                transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
              >
                <span className="toast__icon">
                  <Icon size={16} strokeWidth={1.8} />
                </span>
                <span className="toast__body">
                  <strong>{toast.message}</strong>
                  {toast.detail ? <span>{toast.detail}</span> : null}
                </span>
                <button type="button" className="toast__close" onClick={() => dismiss(toast.id)} aria-label="Dismiss">
                  <X size={14} />
                </button>
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const context = useContext(ToastContext);
  if (!context) throw new Error('useToast must be used within ToastProvider');
  return context;
}
