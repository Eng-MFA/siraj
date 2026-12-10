import type { SubmissionStatus, UserRole } from '../types/database'

export const ROLE_META: Record<
  UserRole,
  { label: string; badgeClass: string }
> = {
  student: {
    label: 'طالب',
    badgeClass: 'bg-emerald-50 text-[#0F5132] border-emerald-200',
  },
  supervisor: {
    label: 'مشرف حلقة',
    badgeClass: 'bg-sky-50 text-sky-800 border-sky-200',
  },
  teacher: {
    label: 'شيخ / محاضر',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-300',
  },
  admin: {
    label: 'مدير المنصة',
    badgeClass: 'bg-[#0F5132] text-[#FAF8F5] border-[#0F5132]',
  },
}

export const STATUS_META: Record<
  SubmissionStatus,
  { label: string; dotColor: string; badgeClass: string }
> = {
  pending: {
    label: 'قيد المراجعة',
    dotColor: 'bg-amber-500',
    badgeClass: 'bg-amber-50 text-amber-900 border-amber-200',
  },
  supervisor_checked: {
    label: 'تمت المراجعة المبدئية من المشرف',
    dotColor: 'bg-sky-500',
    badgeClass: 'bg-sky-50 text-sky-900 border-sky-200',
  },
  approved: {
    label: 'مقبول - أحسنت',
    dotColor: 'bg-emerald-600',
    badgeClass: 'bg-emerald-50 text-[#0F5132] border-emerald-200',
  },
  needs_revision: {
    label: 'يحتاج إعادة',
    dotColor: 'bg-rose-600',
    badgeClass: 'bg-rose-50 text-rose-900 border-rose-200',
  },
}

export const EXPIRED_AUDIO_NOTICE =
  'تم حذف التسجيل الصوتي تلقائياً بعد مرور ١٥ يوماً على التصحيح (الدرجة وملاحظات الشيخ محفوظة)'

export function formatDuration(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds))
  const mins = Math.floor(safe / 60)
  const secs = safe % 60
  return `${mins}:${secs.toString().padStart(2, '0')}`
}

export function formatArabicDate(isoString: string): string {
  try {
    return new Intl.DateTimeFormat('ar-EG', {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date(isoString))
  } catch {
    return isoString
  }
}
