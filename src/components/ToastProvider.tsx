import {
  createContext,
  useCallback,
  useContext,
  useState,
  type ReactNode,
} from 'react'
import { AlertCircle, CheckCircle2, Info, X, AlertTriangle } from 'lucide-react'

type ToastType = 'success' | 'error' | 'info' | 'warning'

interface ToastItem {
  id: string
  type: ToastType
  message: string
}

interface ToastContextValue {
  showToast: (message: string, type?: ToastType) => void
}

const ToastContext = createContext<ToastContextValue | null>(null)

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext)
  if (!ctx) {
    throw new Error('useToast must be used within ToastProvider')
  }
  return ctx
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([])

  const dismiss = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id))
  }, [])

  const showToast = useCallback(
    (message: string, type: ToastType = 'info') => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
      setToasts((prev) => [...prev, { id, type, message }])
      window.setTimeout(() => {
        dismiss(id)
      }, 4200)
    },
    [dismiss]
  )

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}
      <div
        aria-live="polite"
        className="fixed bottom-4 left-4 right-4 sm:left-auto sm:right-6 z-50 flex flex-col gap-2 max-w-md pointer-events-none"
      >
        {toasts.map((t) => {
          const styles: Record<ToastType, string> = {
            success: 'bg-[#0F5132] text-white border-[#C59B27]/60',
            error: 'bg-rose-800 text-white border-rose-400/50',
            warning: 'bg-amber-700 text-white border-amber-300/60',
            info: 'bg-slate-800 text-white border-slate-500/40',
          }
          const Icon =
            t.type === 'success'
              ? CheckCircle2
              : t.type === 'error'
                ? AlertCircle
                : t.type === 'warning'
                  ? AlertTriangle
                  : Info

          return (
            <div
              key={t.id}
              className={`pointer-events-auto flex items-center gap-3 px-4 py-3 rounded-xl border shadow-lg text-sm font-medium transition-all ${styles[t.type]}`}
            >
              <Icon className="w-5 h-5 shrink-0" />
              <span className="flex-1 leading-relaxed">{t.message}</span>
              <button
                type="button"
                onClick={() => dismiss(t.id)}
                className="p-1 rounded-lg hover:bg-white/15 transition-colors"
                aria-label="إغلاق الإشعار"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )
        })}
      </div>
    </ToastContext.Provider>
  )
}
