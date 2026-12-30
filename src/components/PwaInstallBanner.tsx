import { useEffect, useState } from 'react'
import {
  CheckCircle2,
  Download,
  MoreVertical,
  PlusSquare,
  Share,
  Smartphone,
  X,
} from 'lucide-react'

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

declare global {
  interface Window {
    __sirajDeferredInstallPrompt?: BeforeInstallPromptEvent | null
  }
}

export function usePwaInstall() {
  const [deferredPrompt, setDeferredPrompt] =
    useState<BeforeInstallPromptEvent | null>(() => {
      if (typeof window === 'undefined') return null
      return window.__sirajDeferredInstallPrompt ?? null
    })

  const [isInstalled, setIsInstalled] = useState(() => {
    if (typeof window === 'undefined') return false
    return (
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as Navigator & { standalone?: boolean }).standalone ===
        true
    )
  })

  const [isIos] = useState(() => {
    if (typeof window === 'undefined') return false
    const standalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as Navigator & { standalone?: boolean }).standalone ===
        true
    const ua = window.navigator.userAgent.toLowerCase()
    return /iphone|ipad|ipod/.test(ua) && !standalone
  })

  useEffect(() => {
    const handleBeforeInstall = (e: Event) => {
      e.preventDefault()
      const promptEvent = e as BeforeInstallPromptEvent
      window.__sirajDeferredInstallPrompt = promptEvent
      setDeferredPrompt(promptEvent)
    }

    const handleEarlyReady = () => {
      if (window.__sirajDeferredInstallPrompt) {
        setDeferredPrompt(window.__sirajDeferredInstallPrompt)
      }
    }

    const handleInstalled = () => {
      setIsInstalled(true)
      window.__sirajDeferredInstallPrompt = null
      setDeferredPrompt(null)
    }

    window.addEventListener('beforeinstallprompt', handleBeforeInstall)
    window.addEventListener('siraj-install-ready', handleEarlyReady)
    window.addEventListener('appinstalled', handleInstalled)

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall)
      window.removeEventListener('siraj-install-ready', handleEarlyReady)
      window.removeEventListener('appinstalled', handleInstalled)
    }
  }, [])

  const triggerInstall = async () => {
    const promptEvent = deferredPrompt ?? window.__sirajDeferredInstallPrompt
    if (!promptEvent) return false
    try {
      await promptEvent.prompt()
      const choice = await promptEvent.userChoice
      if (choice.outcome === 'accepted') {
        window.__sirajDeferredInstallPrompt = null
        setDeferredPrompt(null)
        setIsInstalled(true)
        return true
      }
    } catch {
      // Prompt already used or blocked
    }
    return false
  }

  // Always show install button when not already running as an installed standalone app
  const canShowInstall = !isInstalled

  return {
    canShowInstall,
    hasNativePrompt: Boolean(deferredPrompt),
    isIos,
    isInstalled,
    triggerInstall,
  }
}

interface PwaInstallBannerProps {
  hasNativePrompt: boolean
  isIos: boolean
  isInstalled: boolean
  onTriggerNative: () => Promise<boolean>
  showIosModal: boolean
  onOpenIosModal: () => void
  onCloseIosModal: () => void
}

export function PwaInstallBanner({
  hasNativePrompt,
  isIos,
  isInstalled,
  onTriggerNative,
  showIosModal,
  onOpenIosModal,
  onCloseIosModal,
}: PwaInstallBannerProps) {
  const [dismissed, setDismissed] = useState(false)

  if (isInstalled || dismissed || (!hasNativePrompt && !isIos)) {
    return showIosModal ? (
      <InstallGuideModal isIos={isIos} onClose={onCloseIosModal} />
    ) : null
  }

  return (
    <>
      <div className="bg-[#35482A] text-[#F6F1E3] rounded-[18px] p-4 border border-[#5E7040] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-white/10 flex items-center justify-center shrink-0">
            <Smartphone className="w-6 h-6 text-[#F2BE82]" />
          </div>
          <div>
            <p className="font-bold text-[15px]">
              تثبيت تطبيق «سراج» على الشاشة الرئيسية
            </p>
            <p className="text-[13px] text-[#EADFC4] mt-0.5">
              {isIos
                ? 'للوصول السريع لدروسك وتلاواتك من شاشة الآيفون مثل التطبيقات الأصلية'
                : 'ثبّت المنصة على جهازك بضغطة واحدة لفتحها مباشرة من الشاشة الرئيسية'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
          <button
            type="button"
            onClick={() => {
              if (hasNativePrompt) {
                void onTriggerNative()
              } else {
                onOpenIosModal()
              }
            }}
            className="flex items-center justify-center gap-2 px-5 py-2.5 min-h-[44px] rounded-[22px] bg-[#F2BE82] text-[#35482A] font-bold text-[14px] hover:opacity-95 transition-opacity flex-1 sm:flex-initial cursor-pointer"
          >
            <Download className="w-4 h-4" />
            تثبيت التطبيق الآن
          </button>
          <button
            type="button"
            onClick={() => setDismissed(true)}
            className="p-2.5 min-h-[44px] min-w-[44px] rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center transition-colors cursor-pointer"
            aria-label="إخفاء التثبيت"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {showIosModal && (
        <InstallGuideModal isIos={isIos} onClose={onCloseIosModal} />
      )}
    </>
  )
}

export function InstallGuideModal({
  isIos,
  onClose,
}: {
  isIos: boolean
  onClose: () => void
}) {
  return (
    <div
      className="fixed inset-0 z-50 bg-[#35482A]/45 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="تثبيت تطبيق سراج على الشاشة الرئيسية"
    >
      <div
        className="bg-[#FFFDF6] rounded-[24px] max-w-md w-full p-5 sm:p-6 space-y-5 border border-[#EADFC4] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-display text-lg sm:text-xl font-bold text-[#5A2A12]">
            {isIos
              ? 'تثبيت «سراج» على آيفون وآيباد'
              : 'تثبيت «سراج» على الشاشة الرئيسية'}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-full hover:bg-[#EADFC4]/60 text-[#5E7040] min-h-[44px] min-w-[44px] flex items-center justify-center cursor-pointer"
            aria-label="إغلاق"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {isIos ? (
          <ol className="space-y-3 text-[14px] text-[#35482A]">
            <li className="flex items-start gap-3 p-3.5 rounded-[16px] bg-[#F6F1E3] border border-[#EADFC4]">
              <Share className="w-5 h-5 text-[#5A2A12] shrink-0 mt-0.5" />
              <span>
                ١. اضغط على زر <strong>المشاركة (Share)</strong> في شريط متصفح
                Safari بالأسفل.
              </span>
            </li>
            <li className="flex items-start gap-3 p-3.5 rounded-[16px] bg-[#F6F1E3] border border-[#EADFC4]">
              <PlusSquare className="w-5 h-5 text-[#35482A] shrink-0 mt-0.5" />
              <span>
                ٢. مرّر للأسفل واختر{' '}
                <strong>إضافة إلى الصفحة الرئيسية (Add to Home Screen)</strong>{' '}
                ثم اضغط <strong>إضافة (Add)</strong>.
              </span>
            </li>
          </ol>
        ) : (
          <ol className="space-y-3 text-[14px] text-[#35482A]">
            <li className="flex items-start gap-3 p-3.5 rounded-[16px] bg-[#F6F1E3] border border-[#EADFC4]">
              <MoreVertical className="w-5 h-5 text-[#5A2A12] shrink-0 mt-0.5" />
              <span>
                ١. اضغط على قائمة المتصفح (<strong>⋮</strong>) بالأعلى أو أيقونة
                التثبيت في شريط العنوان.
              </span>
            </li>
            <li className="flex items-start gap-3 p-3.5 rounded-[16px] bg-[#F6F1E3] border border-[#EADFC4]">
              <CheckCircle2 className="w-5 h-5 text-[#35482A] shrink-0 mt-0.5" />
              <span>
                ٢. اختر <strong>«تثبيت التطبيق»</strong> أو{' '}
                <strong>«الإضافة إلى الشاشة الرئيسية»</strong> ثم اضغط{' '}
                <strong>تثبيت</strong>.
              </span>
            </li>
          </ol>
        )}

        <button
          type="button"
          onClick={onClose}
          className="w-full py-3 min-h-[46px] rounded-[23px] bg-[#35482A] text-[#F6F1E3] font-semibold text-[15px] hover:opacity-95 transition-opacity cursor-pointer"
        >
          فهمت، شكراً
        </button>
      </div>
    </div>
  )
}
