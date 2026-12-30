import { useEffect, useState } from 'react'
import {
  CheckCircle2,
  Download,
  Monitor,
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

  const [isDesktop] = useState(() => {
    if (typeof window === 'undefined') return false
    const ua = window.navigator.userAgent.toLowerCase()
    return !/android|iphone|ipad|ipod|mobile/i.test(ua)
  })

  useEffect(() => {
    const syncExistingPrompt = () => {
      if (window.__sirajDeferredInstallPrompt) {
        setDeferredPrompt(window.__sirajDeferredInstallPrompt)
      }
    }

    const handleBeforeInstall = (e: Event) => {
      e.preventDefault()
      const promptEvent = e as BeforeInstallPromptEvent
      window.__sirajDeferredInstallPrompt = promptEvent
      setDeferredPrompt(promptEvent)
    }

    const handleInstalled = () => {
      setIsInstalled(true)
      window.__sirajDeferredInstallPrompt = null
      setDeferredPrompt(null)
    }

    window.addEventListener('beforeinstallprompt', handleBeforeInstall)
    window.addEventListener('siraj-install-ready', syncExistingPrompt)
    window.addEventListener('appinstalled', handleInstalled)

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall)
      window.removeEventListener('siraj-install-ready', syncExistingPrompt)
      window.removeEventListener('appinstalled', handleInstalled)
    }
  }, [])

  const triggerInstall = async (): Promise<'accepted' | 'dismissed' | 'unavailable'> => {
    const promptEvent = deferredPrompt ?? window.__sirajDeferredInstallPrompt
    if (!promptEvent) return 'unavailable'
    try {
      await promptEvent.prompt()
      const choice = await promptEvent.userChoice
      window.__sirajDeferredInstallPrompt = null
      setDeferredPrompt(null)
      if (choice.outcome === 'accepted') {
        setIsInstalled(true)
        return 'accepted'
      }
      return 'dismissed'
    } catch {
      window.__sirajDeferredInstallPrompt = null
      setDeferredPrompt(null)
      return 'unavailable'
    }
  }

  const hasNativePrompt = Boolean(
    deferredPrompt ||
      (typeof window !== 'undefined' && window.__sirajDeferredInstallPrompt)
  )

  // Show install button ONLY when native 1-click install is ready (Desktop/Android) or on iOS Safari
  const canShowInstall = !isInstalled && (hasNativePrompt || isIos)

  return {
    canShowInstall,
    hasNativePrompt,
    isIos,
    isDesktop,
    isInstalled,
    triggerInstall,
  }
}

interface PwaInstallBannerProps {
  hasNativePrompt: boolean
  isIos: boolean
  isDesktop?: boolean
  isInstalled: boolean
  onTriggerNative: () => Promise<'accepted' | 'dismissed' | 'unavailable'>
  showIosModal: boolean
  onOpenIosModal: () => void
  onCloseIosModal: () => void
}

export function PwaInstallBanner({
  hasNativePrompt,
  isIos,
  isDesktop = false,
  isInstalled,
  onTriggerNative,
  showIosModal,
  onOpenIosModal,
  onCloseIosModal,
}: PwaInstallBannerProps) {
  const [dismissed, setDismissed] = useState(false)

  if (isInstalled || dismissed || (!hasNativePrompt && !isIos)) {
    return showIosModal ? (
      <InstallGuideModal
        isIos={isIos}
        isDesktop={isDesktop}
        onClose={onCloseIosModal}
      />
    ) : null
  }

  return (
    <>
      <div className="bg-[#35482A] text-[#F6F1E3] rounded-[18px] p-4 border border-[#5E7040] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-white/10 flex items-center justify-center shrink-0">
            {isDesktop ? (
              <Monitor className="w-6 h-6 text-[#F2BE82]" />
            ) : (
              <Smartphone className="w-6 h-6 text-[#F2BE82]" />
            )}
          </div>
          <div>
            <p className="font-bold text-[15px]">
              {isDesktop
                ? 'تثبيت تطبيق «سراج» على جهاز الكمبيوتر'
                : 'تثبيت تطبيق «سراج» على الشاشة الرئيسية'}
            </p>
            <p className="text-[13px] text-[#EADFC4] mt-0.5">
              {isIos
                ? 'للوصول السريع لدروسك وتلاواتك من شاشة الآيفون مثل التطبيقات الأصلية'
                : isDesktop
                  ? 'ثبّت منصة سراج كتطبيق مستقل على جهازك بضغطة واحدة للوصول السريع'
                  : 'ثبّت المنصة على جهازك بضغطة واحدة لفتحها مباشرة من الشاشة الرئيسية'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
          <button
            type="button"
            onClick={async () => {
              const result = await onTriggerNative()
              if (result === 'unavailable') {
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
        <InstallGuideModal
          isIos={isIos}
          isDesktop={isDesktop}
          onClose={onCloseIosModal}
        />
      )}
    </>
  )
}

export function InstallGuideModal({
  isIos,
  isDesktop = false,
  onClose,
}: {
  isIos: boolean
  isDesktop?: boolean
  onClose: () => void
}) {
  return (
    <div
      className="fixed inset-0 z-50 bg-[#35482A]/45 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="تثبيت تطبيق سراج"
    >
      <div
        className="bg-[#FFFDF6] rounded-[24px] max-w-md w-full p-5 sm:p-6 space-y-5 border border-[#EADFC4] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-display text-lg sm:text-xl font-bold text-[#5A2A12]">
            {isIos
              ? 'تثبيت «سراج» على آيفون وآيباد'
              : isDesktop
                ? 'تثبيت «سراج» على الكمبيوتر'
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
        ) : isDesktop ? (
          <ol className="space-y-3 text-[14px] text-[#35482A]">
            <li className="flex items-start gap-3 p-3.5 rounded-[16px] bg-[#F6F1E3] border border-[#EADFC4]">
              <Download className="w-5 h-5 text-[#5A2A12] shrink-0 mt-0.5" />
              <span>
                ١. اضغط على <strong>أيقونة التثبيت</strong> الموجودة في شريط عنوان
                المتصفح بالأعلى (Chrome أو Edge) ثم اضغط <strong>تثبيت</strong>.
              </span>
            </li>
            <li className="flex items-start gap-3 p-3.5 rounded-[16px] bg-[#F6F1E3] border border-[#EADFC4]">
              <MoreVertical className="w-5 h-5 text-[#35482A] shrink-0 mt-0.5" />
              <span>
                ٢. أو افتح قائمة المتصفح (<strong>⋮</strong>) ←{' '}
                <strong>حفظ ومشاركة / التطبيقات</strong> ←{' '}
                <strong>تثبيت «سراج»</strong>.
              </span>
            </li>
            <li className="flex items-start gap-3 p-3 rounded-[16px] bg-[#EADFC4]/45 border border-[#EADFC4] text-[13px] text-[#5E7040]">
              <CheckCircle2 className="w-4 h-4 text-[#35482A] shrink-0 mt-0.5" />
              <span>
                إذا كان التطبيق مثبّتاً بالفعل على جهازك، يمكنك فتحه مباشرةً من
                قائمة ابدأ أو سطح المكتب.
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
