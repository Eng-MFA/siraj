import { useEffect, useState } from 'react'
import { RotateCcw, WifiOff } from 'lucide-react'

export function OfflineBanner() {
  const [isOffline, setIsOffline] = useState(() =>
    typeof navigator !== 'undefined' ? !navigator.onLine : false
  )

  useEffect(() => {
    const handleOnline = () => setIsOffline(false)
    const handleOffline = () => setIsOffline(true)
    window.addEventListener('online', handleOnline)
    window.addEventListener('offline', handleOffline)
    return () => {
      window.removeEventListener('online', handleOnline)
      window.removeEventListener('offline', handleOffline)
    }
  }, [])

  if (!isOffline) return null

  return (
    <div
      role="alert"
      className="rounded-[18px] bg-[#5A2A12] text-[#F6F1E3] px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs"
    >
      <div className="flex items-center gap-2.5 text-sm font-semibold">
        <WifiOff className="w-5 h-5 text-[#F2BE82] shrink-0" />
        <span>
          لا يوجد اتصال بالإنترنت حالياً. تم إيقاف الإرسال مؤقتاً لحماية بياناتك،
          تحقق من الاتصال ثم أعد المحاولة.
        </span>
      </div>
      <button
        type="button"
        onClick={() => window.location.reload()}
        className="inline-flex items-center justify-center gap-1.5 px-4 py-2 min-h-[44px] rounded-[23px] bg-[#F2BE82] text-[#35482A] text-sm font-bold hover:opacity-95 shrink-0 cursor-pointer"
      >
        <RotateCcw className="w-4 h-4" />
        إعادة المحاولة
      </button>
    </div>
  )
}
