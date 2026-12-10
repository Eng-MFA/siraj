import { useCallback, useEffect, useRef, useState } from 'react'
import {
  Bell,
  BookOpen,
  CheckCheck,
  KeyRound,
  Mic,
  Sparkles,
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

export function NotificationsBell({
  userId,
  onNavigateFromNotification,
}: NotificationsBellProps) {
  const [open, setOpen] = useState(false)
  const [notifications, setNotifications] = useState<AppNotification[]>([])
  const panelRef = useRef<HTMLDivElement | null>(null)

  const fetchNotifications = useCallback(async () => {
    if (!supabase) return
    const { data, error } = await supabase
      .from('notifications')
      .select('*')
      .eq('recipient_id', userId)
      .order('created_at', { ascending: false })
      .limit(30)

    if (!error && data) {
      setNotifications(data as AppNotification[])
    }
  }, [userId])

  useEffect(() => {
    void fetchNotifications()
  }, [fetchNotifications])

  // Real-time subscription + lightweight 30s fallback refresh
  useEffect(() => {
    if (!supabase) return
    const channel = supabase
      .channel(`notifications-${userId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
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
    }, 30000)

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

  const unreadCount = notifications.filter((n) => !n.is_read).length

  const markAsRead = async (item: AppNotification) => {
    if (!supabase) return
    if (!item.is_read) {
      await supabase
        .from('notifications')
        .update({ is_read: true })
        .eq('id', item.id)
      setNotifications((prev) =>
        prev.map((n) => (n.id === item.id ? { ...n, is_read: true } : n))
      )
    }
    setOpen(false)
    onNavigateFromNotification?.(item)
  }

  const markAllRead = async () => {
    if (!supabase || unreadCount === 0) return
    await supabase
      .from('notifications')
      .update({ is_read: true })
      .eq('recipient_id', userId)
      .eq('is_read', false)

    setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })))
  }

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
        {unreadCount > 0 && (
          <span className="absolute -top-1.5 -left-1.5 min-w-[20px] h-5 px-1 rounded-full bg-rose-600 text-white text-[10px] font-extrabold flex items-center justify-center shadow-xs">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="fixed sm:absolute left-4 right-4 sm:right-auto sm:left-0 top-18 sm:top-full sm:mt-2 sm:w-96 bg-white rounded-2xl border border-slate-200 shadow-2xl z-50 overflow-hidden">
          <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100 bg-[#FAF8F5]">
            <span className="font-bold text-sm text-[#1E293B]">
              الإشعارات ({unreadCount} غير مقروء)
            </span>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={() => void markAllRead()}
                className="inline-flex items-center gap-1 text-xs font-bold text-[#0F5132] hover:underline"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                قراءة الكل
              </button>
            )}
          </div>

          <div className="max-h-96 overflow-y-auto divide-y divide-slate-100">
            {notifications.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                لا توجد إشعارات حالياً.
              </div>
            ) : (
              notifications.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => void markAsRead(item)}
                  className={`w-full text-right p-3.5 hover:bg-[#FAF8F5] transition-colors flex items-start gap-3 ${
                    !item.is_read ? 'bg-emerald-50/40' : ''
                  }`}
                >
                  <div className="w-8 h-8 rounded-xl bg-white border border-slate-200 flex items-center justify-center shrink-0 mt-0.5">
                    {getNotificationIcon(item.type)}
                  </div>
                  <div className="flex-1 min-w-0 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-xs text-[#1E293B] truncate">
                        {item.title}
                      </span>
                      {!item.is_read && (
                        <span className="w-2 h-2 rounded-full bg-[#0F5132] shrink-0" />
                      )}
                    </div>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      {item.message}
                    </p>
                    <p className="text-[10px] text-slate-400">
                      {formatArabicDate(item.created_at)}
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
