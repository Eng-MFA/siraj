import { useEffect, useState } from 'react'
import { Download, PlusSquare, Share, Smartphone, X } from 'lucide-react'

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

export function usePwaInstall() {
  const [deferredPrompt, setDeferredPrompt] =
    useState<BeforeInstallPromptEvent | null>(null)
  const [isInstalled, setIsInstalled] = useState(() => {
    if (typeof window === 'undefined') return false
    return (
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as Navigator & { standalone?: boolean }).standalone === true
    )
  })
  const [isIos] = useState(() => {
    if (typeof window === 'undefined') return false
    const standalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as Navigator & { standalone?: boolean }).standalone === true
    const ua = window.navigator.userAgent.toLowerCase()
    return /iphone|ipad|ipod/.test(ua) && !standalone
  })

  useEffect(() => {
    const handleBeforeInstall = (e: Event) => {
      e.preventDefault()
      setDeferredPrompt(e as BeforeInstallPromptEvent)
    }

    const handleInstalled = () => {
      setIsInstalled(true)
      setDeferredPrompt(null)
    }

    window.addEventListener('beforeinstallprompt', handleBeforeInstall)
    window.addEventListener('appinstalled', handleInstalled)

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall)
      window.removeEventListener('appinstalled', handleInstalled)
    }
  }, [])

  const triggerInstall = async () => {
    if (!deferredPrompt) return false
    await deferredPrompt.prompt()
    const choice = await deferredPrompt.userChoice
    if (choice.outcome === 'accepted') {
      setDeferredPrompt(null)
      return true
    }
    return false
  }

  const canShowInstall = !isInstalled && (Boolean(deferredPrompt) || isIos)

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
    return showIosModal ? <IosInstallModal onClose={onCloseIosModal} /> : null
  }

  return (
    <>
      <div className="bg-gradient-to-l from-[#0F5132] to-[#145A32] text-white rounded-2xl p-4 shadow-md border border-[#C59B27]/40 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
            <Smartphone className="w-6 h-6 text-[#FDE68A]" />
          </div>
          <div>
            <p className="font-bold text-sm sm:text-base">
              تثبيت تطبيق «سراج» على الشاشة الرئيسية
            </p>
            <p className="text-xs text-emerald-100 mt-0.5">
              {isIos
                ? 'للوصول السريع لتلاواتك ودروسك من شاشة الآيفون مثل التطبيقات الأصلية'
                : 'احصل على تجربة كاملة وسريعة بضغطة واحدة بدون الحاجة لمتصفح'}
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
            className="flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] rounded-xl bg-[#D4AF37] text-[#1E293B] font-bold text-xs sm:text-sm hover:bg-[#e3c04b] transition-colors flex-1 sm:flex-initial"
          >
            <Download className="w-4 h-4" />
            تثبيت التطبيق على الشاشة الرئيسية
          </button>
          <button
            type="button"
            onClick={() => setDismissed(true)}
            className="p-2.5 min-h-[44px] min-w-[44px] rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center transition-colors"
            aria-label="إخفاء التثبيت"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {showIosModal && <IosInstallModal onClose={onCloseIosModal} />}
    </>
  )
}

export function IosInstallModal({ onClose }: { onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white rounded-3xl max-w-md w-full p-6 space-y-5 border border-[#C59B27]/40 shadow-2xl">
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-bold text-[#0F5132]">
            تثبيت «سراج» على آيفون وآيباد (Safari)
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl hover:bg-slate-100 text-slate-500 min-h-[44px] min-w-[44px] flex items-center justify-center"
            aria-label="إغلاق"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <ol className="space-y-3 text-sm text-slate-700">
          <li className="flex items-start gap-3 p-3 rounded-2xl bg-[#FAF8F5]">
            <Share className="w-5 h-5 text-[#0F5132] shrink-0 mt-0.5" />
            <span>
              ١. اضغط على زر <strong>المشاركة (Share)</strong> في شريط متصفح Safari
              بالأسفل.
            </span>
          </li>
          <li className="flex items-start gap-3 p-3 rounded-2xl bg-[#FAF8F5]">
            <PlusSquare className="w-5 h-5 text-[#0F5132] shrink-0 mt-0.5" />
            <span>
              ٢. مرّر للأسفل واختر{' '}
              <strong>إضافة إلى الصفحة الرئيسية (Add to Home Screen)</strong> ثم اضغط{' '}
              <strong>إضافة (Add)</strong>.
            </span>
          </li>
        </ol>

        <button
          type="button"
          onClick={onClose}
          className="w-full py-3 min-h-[44px] rounded-xl bg-[#0F5132] text-white font-bold hover:bg-[#145A32] transition-colors"
        >
          فهمت، شكراً
        </button>
      </div>
    </div>
  )
}
