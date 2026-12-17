import { useCallback, useEffect, useState, type FormEvent } from 'react'
import {
  Clock,
  Edit3,
  Eye,
  EyeOff,
  Link2,
  Loader2,
  Palette,
  Plus,
  Sparkles,
  Trash2,
} from 'lucide-react'
import { supabase } from '../lib/supabase'
import type { PlatformAlert, PlatformAlertLink } from '../types/database'
import { formatArabicDate } from '../utils/formatters'
import { PlatformAlertCard } from './PlatformAlertBanner'
import { useToast } from './ToastProvider'

interface PlatformAlertsManagerProps {
  onChanged?: () => void
}

type DurationPreset =
  | 'manual'
  | '1h'
  | '6h'
  | '12h'
  | '24h'
  | '48h'
  | '3d'
  | '7d'
  | 'custom'

const COLOR_PRESETS = [
  {
    name: 'زمردي سراج (افتراضي)',
    bg: '#0F5132',
    text: '#FAF8F5',
    accent: '#D4AF37',
  },
  {
    name: 'ذهبي دافئ',
    bg: '#FFFBEB',
    text: '#451A03',
    accent: '#C59B27',
  },
  {
    name: 'كحلي رسمي',
    bg: '#0F172A',
    text: '#F8FAFC',
    accent: '#38BDF8',
  },
  {
    name: 'أبيض كلاسيكي',
    bg: '#FFFFFF',
    text: '#1E293B',
    accent: '#0F5132',
  },
  {
    name: 'تنبيه عاجل',
    bg: '#7F1D1D',
    text: '#FEF2F2',
    accent: '#FBBF24',
  },
] as const

function computeExpiresAt(
  preset: DurationPreset,
  customDateTime: string
): string | null {
  if (preset === 'manual') return null
  if (preset === 'custom') {
    if (!customDateTime) return null
    const parsed = new Date(customDateTime)
    return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString()
  }
  const hoursMap: Record<
    Exclude<DurationPreset, 'manual' | 'custom'>,
    number
  > = {
    '1h': 1,
    '6h': 6,
    '12h': 12,
    '24h': 24,
    '48h': 48,
    '3d': 72,
    '7d': 168,
  }
  return new Date(Date.now() + hoursMap[preset] * 3600 * 1000).toISOString()
}

export function PlatformAlertsManager({
  onChanged,
}: PlatformAlertsManagerProps) {
  const { showToast } = useToast()
  const [alerts, setAlerts] = useState<PlatformAlert[]>([])
  const [nowTs, setNowTs] = useState(() => Date.now())
  const [isLoading, setIsLoading] = useState(true)
  const [isSaving, setIsSaving] = useState(false)

  const [editingId, setEditingId] = useState<string | null>(null)
  const [title, setTitle] = useState('')
  const [message, setMessage] = useState('')
  const [bgColor, setBgColor] = useState('#0F5132')
  const [textColor, setTextColor] = useState('#FAF8F5')
  const [accentColor, setAccentColor] = useState('#D4AF37')
  const [durationPreset, setDurationPreset] =
    useState<DurationPreset>('manual')
  const [customExpiresAt, setCustomExpiresAt] = useState('')

  const [links, setLinks] = useState<PlatformAlertLink[]>([])
  const [linkLabel, setLinkLabel] = useState('')
  const [linkUrl, setLinkUrl] = useState('')

  const fetchAll = useCallback(async () => {
    if (!supabase) return
    setIsLoading(true)
    const { data, error } = await supabase
      .from('platform_alerts')
      .select('*')
      .order('created_at', { ascending: false })

    if (!error && data) {
      setAlerts(data as PlatformAlert[])
      setNowTs(Date.now())
    }
    setIsLoading(false)
  }, [])

  useEffect(() => {
    void fetchAll()
  }, [fetchAll])

  const resetForm = () => {
    setEditingId(null)
    setTitle('')
    setMessage('')
    setBgColor('#0F5132')
    setTextColor('#FAF8F5')
    setAccentColor('#D4AF37')
    setDurationPreset('manual')
    setCustomExpiresAt('')
    setLinks([])
    setLinkLabel('')
    setLinkUrl('')
  }

  const startEdit = (item: PlatformAlert) => {
    setEditingId(item.id)
    setTitle(item.title)
    setMessage(item.message)
    setBgColor(item.bg_color || '#0F5132')
    setTextColor(item.text_color || '#FAF8F5')
    setAccentColor(item.accent_color || '#D4AF37')
    setLinks(item.links ?? [])
    if (item.expires_at) {
      setDurationPreset('custom')
      const dt = new Date(item.expires_at)
      const localIso = new Date(dt.getTime() - dt.getTimezoneOffset() * 60000)
        .toISOString()
        .slice(0, 16)
      setCustomExpiresAt(localIso)
    } else {
      setDurationPreset('manual')
      setCustomExpiresAt('')
    }
  }

  const handleAddLink = () => {
    const trimmedLabel = linkLabel.trim()
    const trimmedUrl = linkUrl.trim()
    if (!trimmedLabel || !trimmedUrl) {
      showToast('يرجى إدخال اسم الزر والرابط معاً', 'warning')
      return
    }
    if (!/^https?:\/\//i.test(trimmedUrl)) {
      showToast('الرابط يجب أن يبدأ بـ https:// أو http://', 'warning')
      return
    }
    setLinks((prev) => [
      ...prev,
      {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        label: trimmedLabel,
        url: trimmedUrl,
      },
    ])
    setLinkLabel('')
    setLinkUrl('')
  }

  const handleRemoveLink = (id: string) => {
    setLinks((prev) => prev.filter((l) => l.id !== id))
  }

  const handleSave = async (e: FormEvent) => {
    e.preventDefault()
    if (!supabase) return
    if (!title.trim()) {
      showToast('يرجى إدخال عنوان التنبيه', 'warning')
      return
    }
    if (durationPreset === 'custom' && !customExpiresAt) {
      showToast('يرجى تحديد تاريخ ووقت انتهاء التنبيه', 'warning')
      return
    }

    // Auto-include pending link input if user filled it without clicking "إضافة رابط"
    let finalLinks = links
    if (linkLabel.trim() && /^https?:\/\//i.test(linkUrl.trim())) {
      finalLinks = [
        ...links,
        {
          id: `${Date.now()}-auto`,
          label: linkLabel.trim(),
          url: linkUrl.trim(),
        },
      ]
    }

    setIsSaving(true)
    try {
      const payload = {
        title: title.trim(),
        message: message.trim(),
        bg_color: bgColor,
        text_color: textColor,
        accent_color: accentColor,
        links: finalLinks,
        is_active: true,
        expires_at: computeExpiresAt(durationPreset, customExpiresAt),
      }

      if (editingId) {
        const { error } = await supabase
          .from('platform_alerts')
          .update(payload)
          .eq('id', editingId)
        if (error) {
          showToast(`تعذر تعديل التنبيه: ${error.message}`, 'error')
          return
        }
        showToast('تم تحديث تنبيه المنصة بنجاح', 'success')
      } else {
        const { error } = await supabase.from('platform_alerts').insert(payload)
        if (error) {
          showToast(`تعذر نشر التنبيه: ${error.message}`, 'error')
          return
        }
        showToast('تم نشر تنبيه المنصة الرسمي للجميع بنجاح', 'success')
      }

      resetForm()
      await fetchAll()
      onChanged?.()
    } finally {
      setIsSaving(false)
    }
  }

  const handleToggleActive = async (item: PlatformAlert) => {
    if (!supabase) return
    const { error } = await supabase
      .from('platform_alerts')
      .update({ is_active: !item.is_active })
      .eq('id', item.id)

    if (error) {
      showToast('تعذر تحديث حالة التنبيه', 'error')
      return
    }
    showToast(
      !item.is_active ? 'تم إظهار تنبيه المنصة للجميع' : 'تم إخفاء التنبيه الآن',
      'success'
    )
    await fetchAll()
    onChanged?.()
  }

  const handleDelete = async (id: string) => {
    if (!supabase) return
    const { error } = await supabase
      .from('platform_alerts')
      .delete()
      .eq('id', id)
    if (error) {
      showToast('تعذر حذف التنبيه', 'error')
      return
    }
    if (editingId === id) resetForm()
    showToast('تم حذف التنبيه نهائياً', 'info')
    await fetchAll()
    onChanged?.()
  }

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-3xl border border-slate-200 shadow-xs p-5 sm:p-6 space-y-5">
        <div className="flex items-center justify-between flex-wrap gap-3 border-b border-slate-100 pb-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-50 text-[#0F5132] flex items-center justify-center">
              <Sparkles className="w-5 h-5 text-[#C59B27]" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-[#1E293B]">
                {editingId
                  ? 'تعديل تنبيه المنصة الرسمي'
                  : 'إنشاء تنبيه رسمي باسم «منصة سراج» (للأدمن فقط)'}
              </h2>
              <p className="text-xs text-slate-500">
                يظهر في أعلى المنصة لجميع الزوار والطلاب والمشايخ باسم المنصة دون ذكر اسم أي شخص
              </p>
            </div>
          </div>

          {editingId && (
            <button
              type="button"
              onClick={resetForm}
              className="text-xs font-bold text-rose-700 hover:underline"
            >
              إلغاء التعديل
            </button>
          )}
        </div>

        <form onSubmit={(e) => void handleSave(e)} className="space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-slate-700">
                عنوان التنبيه (في المنتصف) *
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="مثال: أهلاً بكم في الموسم الجديد لمنصة سراج"
                className="w-full px-4 py-2.5 min-h-[44px] rounded-xl border border-slate-300 focus:border-[#0F5132] outline-none text-sm"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-slate-700">
                مدة ظهور التنبيه
              </label>
              <div className="flex flex-col sm:flex-row gap-2">
                <select
                  value={durationPreset}
                  onChange={(e) =>
                    setDurationPreset(e.target.value as DurationPreset)
                  }
                  className="flex-1 px-3 py-2.5 min-h-[44px] rounded-xl border border-slate-300 bg-white focus:border-[#0F5132] outline-none text-sm"
                >
                  <option value="manual">مستمر حتى إخفائه يدوياً</option>
                  <option value="1h">ساعة واحدة</option>
                  <option value="6h">6 ساعات</option>
                  <option value="12h">12 ساعة</option>
                  <option value="24h">24 ساعة</option>
                  <option value="48h">48 ساعة</option>
                  <option value="3d">3 أيام</option>
                  <option value="7d">أسبوع</option>
                  <option value="custom">تاريخ ووقت محدد...</option>
                </select>

                {durationPreset === 'custom' && (
                  <input
                    type="datetime-local"
                    required
                    dir="ltr"
                    value={customExpiresAt}
                    onChange={(e) => setCustomExpiresAt(e.target.value)}
                    className="px-3 py-2.5 min-h-[44px] rounded-xl border border-slate-300 text-xs font-mono"
                  />
                )}
              </div>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-bold text-slate-700">
              التفاصيل (تظهر تحت العنوان في المنتصف)
            </label>
            <textarea
              rows={3}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="اكتب تفاصيل التنبيه أو الإعلان الرسمي للمنصة..."
              className="w-full px-4 py-3 rounded-xl border border-slate-300 focus:border-[#0F5132] outline-none text-sm resize-y"
            />
          </div>

          {/* Color Presets & Custom Color Pickers */}
          <div className="rounded-2xl bg-[#FAF8F5] border border-slate-200 p-4 space-y-3.5">
            <div className="flex items-center gap-2 text-xs font-bold text-[#0F5132]">
              <Palette className="w-4 h-4 text-[#C59B27]" />
              <span>التحكم في الألوان (قوالب جاهزة أو اختيار حر)</span>
            </div>

            <div className="flex flex-wrap gap-2">
              {COLOR_PRESETS.map((preset) => (
                <button
                  key={preset.name}
                  type="button"
                  onClick={() => {
                    setBgColor(preset.bg)
                    setTextColor(preset.text)
                    setAccentColor(preset.accent)
                  }}
                  className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white border border-slate-200 hover:border-[#0F5132] text-xs font-bold shadow-2xs transition-colors"
                >
                  <span
                    style={{
                      backgroundColor: preset.bg,
                      borderColor: preset.accent,
                    }}
                    className="w-4 h-4 rounded-full border-2 shrink-0"
                  />
                  <span>{preset.name}</span>
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
              <label className="flex items-center justify-between gap-2 bg-white px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold cursor-pointer">
                <span>لون الخلفية</span>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-[11px] text-slate-500" dir="ltr">
                    {bgColor}
                  </span>
                  <input
                    type="color"
                    value={bgColor}
                    onChange={(e) => setBgColor(e.target.value)}
                    className="w-8 h-8 rounded cursor-pointer border-0 bg-transparent"
                  />
                </div>
              </label>

              <label className="flex items-center justify-between gap-2 bg-white px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold cursor-pointer">
                <span>لون النص</span>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-[11px] text-slate-500" dir="ltr">
                    {textColor}
                  </span>
                  <input
                    type="color"
                    value={textColor}
                    onChange={(e) => setTextColor(e.target.value)}
                    className="w-8 h-8 rounded cursor-pointer border-0 bg-transparent"
                  />
                </div>
              </label>

              <label className="flex items-center justify-between gap-2 bg-white px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold cursor-pointer">
                <span>لون الإطار والأزرار</span>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-[11px] text-slate-500" dir="ltr">
                    {accentColor}
                  </span>
                  <input
                    type="color"
                    value={accentColor}
                    onChange={(e) => setAccentColor(e.target.value)}
                    className="w-8 h-8 rounded cursor-pointer border-0 bg-transparent"
                  />
                </div>
              </label>
            </div>
          </div>

          {/* Optional Action Links / Buttons */}
          <div className="rounded-2xl bg-[#FAF8F5] border border-slate-200 p-4 space-y-3">
            <div className="flex items-center gap-2 text-xs font-bold text-[#0F5132]">
              <Link2 className="w-4 h-4 text-[#C59B27]" />
              <span>إضافة روابط أو أزرار للتنبيه (اختياري)</span>
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={linkLabel}
                onChange={(e) => setLinkLabel(e.target.value)}
                placeholder="نص الزر (مثال: انضم لقناة التليجرام)"
                className="sm:w-1/3 px-3.5 py-2 min-h-[42px] rounded-xl border border-slate-300 bg-white text-xs"
              />
              <input
                type="url"
                dir="ltr"
                value={linkUrl}
                onChange={(e) => setLinkUrl(e.target.value)}
                placeholder="https://..."
                className="flex-1 px-3.5 py-2 min-h-[42px] rounded-xl border border-slate-300 bg-white text-xs text-right"
              />
              <button
                type="button"
                onClick={handleAddLink}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 min-h-[42px] rounded-xl bg-[#0F5132] text-white text-xs font-bold hover:bg-[#145A32] shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                إضافة رابط
              </button>
            </div>

            {links.length > 0 && (
              <div className="flex flex-wrap gap-2 pt-1">
                {links.map((l) => (
                  <div
                    key={l.id}
                    className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white border border-slate-200 text-xs"
                  >
                    <span className="font-bold text-[#1E293B]">{l.label}</span>
                    <span className="text-slate-400 font-mono truncate max-w-[160px]" dir="ltr">
                      {l.url}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleRemoveLink(l.id)}
                      className="text-rose-600 hover:text-rose-800"
                      aria-label="حذف الرابط"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Live Preview */}
          <div className="space-y-2">
            <p className="text-xs font-bold text-slate-600">
              معاينة حية لشكل التنبيه كما سيظهر للجميع:
            </p>
            <PlatformAlertCard
              title={title.trim() || 'عنوان التنبيه يظهر هنا في المنتصف'}
              message={
                message.trim() ||
                'تفاصيل التنبيه تظهر هنا تحت العنوان بشكل واضح ومنسق لجميع مستخدمي منصة سراج.'
              }
              bgColor={bgColor}
              textColor={textColor}
              accentColor={accentColor}
              links={
                linkLabel.trim() && /^https?:\/\//i.test(linkUrl.trim())
                  ? [
                      ...links,
                      {
                        id: 'preview-pending',
                        label: linkLabel.trim(),
                        url: linkUrl.trim(),
                      },
                    ]
                  : links
              }
            />
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={isSaving}
              className="inline-flex items-center justify-center gap-2 px-6 py-3 min-h-[46px] rounded-xl bg-[#0F5132] text-white font-bold text-sm hover:bg-[#145A32] disabled:opacity-60 transition-colors shadow-xs"
            >
              {isSaving ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Sparkles className="w-4 h-4 text-[#FDE68A]" />
              )}
              {editingId ? 'حفظ تعديلات التنبيه' : 'نشر تنبيه المنصة الآن'}
            </button>
          </div>
        </form>
      </div>

      {/* Saved Platform Alerts List */}
      <div className="bg-white rounded-3xl border border-slate-200 shadow-xs p-5 sm:p-6 space-y-4">
        <h3 className="text-base font-bold text-[#1E293B]">
          تنبيهات المنصة المحفوظة ({alerts.length})
        </h3>

        {isLoading ? (
          <div className="space-y-3">
            {[1, 2].map((n) => (
              <div key={n} className="h-24 rounded-2xl bg-slate-100 animate-pulse" />
            ))}
          </div>
        ) : alerts.length === 0 ? (
          <p className="text-sm text-slate-500 py-6 text-center bg-[#FAF8F5] rounded-2xl">
            لا توجد تنبيهات رسمية للمنصة حالياً.
          </p>
        ) : (
          <div className="space-y-3">
            {alerts.map((item) => {
              const isExpired =
                item.expires_at !== null &&
                new Date(item.expires_at).getTime() <= nowTs
              const visibleNow = item.is_active && !isExpired

              return (
                <div
                  key={item.id}
                  className="p-4 rounded-2xl border border-slate-200 bg-[#FAF8F5] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span
                        style={{
                          backgroundColor: item.bg_color,
                          borderColor: item.accent_color,
                        }}
                        className="w-4 h-4 rounded-full border-2 shrink-0"
                      />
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
                          ? 'ظاهر للجميع الآن'
                          : isExpired
                            ? 'منتهي المدة'
                            : 'مخفي'}
                      </span>
                    </div>

                    {item.message && (
                      <p className="text-xs text-slate-600 line-clamp-2">
                        {item.message}
                      </p>
                    )}

                    <div className="flex items-center gap-3 flex-wrap text-[11px] text-slate-500 pt-1">
                      <span>أُنشئ: {formatArabicDate(item.created_at)}</span>
                      {item.expires_at && (
                        <span className="inline-flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          ينتهي: {formatArabicDate(item.expires_at)}
                        </span>
                      )}
                      {item.links?.length > 0 && (
                        <span>روابط مرفقة: {item.links.length}</span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
                    <button
                      type="button"
                      onClick={() => startEdit(item)}
                      className="inline-flex items-center gap-1 px-3 py-2 min-h-[38px] rounded-xl border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 text-xs font-bold"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      تعديل
                    </button>

                    <button
                      type="button"
                      onClick={() => void handleToggleActive(item)}
                      className="inline-flex items-center gap-1 px-3 py-2 min-h-[38px] rounded-xl border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 text-xs font-bold"
                    >
                      {item.is_active ? (
                        <>
                          <EyeOff className="w-3.5 h-3.5" />
                          إخفاء
                        </>
                      ) : (
                        <>
                          <Eye className="w-3.5 h-3.5" />
                          إظهار
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => void handleDelete(item.id)}
                      className="inline-flex items-center gap-1 px-3 py-2 min-h-[38px] rounded-xl border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 text-xs font-bold"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      حذف
                    </button>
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
