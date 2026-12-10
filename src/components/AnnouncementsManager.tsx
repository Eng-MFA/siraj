import { useCallback, useEffect, useState, type FormEvent } from 'react'
import {
  Clock,
  Eye,
  EyeOff,
  Loader2,
  Megaphone,
  Plus,
  Trash2,
} from 'lucide-react'
import { supabase } from '../lib/supabase'
import type { Announcement, AnnouncementType, Profile } from '../types/database'
import { formatArabicDate } from '../utils/formatters'
import { useToast } from './ToastProvider'

interface AnnouncementsManagerProps {
  currentUser: Profile
  onChanged?: () => void
}

type DurationPreset = 'manual' | '24h' | '48h' | '3d' | '7d'

function computeExpiresAt(preset: DurationPreset): string | null {
  if (preset === 'manual') return null
  const hoursMap: Record<Exclude<DurationPreset, 'manual'>, number> = {
    '24h': 24,
    '48h': 48,
    '3d': 72,
    '7d': 168,
  }
  const target = new Date(Date.now() + hoursMap[preset] * 3600 * 1000)
  return target.toISOString()
}

export function AnnouncementsManager({
  currentUser,
  onChanged,
}: AnnouncementsManagerProps) {
  const { showToast } = useToast()
  const [announcements, setAnnouncements] = useState<Announcement[]>([])
  const [nowTs, setNowTs] = useState(() => Date.now())
  const [isLoading, setIsLoading] = useState(true)
  const [isSubmitting, setIsSubmitting] = useState(false)

  const [title, setTitle] = useState('')
  const [message, setMessage] = useState('')
  const [type, setType] = useState<AnnouncementType>('urgent')
  const [durationPreset, setDurationPreset] = useState<DurationPreset>('48h')

  const fetchAll = useCallback(async () => {
    if (!supabase) return
    setIsLoading(true)
    const { data, error } = await supabase
      .from('announcements')
      .select(
        'id, author_id, title, message, type, is_active, expires_at, created_at, author:profiles!author_id(id, full_name, role)'
      )
      .order('created_at', { ascending: false })

    if (!error && data) {
      setAnnouncements(data as unknown as Announcement[])
      setNowTs(Date.now())
    }
    setIsLoading(false)
  }, [])

  useEffect(() => {
    void fetchAll()
  }, [fetchAll])

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault()
    if (!supabase) return
    if (!title.trim() || !message.trim()) {
      showToast('يرجى كتابة عنوان التنويه ونص الرسالة', 'warning')
      return
    }

    setIsSubmitting(true)
    try {
      const expiresAt = computeExpiresAt(durationPreset)
      const { error } = await supabase.from('announcements').insert({
        author_id: currentUser.id,
        title: title.trim(),
        message: message.trim(),
        type,
        is_active: true,
        expires_at: expiresAt,
      })

      if (error) {
        showToast(`تعذر نشر الإعلان: ${error.message}`, 'error')
        return
      }

      setTitle('')
      setMessage('')
      showToast('تم نشر التنويه لجميع الطلاب بنجاح', 'success')
      await fetchAll()
      onChanged?.()
    } finally {
      setIsSubmitting(false)
    }
  }

  const toggleActive = async (item: Announcement) => {
    if (!supabase) return
    const { error } = await supabase
      .from('announcements')
      .update({ is_active: !item.is_active })
      .eq('id', item.id)

    if (error) {
      showToast('تعذر تحديث حالة التنويه', 'error')
      return
    }

    showToast(
      !item.is_active ? 'تم إعادة إظهار التنويه للطلاب' : 'تم إخفاء التنويه الآن',
      'success'
    )
    await fetchAll()
    onChanged?.()
  }

  const handleDelete = async (id: string) => {
    if (!supabase) return
    const { error } = await supabase.from('announcements').delete().eq('id', id)
    if (error) {
      showToast('تعذر حذف التنويه', 'error')
      return
    }
    showToast('تم حذف التنويه نهائياً', 'info')
    await fetchAll()
    onChanged?.()
  }

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-3xl border border-slate-200 shadow-xs p-5 sm:p-6 space-y-5">
        <div className="flex items-center gap-3 border-b border-slate-100 pb-4">
          <div className="w-10 h-10 rounded-xl bg-amber-50 text-[#C59B27] flex items-center justify-center">
            <Megaphone className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-[#1E293B]">
              نشر إعلان أو تنويه للطلاب
            </h2>
            <p className="text-xs text-slate-500">
              يظهر التنويه أعلى صفحة الدروس ولوحة الطالب طوال المدة المحددة
            </p>
          </div>
        </div>

        <form onSubmit={(e) => void handleCreate(e)} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-slate-700">
                عنوان التنويه
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="مثال: تنويه هام من الشيخ بخصوص مواعيد المراجعة"
                className="w-full px-4 py-2.5 min-h-[44px] rounded-xl border border-slate-300 focus:border-[#0F5132] focus:ring-2 focus:ring-[#0F5132]/20 outline-none text-sm"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-slate-700">
                  نوع التنويه
                </label>
                <select
                  value={type}
                  onChange={(e) => setType(e.target.value as AnnouncementType)}
                  className="w-full px-3 py-2.5 min-h-[44px] rounded-xl border border-slate-300 bg-white focus:border-[#0F5132] outline-none text-sm"
                >
                  <option value="urgent">عاجل / اعتذار (ذهبي)</option>
                  <option value="info">تنبيه عام (أخضر)</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-slate-700">
                  مدة الظهور (اختياري)
                </label>
                <select
                  value={durationPreset}
                  onChange={(e) =>
                    setDurationPreset(e.target.value as DurationPreset)
                  }
                  className="w-full px-3 py-2.5 min-h-[44px] rounded-xl border border-slate-300 bg-white focus:border-[#0F5132] outline-none text-sm"
                >
                  <option value="manual">مستمر حتى أقوم بإخفائه يدوياً</option>
                  <option value="24h">24 ساعة</option>
                  <option value="48h">48 ساعة</option>
                  <option value="3d">3 أيام</option>
                  <option value="7d">أسبوع</option>
                </select>
              </div>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-bold text-slate-700">
              نص الرسالة
            </label>
            <textarea
              required
              rows={3}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="اكتب تفاصيل التنويه أو الاعتذار للطلاب..."
              className="w-full px-4 py-3 rounded-xl border border-slate-300 focus:border-[#0F5132] focus:ring-2 focus:ring-[#0F5132]/20 outline-none text-sm resize-y"
            />
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={isSubmitting}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 min-h-[44px] rounded-xl bg-[#0F5132] text-white font-bold text-sm hover:bg-[#145A32] disabled:opacity-60 transition-colors"
            >
              {isSubmitting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Plus className="w-4 h-4" />
              )}
              نشر التنويه الآن
            </button>
          </div>
        </form>
      </div>

      {/* Existing announcements list */}
      <div className="bg-white rounded-3xl border border-slate-200 shadow-xs p-5 sm:p-6 space-y-4">
        <h3 className="text-base font-bold text-[#1E293B]">
          سجل الإعلانات والتنويهات ({announcements.length})
        </h3>

        {isLoading ? (
          <div className="space-y-3">
            {[1, 2].map((n) => (
              <div key={n} className="h-24 rounded-2xl bg-slate-100 animate-pulse" />
            ))}
          </div>
        ) : announcements.length === 0 ? (
          <p className="text-sm text-slate-500 py-6 text-center bg-[#FAF8F5] rounded-2xl">
            لا توجد إعلانات مسجلة حتى الآن.
          </p>
        ) : (
          <div className="space-y-3">
            {announcements.map((item) => {
              const isExpired =
                item.expires_at !== null &&
                new Date(item.expires_at).getTime() <= nowTs
              const visibleNow = item.is_active && !isExpired

              return (
                <div
                  key={item.id}
                  className={`p-4 rounded-2xl border transition-all ${
                    visibleNow
                      ? 'border-[#C59B27]/50 bg-[#FAF8F5]'
                      : 'border-slate-200 bg-slate-50/70 opacity-80'
                  }`}
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold text-sm text-[#1E293B]">
                          {item.title}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                            visibleNow
                              ? 'bg-emerald-100 text-[#0F5132]'
                              : isExpired
                                ? 'bg-slate-200 text-slate-700'
                                : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {visibleNow
                            ? 'ظاهر للطلاب حالياً'
                            : isExpired
                              ? 'منتهي الصلاحية'
                              : 'مخفي يدوياً'}
                        </span>
                      </div>
                      <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                        {item.message}
                      </p>
                      <div className="flex items-center gap-3 flex-wrap text-[11px] text-slate-500 pt-1">
                        <span>بواسطة: {item.author?.full_name || 'الشيخ'}</span>
                        <span>نُشر: {formatArabicDate(item.created_at)}</span>
                        {item.expires_at && (
                          <span className="inline-flex items-center gap-1">
                            <Clock className="w-3 h-3" />
                            ينتهي: {formatArabicDate(item.expires_at)}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => void toggleActive(item)}
                        className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] rounded-xl border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 text-xs font-bold transition-colors"
                      >
                        {item.is_active ? (
                          <>
                            <EyeOff className="w-3.5 h-3.5" />
                            إخفاء الآن
                          </>
                        ) : (
                          <>
                            <Eye className="w-3.5 h-3.5" />
                            إعادة إظهار
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => void handleDelete(item.id)}
                        className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] rounded-xl border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 text-xs font-bold transition-colors"
                        aria-label="حذف الإعلان"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        حذف
                      </button>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
