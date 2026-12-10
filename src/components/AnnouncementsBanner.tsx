import { useCallback, useEffect, useState } from 'react'
import { BellRing, Info, Megaphone } from 'lucide-react'
import { supabase } from '../lib/supabase'
import type { Announcement } from '../types/database'
import { formatArabicDate, ROLE_META } from '../utils/formatters'

interface AnnouncementsBannerProps {
  refreshTrigger?: number
}

export function AnnouncementsBanner({ refreshTrigger = 0 }: AnnouncementsBannerProps) {
  const [items, setItems] = useState<Announcement[]>([])

  const fetchActiveAnnouncements = useCallback(async () => {
    if (!supabase) return
    const nowIso = new Date().toISOString()

    const { data, error } = await supabase
      .from('announcements')
      .select(
        'id, author_id, title, message, type, is_active, expires_at, created_at, author:profiles!author_id(id, full_name, role)'
      )
      .eq('is_active', true)
      .or(`expires_at.is.null,expires_at.gt.${nowIso}`)
      .order('created_at', { ascending: false })

    if (!error && data) {
      setItems(data as unknown as Announcement[])
    }
  }, [])

  useEffect(() => {
    void fetchActiveAnnouncements()
  }, [fetchActiveAnnouncements, refreshTrigger])

  if (items.length === 0) return null

  return (
    <div className="space-y-3" aria-label="تنويهات وإعلانات المشايخ">
      {items.map((item) => {
        const isUrgent = item.type === 'urgent'
        const authorRole = item.author?.role
        const roleLabel =
          authorRole && authorRole in ROLE_META
            ? ROLE_META[authorRole].label
            : 'الشيخ'

        return (
          <div
            key={item.id}
            className={`rounded-2xl p-4 sm:p-5 border-2 shadow-xs transition-all ${
              isUrgent
                ? 'bg-gradient-to-l from-amber-50/95 via-[#FAF8F5] to-amber-50/60 border-[#C59B27]'
                : 'bg-gradient-to-l from-emerald-50/90 via-white to-emerald-50/50 border-[#0F5132]/30'
            }`}
          >
            <div className="flex items-start gap-3.5">
              <div
                className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                  isUrgent
                    ? 'bg-[#C59B27]/15 text-[#9A7414]'
                    : 'bg-[#0F5132]/10 text-[#0F5132]'
                }`}
              >
                {isUrgent ? (
                  <Megaphone className="w-5 h-5" />
                ) : (
                  <Info className="w-5 h-5" />
                )}
              </div>

              <div className="flex-1 min-w-0 space-y-1.5">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3
                      className={`font-bold text-sm sm:text-base ${
                        isUrgent ? 'text-amber-950' : 'text-[#0F5132]'
                      }`}
                    >
                      {item.title}
                    </h3>
                    <span
                      className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                        isUrgent
                          ? 'bg-amber-100/80 text-amber-900 border-amber-300'
                          : 'bg-emerald-100/80 text-[#0F5132] border-emerald-200'
                      }`}
                    >
                      <BellRing className="w-3 h-3" />
                      {isUrgent ? 'تنويه هام' : 'تنبيه عام'}
                    </span>
                  </div>

                  <span className="text-[11px] text-slate-500">
                    {formatArabicDate(item.created_at)}
                  </span>
                </div>

                <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-line">
                  {item.message}
                </p>

                {item.author?.full_name && (
                  <p className="text-xs font-semibold text-slate-600 pt-1">
                    — {item.author.full_name} ({roleLabel})
                  </p>
                )}
              </div>
            </div>
          </div>
        )
      })}
    </div>
  )
}
