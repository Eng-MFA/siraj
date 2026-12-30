import { useEffect, useState } from 'react'
import {
  Check,
  Copy,
  ExternalLink,
  MessageCircle,
  Send,
  Share2,
  Sparkles,
  X,
} from 'lucide-react'
import { useToast } from './ToastProvider'

const SIRAJ_SHARE_URL = 'https://siraj-chi.vercel.app/'

const SIRAJ_SHARE_TEXT = `✨ الدال على الخير كفاعله ✨

شاركني الأجر وابدأ رحلتك في إتقان تلاوة القرآن الكريم وتعلّم أحكام التجويد بكل سهولة على منصة سراج.

🌿 ادخل على المنصة من هنا:
${SIRAJ_SHARE_URL}`

interface SharePlatformModalProps {
  isOpen: boolean
  onClose: () => void
}

export function SharePlatformModal({
  isOpen,
  onClose,
}: SharePlatformModalProps) {
  const { showToast } = useToast()
  const [copied, setCopied] = useState(false)

  const canNativeShare =
    typeof navigator !== 'undefined' && typeof navigator.share === 'function'

  useEffect(() => {
    if (!isOpen) return
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [isOpen, onClose])

  if (!isOpen) return null

  const copyMessageToClipboard = async (silentToast = false): Promise<boolean> => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(SIRAJ_SHARE_TEXT)
      } else {
        const textarea = document.createElement('textarea')
        textarea.value = SIRAJ_SHARE_TEXT
        textarea.style.position = 'fixed'
        textarea.style.opacity = '0'
        document.body.appendChild(textarea)
        textarea.select()
        document.execCommand('copy')
        document.body.removeChild(textarea)
      }
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2500)
      if (!silentToast) {
        showToast(
          'تم نسخ رسالة المشاركة بنجاح — يمكنك لصقها في أي تطبيق أو محادثة',
          'success'
        )
      }
      return true
    } catch {
      if (!silentToast) {
        showToast('تعذر النسخ التلقائي، يرجى تحديد النص ونسخه يدوياً', 'error')
      }
      return false
    }
  }

  const handleNativeShare = async () => {
    if (!canNativeShare) {
      await copyMessageToClipboard()
      return
    }

    try {
      await navigator.share({
        title: 'منصة سراج — لتعليم أحكام التجويد',
        text: SIRAJ_SHARE_TEXT,
      })
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return
      }
      await copyMessageToClipboard()
    }
  }

  const whatsappUrl = `https://wa.me/?text=${encodeURIComponent(SIRAJ_SHARE_TEXT)}`
  const telegramUrl = `https://t.me/share/url?url=${encodeURIComponent(
    SIRAJ_SHARE_URL
  )}&text=${encodeURIComponent(
    `\n✨ الدال على الخير كفاعله ✨\n\nشاركني الأجر وابدأ رحلتك في إتقان تلاوة القرآن الكريم وتعلّم أحكام التجويد بكل سهولة على منصة سراج.\n\n🌿 ادخل على المنصة من هنا:\n${SIRAJ_SHARE_URL}`
  )}`
  const facebookUrl = `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(
    SIRAJ_SHARE_URL
  )}&quote=${encodeURIComponent(SIRAJ_SHARE_TEXT)}`
  const xTwitterUrl = `https://twitter.com/intent/tweet?text=${encodeURIComponent(
    SIRAJ_SHARE_TEXT
  )}`

  return (
    <div
      className="fixed inset-0 z-50 bg-[#35482A]/45 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="share-siraj-title"
    >
      <div
        className="bg-[#FFFDF6] rounded-[24px] max-w-lg w-full max-h-[90dvh] flex flex-col shadow-2xl border border-[#EADFC4] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Deep Olive & Peach Header */}
        <div className="bg-[#35482A] text-[#F6F1E3] px-5 py-4 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-white/10 border border-[#F2BE82]/40 flex items-center justify-center shrink-0">
              <Sparkles className="w-5 h-5 text-[#F2BE82]" />
            </div>
            <div>
              <h2
                id="share-siraj-title"
                className="font-display text-lg sm:text-xl font-bold text-[#F6F1E3]"
              >
                مشاركة منصة سراج
              </h2>
              <p className="text-[13px] text-[#EADFC4]">
                انشر المنصة في أي تطبيق وشارك أجر تلاوة القرآن الكريم
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 min-w-[40px] min-h-[40px] rounded-full bg-white/10 hover:bg-white/20 text-[#F6F1E3] transition-colors flex items-center justify-center cursor-pointer"
            aria-label="إغلاق نافذة المشاركة"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 sm:p-6 space-y-4 overflow-y-auto">
          {/* Exact Message Preview Box */}
          <div className="rounded-[18px] bg-[#F6F1E3] border border-[#EADFC4] p-4 text-right space-y-1.5">
            <div className="flex items-center justify-between text-[13px] font-bold text-[#5A2A12] pb-2 border-b border-[#EADFC4]">
              <span>نص رسالة المشاركة الجاهزة</span>
              <span className="text-[#5E7040]">منصة سراج</span>
            </div>
            <p className="text-[14px] leading-relaxed text-[#35482A] whitespace-pre-line font-semibold select-all pt-1">
              {SIRAJ_SHARE_TEXT}
            </p>
          </div>

          {/* Primary Share Actions: WhatsApp + Native System Share */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <a
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-2 px-4 py-3 min-h-[48px] rounded-[24px] bg-[#5E7040] hover:opacity-95 text-[#F6F1E3] font-semibold text-[14px] transition-opacity"
            >
              <MessageCircle className="w-4 h-4 text-[#F2BE82] shrink-0" />
              <span>مشاركة عبر واتساب</span>
            </a>

            <button
              type="button"
              onClick={() => void handleNativeShare()}
              className="inline-flex items-center justify-center gap-2 px-4 py-3 min-h-[48px] rounded-[24px] bg-[#35482A] hover:opacity-95 text-[#F6F1E3] font-semibold text-[14px] transition-opacity cursor-pointer"
            >
              <Share2 className="w-4 h-4 text-[#F2BE82] shrink-0" />
              <span>
                {canNativeShare
                  ? 'مشاركة في أي تطبيق آخر'
                  : 'نسخ ومشاركة في أي مكان'}
              </span>
            </button>
          </div>

          {/* Quick Social Platforms */}
          <div className="grid grid-cols-3 gap-2">
            <a
              href={telegramUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 min-h-[44px] rounded-[22px] bg-[#F6F1E3] hover:bg-[#EADFC4] text-[#35482A] border border-[#EADFC4] font-semibold text-[13px] transition-colors"
            >
              <Send className="w-3.5 h-3.5 text-[#5E7040] shrink-0" />
              <span>تيليجرام</span>
            </a>

            <a
              href={facebookUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => {
                void copyMessageToClipboard(true)
                showToast(
                  'تم نسخ نص الدعوة تلقائياً لتتمكن من لصقه في منشور فيسبوك',
                  'info'
                )
              }}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 min-h-[44px] rounded-[22px] bg-[#F6F1E3] hover:bg-[#EADFC4] text-[#35482A] border border-[#EADFC4] font-semibold text-[13px] transition-colors"
            >
              <ExternalLink className="w-3.5 h-3.5 text-[#5E7040] shrink-0" />
              <span>فيسبوك</span>
            </a>

            <a
              href={xTwitterUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 min-h-[44px] rounded-[22px] bg-[#F6F1E3] hover:bg-[#EADFC4] text-[#35482A] border border-[#EADFC4] font-semibold text-[13px] transition-colors"
            >
              <ExternalLink className="w-3.5 h-3.5 text-[#5E7040] shrink-0" />
              <span>منصة X</span>
            </a>
          </div>

          {/* Copy Full Message Button */}
          <button
            type="button"
            onClick={() => void copyMessageToClipboard()}
            className={`w-full inline-flex items-center justify-center gap-2 px-4 py-3 min-h-[46px] rounded-[23px] border font-semibold text-[14px] transition-colors cursor-pointer ${
              copied
                ? 'bg-[#35482A] border-[#35482A] text-[#F6F1E3]'
                : 'bg-[#EADFC4] hover:opacity-90 border-[#EADFC4] text-[#35482A]'
            }`}
          >
            {copied ? (
              <>
                <Check className="w-4 h-4 text-[#F2BE82] shrink-0" />
                <span>تم نسخ الرسالة والرابط بنجاح!</span>
              </>
            ) : (
              <>
                <Copy className="w-4 h-4 text-[#5A2A12] shrink-0" />
                <span>نسخ رسالة المشاركة كاملة مع الرابط</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  )
}
