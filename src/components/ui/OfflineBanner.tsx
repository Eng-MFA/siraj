import { useCallback, useEffect, useRef, useState } from 'react'
import { Loader2, RotateCcw, WifiOff } from 'lucide-react'

async function checkRealConnectivity(timeoutMs = 5000): Promise<boolean> {
  if (typeof window === 'undefined' || typeof fetch === 'undefined') {
    return true
  }

  const controller = new AbortController()
  const timeoutId = window.setTimeout(() => controller.abort(), timeoutMs)

  try {
    await fetch(`/manifest.webmanifest?t=${Date.now()}`, {
      method: 'GET',
      cache: 'no-store',
      signal: controller.signal,
    })
    return true
  } catch {
    return false
  } finally {
    window.clearTimeout(timeoutId)
  }
}

export function OfflineBanner() {
  // Never trust navigator.onLine alone — start optimistic and verify with a real request
  const [isOffline, setIsOffline] = useState(false)
  const [isChecking, setIsChecking] = useState(false)
  const mountedRef = useRef(true)

  const verifyConnection = useCallback(async () => {
    setIsChecking(true)
    try {
      const online = await checkRealConnectivity(5000)
      if (mountedRef.current) {
        setIsOffline(!online)
      }
    } catch {
      if (mountedRef.current) {
        setIsOffline(true)
      }
    } finally {
      if (mountedRef.current) {
        setIsChecking(false)
      }
    }
  }, [])

  useEffect(() => {
    mountedRef.current = true

    const handleOnline = () => {
      if (mountedRef.current) {
        setIsOffline(false)
      }
    }

    const handleOffline = () => {
      void verifyConnection()
    }

    // If the browser initially reports offline, verify with a real lightweight fetch first
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      void verifyConnection()
    }

    window.addEventListener('online', handleOnline)
    window.addEventListener('offline', handleOffline)
    return () => {
      mountedRef.current = false
      window.removeEventListener('online', handleOnline)
      window.removeEventListener('offline', handleOffline)
    }
  }, [verifyConnection])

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
        disabled={isChecking}
        onClick={() => void verifyConnection()}
        className="inline-flex items-center justify-center gap-1.5 px-4 py-2 min-h-[44px] rounded-[23px] bg-[#F2BE82] text-[#35482A] text-sm font-bold hover:opacity-95 disabled:opacity-70 shrink-0 cursor-pointer"
      >
        {isChecking ? (
          <Loader2 className="w-4 h-4 animate-spin" />
        ) : (
          <RotateCcw className="w-4 h-4" />
        )}
        {isChecking ? 'جاري الفحص...' : 'إعادة المحاولة'}
      </button>
    </div>
  )
}
