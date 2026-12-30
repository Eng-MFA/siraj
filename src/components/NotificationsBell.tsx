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

  // Delete single notification or grouped notifications immediately when viewed/clicked
  const handleOpenAndDeleteGroup = async (
    representative: AppNotification,
    idsToDelete: string[]
  ) => {
    const idSet = new Set(idsToDelete)
    setNotifications((prev) => prev.filter((n) => !idSet.has(n.id)))
    for (const id of idsToDelete) knownIdsRef.current.delete(id)
    setOpen(false)
    onNavigateFromNotification?.(representative)

    if (supabase && idsToDelete.length > 0) {
      await supabase.from('notifications').delete().in('id', idsToDelete)
    }
  }

  const handleDeleteAll = async () => {
    if (!supabase || notifications.length === 0) return
    setNotifications([])
    knownIdsRef.current.clear()
    await supabase.from('notifications').delete().eq('recipient_id', userId)
  }

  // Group similar notifications by type (Part 17: e.g. "5 تلاوات جديدة تنتظر التصحيح")
  const groupedItems = (() => {
    const byType = new Map<NotificationType, AppNotification[]>()
    for (const n of notifications) {
      const arr = byType.get(n.type) ?? []
      arr.push(n)
      byType.set(n.type, arr)
    }
    const groups: Array<{
      key: string
      type: NotificationType
      title: string
      message: string
      count: number
      latest: AppNotification
      ids: string[]
    }> = []

    for (const [type, list] of byType.entries()) {
      const latest = list[0]
      if (list.length === 1) {
        groups.push({
          key: latest.id,
          type,
          title: latest.title,
          message: latest.message,
          count: 1,
          latest,
          ids: [latest.id],
        })
      } else {
        const groupedTitle =
          type === 'new_submission'
            ? `${list.length} تلاوات جديدة تنتظر التصحيح`
            : type === 'new_lesson'
              ? `${list.length} دروس أو واجبات جديدة`
              : type === 'submission_reviewed'
                ? `تم تصحيح ${list.length} من واجباتك`
                : `${list.length} طلبات استعادة كلمة مرور`
        groups.push({
          key: `group-${type}`,
          type,
          title: groupedTitle,
          message: `آخرها: ${latest.message}`,
          count: list.length,
          latest,
          ids: list.map((x) => x.id),
        })
      }
    }
    return groups.sort(
      (a, b) =>
        new Date(b.latest.created_at).getTime() -
        new Date(a.latest.created_at).getTime()
    )
  })()

  const count = notifications.length

  return (
    <div className="relative" ref={panelRef}>
      <button
        type="button"
        onClick={() => {
          setOpen((v) => !v)
          void fetchNotifications()
        }}
        className="relative inline-flex items-center justify-center w-11 h-11 min-w-[44px] min-h-[44px] rounded-[22px] border border-[#EADFC4] bg-[#FFFDF6] text-[#35482A] hover:border-[#9AA77C] transition-colors cursor-pointer"
        aria-label="الإشعارات"
      >
        <Bell className="w-5 h-5" />
        {count > 0 && (
          <span className="absolute -top-1 -left-1 min-w-[20px] h-5 px-1 rounded-full bg-[#5A2A12] text-[#F6F1E3] text-[12px] font-bold flex items-center justify-center">
            {count > 99 ? '99+' : count}
          </span>
        )}
      </button>

      {open && (
        <div className="fixed sm:absolute left-4 right-4 sm:right-auto sm:left-0 top-18 sm:top-full sm:mt-2 sm:w-96 bg-[#FFFDF6] rounded-[20px] border border-[#EADFC4] shadow-xl z-50 overflow-hidden">
          <div className="flex items-center justify-between px-4 py-3 border-b border-[#EADFC4] bg-[#F6F1E3]">
            <span className="font-bold text-[14px] text-[#5A2A12]">
              الإشعارات ({count})
            </span>
            {count > 0 && (
              <button
                type="button"
                onClick={() => void handleDeleteAll()}
                className="inline-flex items-center gap-1 text-[13px] font-semibold text-[#5A2A12] hover:underline cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                مسح الكل
              </button>
            )}
          </div>

          {permissionState === 'default' && (
            <div className="px-4 py-2.5 bg-[#F2BE82]/25 border-b border-[#EADFC4] flex items-center justify-between gap-2">
              <span className="text-[13px] font-semibold text-[#35482A]">
                فعّل إشعارات الجهاز لتصلك التنبيهات فوراً
              </span>
              <button
                type="button"
                onClick={() => void requestDevicePermission()}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-[18px] bg-[#35482A] text-[#F6F1E3] text-[13px] font-semibold shrink-0 cursor-pointer"
              >
                <BellRing className="w-3.5 h-3.5 text-[#F2BE82]" />
                تفعيل
              </button>
            </div>
          )}

          <div className="max-h-96 overflow-y-auto divide-y divide-[#EADFC4]/70">
            {groupedItems.length === 0 ? (
              <div className="p-8 text-center text-[14px] text-[#5E7040]">
                لا توجد إشعارات جديدة حالياً.
              </div>
            ) : (
              groupedItems.map((group) => (
                <button
                  key={group.key}
                  type="button"
                  onClick={() =>
                    void handleOpenAndDeleteGroup(group.latest, group.ids)
                  }
                  className="w-full text-right p-3.5 hover:bg-[#F6F1E3] transition-colors flex items-start gap-3 cursor-pointer"
                >
                  <div className="w-9 h-9 rounded-xl bg-[#F6F1E3] border border-[#EADFC4] flex items-center justify-center shrink-0 mt-0.5">
                    {getNotificationIcon(group.type)}
                  </div>
                  <div className="flex-1 min-w-0 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-[14px] text-[#35482A] truncate">
                        {group.title}
                      </span>
                      {group.count > 1 ? (
                        <span className="px-2 py-0.5 rounded-full bg-[#35482A] text-[#F6F1E3] text-[12px] font-bold shrink-0">
                          {group.count}
                        </span>
                      ) : (
                        <span className="w-2 h-2 rounded-full bg-[#5E7040] shrink-0" />
                      )}
                    </div>
                    <p className="text-[13px] text-[#5E7040] leading-relaxed line-clamp-2">
                      {group.message}
                    </p>
                    <p className="text-[13px] text-[#5E7040]/80">
                      {formatArabicDate(group.latest.created_at)}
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
