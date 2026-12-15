import { useCallback, useEffect, useRef, useState } from 'react'
import {
  Bell,
  BellRing,
  BookOpen,
  KeyRound,
  Mic,
  Sparkles,
  Trash2,
} from 'lucide-react'
import { supabase } from '../lib/supabase'
import type { AppNotification, NotificationType } from '../types/database'
import { formatArabicDate } from '../utils/formatters'

interface NotificationsBellProps {
  userId: string
  onNavigateFromNotification?: (notification: AppNotification) => void
}

function getNotificationIcon(type: NotificationType) {
  switch (type) {
    case 'new_lesson':
      return <BookOpen className="w-4 h-4 text-[#0F5132]" />
    case 'new_submission':
      return <Mic className="w-4 h-4 text-sky-700" />
    case 'password_reset':
      return <KeyRound className="w-4 h-4 text-rose-700" />
    case 'submission_reviewed':
    default:
      return <Sparkles className="w-4 h-4 text-[#C59B27]" />
  }
}

async function triggerDeviceNotification(title: string, body: string) {
  if (typeof window === 'undefined' || !('Notification' in window)) return
  if (Notification.permission !== 'granted') return

  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.ready
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(title, {
          body,
          icon: '/pwa-192x192.png',
          badge: '/pwa-192x192.png',
          dir: 'rtl',
          lang: 'ar',
        })
        return
      }
    }
    new Notification(title, {
      body,
      icon: '/pwa-192x192.png',
      dir: 'rtl',
      lang: 'ar',
    })
  } catch {
    // Fallback ignored if OS blocks notification
  }
}

export function NotificationsBell({
  userId,
  onNavigateFromNotification,
}: NotificationsBellProps) {
  const [open, setOpen] = useState(false)
  const [notifications, setNotifications] = useState<AppNotification[]>([])
  const [permissionState, setPermissionState] = useState<
    NotificationPermission | 'unsupported'
  >(() => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      return 'unsupported'
    }
    return Notification.permission
  })

  const panelRef = useRef<HTMLDivElement | null>(null)
  const knownIdsRef = useRef<Set<string>>(new Set())
  const initializedRef = useRef(false)

  const fetchNotifications = useCallback(async () => {
    if (!supabase) return
    const { data, error } = await supabase
      .from('notifications')
      .select('*')
      .eq('recipient_id', userId)
      .order('created_at', { ascending: false })
      .limit(30)

    if (!error && data) {
      const list = data as AppNotification[]
      if (initializedRef.current) {
        for (const item of list) {
          if (!knownIdsRef.current.has(item.id)) {
            void triggerDeviceNotification(item.title, item.message)
          }
        }
      }
      knownIdsRef.current = new Set(list.map((n) => n.id))
      initializedRef.current = true
      setNotifications(list)
    }
  }, [userId])

  useEffect(() => {
    void fetchNotifications()
  }, [fetchNotifications])

  // Real-time subscription + 25s fallback poll
  useEffect(() => {
    if (!supabase) return
    const channel = supabase
      .channel(`notifications-${userId}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'notifications',
          filter: `recipient_id=eq.${userId}`,
        },
        (payload) => {
          const incoming = payload.new as AppNotification | undefined
          if (incoming && !knownIdsRef.current.has(incoming.id)) {
            knownIdsRef.current.add(incoming.id)
            void triggerDeviceNotification(incoming.title, incoming.message)
          }
          void fetchNotifications()
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'DELETE',
          schema: 'public',
          table: 'notifications',
          filter: `recipient_id=eq.${userId}`,
        },
        () => {
          void fetchNotifications()
        }
      )
      .subscribe()

    const interval = window.setInterval(() => {
      void fetchNotifications()
    }, 25000)

    return () => {
      window.clearInterval(interval)
      void supabase?.removeChannel(channel)
    }
  }, [userId, fetchNotifications])

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) {
        setOpen(false)
      }
    }
    if (open) {
      document.addEventListener('mousedown', handleClickOutside)
    }
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [open])

  const requestDevicePermission = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) return
    const res = await Notification.requestPermission()
    setPermissionState(res)
    if (res === 'granted') {
      void triggerDeviceNotification(
        'تم تفعيل إشعارات سراج',
        'ستصلك تنبيهات الدروس والتصحيحات الجديدة مباشرة على جهازك.'
      )
    }
  }

  // Delete notification immediately when viewed/clicked
  const handleOpenAndDelete = async (item: AppNotification) => {
    setNotifications((prev) => prev.filter((n) => n.id !== item.id))
    knownIdsRef.current.delete(item.id)
    setOpen(false)
    onNavigateFromNotification?.(item)

    if (supabase) {
      await supabase.from('notifications').delete().eq('id', item.id)
    }
  }

  const handleDeleteAll = async () => {
    if (!supabase || notifications.length === 0) return
    setNotifications([])
    knownIdsRef.current.clear()
    await supabase.from('notifications').delete().eq('recipient_id', userId)
  }

  const count = notifications.length

  return (
    <div className="relative" ref={panelRef}>
      <button
        type="button"
        onClick={() => {
          setOpen((v) => !v)
          void fetchNotifications()
        }}
        className="relative inline-flex items-center justify-center w-10 h-10 sm:w-11 sm:h-11 rounded-xl border border-slate-200 bg-[#FAF8F5] text-slate-700 hover:border-[#C59B27] hover:text-[#0F5132] transition-colors"
        aria-label="الإشعارات"
      >
        <Bell className="w-5 h-5" />
        {count > 0 && (
          <span className="absolute -top-1.5 -left-1.5 min-w-[20px] h-5 px-1 rounded-full bg-rose-600 text-white text-[10px] font-extrabold flex items-center justify-center shadow-xs">
            {count > 99 ? '99+' : count}
          </span>
        )}
      </button>

      {open && (
        <div className="fixed sm:absolute left-4 right-4 sm:right-auto sm:left-0 top-18 sm:top-full sm:mt-2 sm:w-96 bg-white rounded-2xl border border-slate-200 shadow-2xl z-50 overflow-hidden">
          <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100 bg-[#FAF8F5]">
            <span className="font-bold text-sm text-[#1E293B]">
              الإشعارات ({count})
            </span>
            {count > 0 && (
              <button
                type="button"
                onClick={() => void handleDeleteAll()}
                className="inline-flex items-center gap-1 text-xs font-bold text-rose-700 hover:underline"
              >
                <Trash2 className="w-3.5 h-3.5" />
                مسح الكل
              </button>
            )}
          </div>

          {permissionState === 'default' && (
            <div className="px-4 py-2.5 bg-amber-50/90 border-b border-amber-200 flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold text-amber-950">
                فعّل إشعارات الهاتف/الجهاز لتصلك التنبيهات فوراً
              </span>
              <button
                type="button"
                onClick={() => void requestDevicePermission()}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#0F5132] text-white text-[11px] font-bold shrink-0"
              >
                <BellRing className="w-3 h-3 text-[#FDE68A]" />
                تفعيل
              </button>
            </div>
          )}

          <div className="max-h-96 overflow-y-auto divide-y divide-slate-100">
            {notifications.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                لا توجد إشعارات جديدة حالياً.
              </div>
            ) : (
              notifications.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => void handleOpenAndDelete(item)}
                  className="w-full text-right p-3.5 hover:bg-[#FAF8F5] transition-colors flex items-start gap-3 bg-emerald-50/30"
                >
                  <div className="w-8 h-8 rounded-xl bg-white border border-slate-200 flex items-center justify-center shrink-0 mt-0.5">
                    {getNotificationIcon(item.type)}
                  </div>
                  <div className="flex-1 min-w-0 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-xs text-[#1E293B] truncate">
                        {item.title}
                      </span>
                      <span className="w-2 h-2 rounded-full bg-[#0F5132] shrink-0" />
                    </div>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      {item.message}
                    </p>
                    <p className="text-[10px] text-slate-400">
                      {formatArabicDate(item.created_at)} • اضغط للفتح والحذف
                    </p>
                  </div>
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  )
}
