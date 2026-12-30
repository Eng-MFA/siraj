import { useEffect } from 'react'
import { AlertTriangle, Loader2, X } from 'lucide-react'

interface ConfirmDialogProps {
  isOpen: boolean
  title: string
  description: string
  confirmLabel?: string
  cancelLabel?: string
  variant?: 'danger' | 'warning'
  isLoading?: boolean
  onConfirm: () => void
  onCancel: () => void
}

export function ConfirmDialog({
  isOpen,
  title,
  description,
  confirmLabel = 'تأكيد',
  cancelLabel = 'إلغاء',
  variant = 'danger',
  isLoading = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  useEffect(() => {
    if (!isOpen) return
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isLoading) onCancel()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [isOpen, isLoading, onCancel])

  if (!isOpen) return null

  const isDanger = variant === 'danger'

  return (
    <div
      className="fixed inset-0 z-[70] bg-black/55 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={() => {
        if (!isLoading) onCancel()
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
      aria-describedby="confirm-dialog-description"
    >
      <div
        className={`bg-[#FFFDF6] rounded-[20px] max-w-md w-full max-h-[90dvh] overflow-y-auto p-5 sm:p-6 shadow-xl border space-y-4 ${
          isDanger ? 'border-[#5A2A12]/35' : 'border-[#EADFC4]'
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div
              className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 ${
                isDanger
                  ? 'bg-[#5A2A12]/10 text-[#5A2A12]'
                  : 'bg-[#F2BE82]/35 text-[#5A2A12]'
              }`}
            >
              <AlertTriangle className="w-5 h-5" />
            </div>
            <h2
              id="confirm-dialog-title"
              className="font-display text-lg font-bold text-[#5A2A12]"
            >
              {title}
            </h2>
          </div>

          <button
            type="button"
            disabled={isLoading}
            onClick={onCancel}
            className="p-2 min-w-[40px] min-h-[40px] rounded-full hover:bg-[#EADFC4]/60 text-[#5E7040] flex items-center justify-center disabled:opacity-50 cursor-pointer"
            aria-label="إغلاق"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p
          id="confirm-dialog-description"
          className="text-[14px] text-[#5E7040] leading-relaxed"
        >
          {description}
        </p>

        <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2.5 pt-2">
          <button
            type="button"
            disabled={isLoading}
            onClick={onCancel}
            className="px-5 py-2.5 min-h-[46px] rounded-[23px] bg-[#EADFC4] text-[#35482A] text-[14px] font-semibold hover:opacity-90 transition-opacity disabled:opacity-50 cursor-pointer"
          >
            {cancelLabel}
          </button>

          <button
            type="button"
            disabled={isLoading}
            onClick={onConfirm}
            className={`inline-flex items-center justify-center gap-2 px-5 py-2.5 min-h-[46px] rounded-[23px] text-[#F6F1E3] text-[14px] font-semibold transition-opacity hover:opacity-95 disabled:opacity-60 cursor-pointer ${
              isDanger ? 'bg-[#5A2A12]' : 'bg-[#35482A]'
            }`}
          >
            {isLoading && <Loader2 className="w-4 h-4 animate-spin" />}
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  )
}
