import type {
  Lesson,
  LessonAttachment,
  LessonProgress,
  Submission,
  SubmissionStatus,
  TajweedNoteCategory,
  UserGender,
  UserRole,
} from '../types/database'

export const ASSIGNMENT_META_ATTACHMENT_ID = '__siraj_assignment_meta__'

export function encodeAssignmentMetaAttachment(
  requiredLessonIds: string[]
): LessonAttachment {
  const cleanIds = Array.from(new Set(requiredLessonIds.filter(Boolean)))
  return {
    id: ASSIGNMENT_META_ATTACHMENT_ID,
    title: '__meta__',
    type: 'link',
    url: `siraj://assignment?prereqs=${cleanIds.join(',')}`,
  }
}

export function getVisibleAttachments(
  item: Pick<Lesson, 'attachments'> | null | undefined
): LessonAttachment[] {
  return (item?.attachments ?? []).filter(
    (a) => a.id !== ASSIGNMENT_META_ATTACHMENT_ID
  )
}

export function isAssignmentItem(item: Lesson): boolean {
  if (item.item_type === 'assignment') return true
  if (
    (item.attachments ?? []).some((a) => a.id === ASSIGNMENT_META_ATTACHMENT_ID)
  ) {
    return true
  }
  return false
}

export function isEducationalLesson(item: Lesson): boolean {
  return !isAssignmentItem(item)
}

export function getGenderedRoleLabel(
  role: UserRole,
  gender?: UserGender
): string {
  if (gender === 'female') {
    if (role === 'teacher') return 'معلمة / محاضرة'
    if (role === 'supervisor') return 'مشرفة حلقة'
    if (role === 'student') return 'طالبة'
    if (role === 'admin') return 'مديرة المنصة'
  }
  return ROLE_META[role].label
}

export const GENDER_META: Record<
  UserGender,
  { label: string; badgeClass: string }
> = {
  male: {
    label: 'ذكر',
    badgeClass: 'bg-[#F6F1E3] text-[#35482A] border-[#EADFC4]',
  },
  female: {
    label: 'أنثى',
    badgeClass: 'bg-[#F2BE82]/30 text-[#5A2A12] border-[#F2BE82]',
  },
}

export function getRequiredLessonIds(item: Lesson): string[] {
  if (
    Array.isArray(item.required_lesson_ids) &&
    item.required_lesson_ids.length > 0
  ) {
    return Array.from(new Set(item.required_lesson_ids.filter(Boolean)))
  }

  const meta = (item.attachments ?? []).find(
    (a) => a.id === ASSIGNMENT_META_ATTACHMENT_ID
  )
  if (!meta?.url) return []
  const match = meta.url.match(/prereqs=([^&]*)/)
  if (!match || !match[1]) return []
  return Array.from(
    new Set(
      match[1]
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
    )
  )
}

export interface AssignmentPrerequisiteStatus {
  isUnlocked: boolean
  requiredLessons: Lesson[]
  completedLessons: Lesson[]
  missingLessons: Lesson[]
}

export function getAssignmentPrerequisiteStatus(
  assignment: Lesson,
  allItems: Lesson[],
  lessonProgressMap: Record<string, LessonProgress>,
  isStaff: boolean
): AssignmentPrerequisiteStatus {
  const educationalPool = allItems.filter(isEducationalLesson)
  const reqIdSet = new Set(getRequiredLessonIds(assignment))
  const requiredLessons = educationalPool
    .filter((l) => reqIdSet.has(l.id))
    .slice()
    .sort(
      (a, b) =>
        (a.order_index || a.level_order) - (b.order_index || b.level_order)
    )

  const completedLessons: Lesson[] = []
  const missingLessons: Lesson[] = []

  for (const lesson of requiredLessons) {
    const progress = lessonProgressMap[lesson.id]
    const done =
      Boolean(progress?.completed) || (progress?.progress_percent ?? 0) >= 70
    if (done) {
      completedLessons.push(lesson)
    } else {
      missingLessons.push(lesson)
    }
  }

  return {
    isUnlocked: isStaff || missingLessons.length === 0,
    requiredLessons,
    completedLessons,
    missingLessons,
  }
}

export const TAJWEED_NOTE_CATEGORIES: TajweedNoteCategory[] = [
  'مخارج الحروف',
  'الغنة',
  'المدود',
  'أحكام التجويد',
  'الوقف والابتداء',
  'ملاحظات عامة',
]

export const ROLE_META: Record<
  UserRole,
  { label: string; badgeClass: string }
> = {
  student: {
    label: 'طالب',
    badgeClass: 'bg-emerald-50 text-[#145B36] border-emerald-200',
  },
  supervisor: {
    label: 'مشرف حلقة',
    badgeClass: 'bg-sky-50 text-sky-900 border-sky-200',
  },
  teacher: {
    label: 'شيخ / محاضر',
    badgeClass: 'bg-amber-50 text-amber-900 border-amber-300',
  },
  admin: {
    label: 'مدير المنصة',
    badgeClass: 'bg-[#145B36] text-[#F8F7F3] border-[#145B36]',
  },
}

export const STATUS_META: Record<
  SubmissionStatus,
  { label: string; dotColor: string; badgeClass: string }
> = {
  pending: {
    label: 'قيد التصحيح',
    dotColor: 'bg-amber-600',
    badgeClass: 'bg-amber-50 text-amber-950 border-amber-300',
  },
  supervisor_checked: {
    label: 'قيد التصحيح (مراجعة المشرف)',
    dotColor: 'bg-sky-600',
    badgeClass: 'bg-sky-50 text-sky-950 border-sky-300',
  },
  approved: {
    label: 'تم التصحيح (معتمد)',
    dotColor: 'bg-[#16804A]',
    badgeClass: 'bg-emerald-50 text-[#145B36] border-emerald-300',
  },
  needs_revision: {
    label: 'يحتاج إلى إعادة التسليم',
    dotColor: 'bg-[#C62828]',
    badgeClass: 'bg-rose-50 text-[#8E1B1B] border-rose-300',
  },
}

export type LessonDisplayStatusKey =
  | 'locked'
  | 'not_started'
  | 'in_progress'
  | 'completed'

export function getLessonProgressMeta(
  progress: LessonProgress | undefined,
  unlocked: boolean
): {
  key: LessonDisplayStatusKey
  label: string
  dotColor: string
  badgeClass: string
  percent: number
  ctaLabel: string
} {
  const pct = Math.min(100, Math.max(0, Math.round(progress?.progress_percent ?? 0)))

  if (!unlocked) {
    return {
      key: 'locked',
      label: 'مغلق',
      dotColor: 'bg-slate-500',
      badgeClass: 'bg-slate-100 text-slate-700 border-slate-300',
      percent: pct,
      ctaLabel: 'أكمل الدرس السابق أولاً',
    }
  }

  if (progress?.completed || pct >= 70) {
    return {
      key: 'completed',
      label: 'مكتمل',
      dotColor: 'bg-[#16804A]',
      badgeClass: 'bg-emerald-50 text-[#145B36] border-emerald-300',
      percent: Math.max(pct, 70),
      ctaLabel: 'مراجعة الدرس',
    }
  }

  if (pct > 0) {
    return {
      key: 'in_progress',
      label: 'قيد المشاهدة',
      dotColor: 'bg-[#B4690E]',
      badgeClass: 'bg-amber-50 text-amber-950 border-amber-300',
      percent: pct,
      ctaLabel: 'متابعة الدرس',
    }
  }

  return {
    key: 'not_started',
    label: 'لم يبدأ',
    dotColor: 'bg-slate-400',
    badgeClass: 'bg-white text-slate-700 border-slate-300',
    percent: 0,
    ctaLabel: 'ابدأ الدرس',
  }
}

export type AssignmentDisplayStatusKey =
  | 'locked'
  | 'new'
  | 'pending'
  | 'supervisor_checked'
  | 'approved'
  | 'needs_revision'

export function getAssignmentStatusMeta(
  latestSubmission: Submission | undefined,
  unlocked: boolean,
  missingLessonsCount = 0
): {
  key: AssignmentDisplayStatusKey
  label: string
  dotColor: string
  badgeClass: string
  ctaLabel: string
} {
  if (!unlocked) {
    const label =
      missingLessonsCount === 1
        ? 'مغلق — بقي درس واحد يجب سماعه'
        : missingLessonsCount > 1
          ? `مغلق — بقيت ${missingLessonsCount} دروس يجب سماعها`
          : 'مغلق — يجب سماع الدروس المرتبطة أولاً'
    return {
      key: 'locked',
      label,
      dotColor: 'bg-slate-500',
      badgeClass: 'bg-slate-100 text-slate-700 border-slate-300',
      ctaLabel: 'سماع الدروس المطلوبة لفتح الواجب',
    }
  }

  if (!latestSubmission) {
    return {
      key: 'new',
      label: 'واجب جديد — لم يتم التسليم',
      dotColor: 'bg-[#C6A334]',
      badgeClass: 'bg-amber-50 text-amber-950 border-[#C6A334]/70',
      ctaLabel: 'تسجيل وتسليم الواجب',
    }
  }

  if (latestSubmission.status === 'pending') {
    return {
      key: 'pending',
      label: 'تم التسليم — قيد التصحيح',
      dotColor: 'bg-[#B4690E]',
      badgeClass: 'bg-amber-50 text-amber-950 border-amber-300',
      ctaLabel: 'عرض حالة التسليم',
    }
  }

  if (latestSubmission.status === 'supervisor_checked') {
    return {
      key: 'supervisor_checked',
      label: 'قيد التصحيح (مراجعة المشرف)',
      dotColor: 'bg-sky-600',
      badgeClass: 'bg-sky-50 text-sky-950 border-sky-300',
      ctaLabel: 'عرض حالة التسليم',
    }
  }

  if (latestSubmission.status === 'needs_revision') {
    return {
      key: 'needs_revision',
      label: 'يحتاج إلى إعادة التسليم',
      dotColor: 'bg-[#C62828]',
      badgeClass: 'bg-rose-50 text-[#8E1B1B] border-rose-300',
      ctaLabel: 'إعادة تسجيل الواجب',
    }
  }

  return {
    key: 'approved',
    label: 'تم التصحيح',
    dotColor: 'bg-[#16804A]',
    badgeClass: 'bg-emerald-50 text-[#145B36] border-emerald-300',
    ctaLabel: 'عرض تفاصيل الواجب والتصحيح',
  }
}

export function getLessonTypeInfo(lesson: Lesson): {
  label: string
  kind: 'both' | 'video' | 'audio' | 'text'
} {
  const hasVideo = Boolean(lesson.video_url?.trim())
  const hasAudio = Boolean(lesson.audio_url?.trim())
  if (hasVideo && hasAudio) return { label: 'فيديو وصوت', kind: 'both' }
  if (hasVideo) return { label: 'فيديو', kind: 'video' }
  if (hasAudio) return { label: 'صوت فقط', kind: 'audio' }
  return { label: 'درس نصي', kind: 'text' }
}

/**
 * Computes whether a lesson inside its chapter is sequentially unlocked.
 * Lesson 0 is always open. Each subsequent lesson opens only when every preceding
 * lesson in the same chapter has been completed (70%+ progress or approved submission).
 */
export function isLessonUnlockedInChapter(
  lesson: Lesson,
  allLessons: Lesson[],
  lessonProgressMap: Record<string, LessonProgress>,
  submissionsByLesson: Map<string, Submission>,
  isStaff: boolean
): boolean {
  if (isStaff) return true
  const siblings = allLessons
    .filter(isEducationalLesson)
    .filter((l) => (l.chapter_id ?? '__all__') === (lesson.chapter_id ?? '__all__'))
    .slice()
    .sort(
      (a, b) => (a.order_index || a.level_order) - (b.order_index || b.level_order)
    )

  const targetIdx = siblings.findIndex((l) => l.id === lesson.id)
  if (targetIdx <= 0) return true

  for (let i = 0; i < targetIdx; i++) {
    const prev = siblings[i]
    if (!prev) continue
    const prevDone =
      Boolean(lessonProgressMap[prev.id]?.completed) ||
      submissionsByLesson.get(prev.id)?.status === 'approved'
    if (!prevDone) return false
  }
  return true
}

export function buildLatestSubmissionMap(
  submissions: Submission[]
): Map<string, Submission> {
  const map = new Map<string, Submission>()
  for (const sub of submissions) {
    const existing = map.get(sub.lesson_id)
    if (
      !existing ||
      new Date(sub.created_at).getTime() > new Date(existing.created_at).getTime()
    ) {
      map.set(sub.lesson_id, sub)
    }
  }
  return map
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
