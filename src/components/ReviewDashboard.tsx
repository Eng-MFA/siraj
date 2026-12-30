import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowRight,
  Award,
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Clock,
  Edit3,
  Eye,
  EyeOff,
  FileSpreadsheet,
  Layers,
  ListFilter,
  Loader2,
  Lock,
  LogOut,
  MapPin,
  MessageCircle,
  Phone,
  Play,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Unlock,
  UserX,
} from 'lucide-react'
import {
  removeRecitationFiles,
  supabase,
  uploadAudioBlob,
} from '../lib/supabase'
import type {
  Chapter,
  Lesson,
  LessonProgress,
  Profile,
  StudentGrade,
  Submission,
  SubmissionStatus,
  TajweedNoteCategory,
  TimestampComment,
} from '../types/database'
import {
  EXPIRED_AUDIO_NOTICE,
  formatArabicDate,
  formatDuration,
  getRequiredLessonIds,
  isAssignmentItem,
  isEducationalLesson,
  STATUS_META,
} from '../utils/formatters'
import { useToast } from './ToastProvider'
import { ConfirmDialog } from './ui/ConfirmDialog'
import { EmptyState, PageHeader, StatCard, StatusBadge } from './ui/Primitives'
import { SearchFilterBar } from './ui/SearchFilterBar'
import { VoiceRecorder } from './VoiceRecorder'
import { WaveformPlayer } from './WaveformPlayer'

interface ReviewDashboardProps {
  currentUser: Profile
  chapters: Chapter[]
  lessons: Lesson[]
  focusedSubmissionId?: string | null
  onClearFocusedSubmission?: () => void
}

const LOCK_TIMEOUT_MS = 20 * 60 * 1000 // 20 minutes auto-unlock timeout
const PAGE_SIZE = 12

function isLockActive(lockedAt: string | null, nowTs: number): boolean {
  if (!lockedAt) return false
  return nowTs - new Date(lockedAt).getTime() < LOCK_TIMEOUT_MS
}

function getStudentLessonLockOwner(
  sub: Submission,
  allSubmissions: Submission[],
  currentUserId: string,
  nowTs: number
): string | null {
  if (
    sub.locked_by &&
    sub.locked_by !== currentUserId &&
    isLockActive(sub.locked_at, nowTs)
  ) {
    return sub.locked_by_name || 'آخر'
  }

  const siblingLock = allSubmissions.find(
    (other) =>
      other.student_id === sub.student_id &&
      other.lesson_id === sub.lesson_id &&
      other.locked_by &&
      other.locked_by !== currentUserId &&
      isLockActive(other.locked_at, nowTs)
  )
  return siblingLock ? siblingLock.locked_by_name || 'آخر' : null
}

interface SubmissionReviewPanelProps {
  submission: Submission
  currentUser: Profile
  isFullReviewer: boolean
  onSaved: () => Promise<void>
  onReleaseLock: (submissionId: string) => Promise<void>
  onDirtyChange?: (dirty: boolean) => void
}

function SubmissionReviewPanel({
  submission,
  currentUser,
  isFullReviewer,
  onSaved,
  onReleaseLock,
  onDirtyChange,
}: SubmissionReviewPanelProps) {
  const { showToast } = useToast()
  const [notes, setNotes] = useState(submission.teacher_notes ?? '')
  const [score, setScore] = useState<number>(submission.score ?? 95)
  const [ratingPreset, setRatingPreset] = useState<
    'excellent' | 'accepted' | 'revision'
  >(() =>
    submission.status === 'needs_revision'
      ? 'revision'
      : (submission.score ?? 95) >= 90
        ? 'excellent'
        : 'accepted'
  )
  const [pinTime, setPinTime] = useState(0)
  const [pinText, setPinText] = useState('')
  const [pinCategory, setPinCategory] = useState<TajweedNoteCategory | ''>('')
  const pinInputRef = useRef<HTMLInputElement | null>(null)
  const [editingPinIndex, setEditingPinIndex] = useState<number | null>(null)
  const [confirmDeletePinIdx, setConfirmDeletePinIdx] = useState<number | null>(
    null
  )
  const [pins, setPins] = useState<TimestampComment[]>(
    submission.timestamp_comments ?? []
  )
  const [replyBlob, setReplyBlob] = useState<Blob | null>(null)
  const [isSaving, setIsSaving] = useState(false)
  const [seekRequest, setSeekRequest] = useState<{
    time: number
    nonce: number
  } | null>(null)

  const initialPinsJson = useMemo(
    () => JSON.stringify(submission.timestamp_comments ?? []),
    [submission.timestamp_comments]
  )

  const isDirty =
    notes !== (submission.teacher_notes ?? '') ||
    score !== (submission.score ?? 100) ||
    JSON.stringify(pins) !== initialPinsJson ||
    replyBlob !== null

  useEffect(() => {
    onDirtyChange?.(isDirty)
  }, [isDirty, onDirtyChange])

  useEffect(() => {
    return () => onDirtyChange?.(false)
  }, [onDirtyChange])

  const handleSavePin = () => {
    if (!pinText.trim()) {
      showToast('اكتب نص الملاحظة قبل تثبيتها', 'warning')
      return
    }
    const nextPin: TimestampComment = {
      time: Math.max(0, Math.floor(pinTime)),
      comment: pinText.trim(),
      author_name: currentUser.full_name,
      ...(pinCategory ? { category: pinCategory } : {}),
    }

    if (editingPinIndex !== null) {
      setPins((prev) =>
        prev
          .map((item, idx) => (idx === editingPinIndex ? nextPin : item))
          .sort((a, b) => a.time - b.time)
      )
      setEditingPinIndex(null)
      showToast('تم تحديث الملاحظة الزمنية', 'info')
    } else {
      setPins((prev) => [...prev, nextPin].sort((a, b) => a.time - b.time))
    }
    setPinText('')
    setPinCategory('')
  }

  const startEditPin = (idx: number) => {
    const target = pins[idx]
    if (!target) return
    setEditingPinIndex(idx)
    setPinTime(target.time)
    setPinText(target.comment)
    setPinCategory(target.category ?? '')
  }

  const cancelEditPin = () => {
    setEditingPinIndex(null)
    setPinText('')
    setPinCategory('')
  }

  const handleConfirmDeletePin = () => {
    if (confirmDeletePinIdx === null) return
    setPins((prev) => prev.filter((_, i) => i !== confirmDeletePinIdx))
    if (editingPinIndex === confirmDeletePinIdx) {
      cancelEditPin()
    }
    setConfirmDeletePinIdx(null)
  }

  const jumpToPin = (time: number) => {
    setSeekRequest((prev) => ({ time, nonce: (prev?.nonce ?? 0) + 1 }))
  }

  const handleSubmitReview = async (nextStatus: SubmissionStatus) => {
    if (!supabase || isSaving) return
    setIsSaving(true)

    try {
      let teacherAudioPath = submission.teacher_audio_url
      if (replyBlob) {
        teacherAudioPath = await uploadAudioBlob(
          replyBlob,
          'feedback',
          currentUser.id
        )
      }

      const safeScore = Math.min(100, Math.max(0, Math.round(Number(score) || 0)))

      const { error: updateErr } = await supabase
        .from('submissions')
        .update({
          status: nextStatus,
          reviewed_by: currentUser.id,
          reviewer_role: currentUser.role,
          teacher_notes: notes.trim(),
          timestamp_comments: pins,
          teacher_audio_url: teacherAudioPath,
          score: safeScore,
          locked_by: null,
          locked_by_name: null,
          locked_at: null,
          reviewed_at: new Date().toISOString(),
        })
        .eq('id', submission.id)

      if (updateErr) {
        showToast(`تعذر حفظ التصحيح: ${updateErr.message}`, 'error')
        return
      }

      if (
        nextStatus === 'approved' ||
        nextStatus === 'needs_revision' ||
        nextStatus === 'supervisor_checked'
      ) {
        await supabase.from('student_grades').upsert(
          {
            student_id: submission.student_id,
            lesson_id: submission.lesson_id,
            score: safeScore,
            max_score: 100,
            status: nextStatus,
            notes: notes.trim(),
            graded_by: currentUser.id,
            graded_at: new Date().toISOString(),
          },
          { onConflict: 'student_id,lesson_id' }
        )
      }

      if (
        nextStatus === 'approved' &&
        submission.status !== 'approved' &&
        submission.student
      ) {
        const currentPoints = submission.student.points ?? 0
        await supabase
          .from('profiles')
          .update({ points: currentPoints + 10 })
          .eq('id', submission.student.id)
      }

      onDirtyChange?.(false)
      setReplyBlob(null)
      showToast(
        `تم حفظ التصحيح وإشعار الطالب بنجاح: ${STATUS_META[nextStatus].label}`,
        'success'
      )
      await onSaved()
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'حدث خطأ أثناء حفظ التصحيح',
        'error'
      )
    } finally {
      setIsSaving(false)
    }
  }

  const isPendingLockOwnedByMe =
    (submission.status === 'pending' ||
      submission.status === 'supervisor_checked') &&
    submission.locked_by === currentUser.id

  return (
    <div className="space-y-5">
      {isPendingLockOwnedByMe && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 rounded-2xl bg-emerald-50 border border-emerald-200 text-xs sm:text-sm font-bold text-[#145B36]">
          <span className="inline-flex items-center gap-1.5">
            <Unlock className="w-4 h-4 text-[#C6A334] shrink-0" />
            التسجيل محجوز لمراجعتك الآن لمنع تضارب الشيوخ (يفك تلقائياً بعد ٢٠ دقيقة)
          </span>
          <button
            type="button"
            disabled={isSaving}
            onClick={() => void onReleaseLock(submission.id)}
            className="inline-flex items-center gap-1 px-3 py-1.5 min-h-[38px] rounded-xl bg-white border border-rose-200 text-[#C62828] hover:bg-rose-50 text-xs font-bold cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            إلغاء / ترك المراجعة
          </button>
        </div>
      )}

      {/* Selected Student & Assignment Info */}
      <div className="flex items-start justify-between flex-wrap gap-3 border-b border-[#EADFC4] pb-4">
        <div className="space-y-1">
          <h2 className="text-[19px] font-bold text-[#35482A]">
            {submission.student?.full_name}
          </h2>
          <p className="text-[13px] text-[#5E7040]">
            {submission.lesson?.title} • المدة{' '}
            {formatDuration(submission.duration_seconds)} •{' '}
            {formatArabicDate(submission.created_at)}
          </p>
        </div>
        <StatusBadge
          label={STATUS_META[submission.status].label}
          badgeClass={STATUS_META[submission.status].badgeClass}
          dotColor={STATUS_META[submission.status].dotColor}
        />
      </div>

      {/* Main Audio Player + Quick Timestamp Marker Button */}
      {submission.audio_expired ? (
        <div className="flex items-center gap-2.5 px-4 py-3.5 rounded-[16px] bg-[#F6F1E3] border border-[#EADFC4] text-[14px] text-[#5E7040]">
          <Clock className="w-4 h-4 text-[#5A2A12] shrink-0" />
          <span>{EXPIRED_AUDIO_NOTICE}</span>
        </div>
      ) : (
        <div className="space-y-2.5">
          <WaveformPlayer
            audioSource={submission.audio_url}
            label="تسجيل تلاوة الطالب"
            comments={pins}
            allowSpeedControl
            externalSeekRequest={seekRequest}
            onSelectTimestamp={(sec) => {
              if (editingPinIndex === null) setPinTime(sec)
            }}
            onTimeUpdateSeconds={(sec) => {
              if (editingPinIndex === null && !pinText) setPinTime(sec)
            }}
          />
          <button
            type="button"
            onClick={() => {
              pinInputRef.current?.focus()
              pinInputRef.current?.scrollIntoView({
                behavior: 'smooth',
                block: 'center',
              })
            }}
            className="w-full py-2.5 px-4 min-h-[46px] rounded-[23px] bg-[#EADFC4] text-[#35482A] text-[15px] font-semibold hover:opacity-90 transition-opacity inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            <MapPin className="w-4 h-4 text-[#5A2A12]" />
            <span>ضع علامة عند هذه اللحظة ({formatDuration(pinTime)})</span>
          </button>
        </div>
      )}

      {/* Quick Error Categories + Timestamped Correction Notes Editor */}
      {!submission.audio_expired && (
        <section className="rounded-[18px] bg-[#F6F1E3]/80 border border-[#EADFC4] p-4 sm:p-5 space-y-3.5">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <h3 className="text-[15px] font-bold text-[#5A2A12]">
              {editingPinIndex !== null
                ? 'تعديل الملاحظة الزمنية'
                : 'نوع الملاحظة'}
            </h3>
            {editingPinIndex !== null && (
              <button
                type="button"
                onClick={cancelEditPin}
                className="text-[13px] font-semibold text-[#5A2A12] hover:underline cursor-pointer"
              >
                إلغاء التعديل
              </button>
            )}
          </div>

          {/* 4 Large Quick Tajweed Error Buttons (Reference HTML exact categories) */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {(
              [
                { label: 'المد', cat: 'المدود' as TajweedNoteCategory },
                { label: 'الغنة', cat: 'الغنة' as TajweedNoteCategory },
                { label: 'المخرج', cat: 'مخارج الحروف' as TajweedNoteCategory },
                { label: 'القلقلة', cat: 'أحكام التجويد' as TajweedNoteCategory },
              ] as const
            ).map((item) => {
              const active = pinCategory === item.cat
              return (
                <button
                  key={item.label}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    setPinCategory((prev) => (prev === item.cat ? '' : item.cat))
                    if (!pinText.trim()) {
                      setPinText(`ملاحظة في ${item.label}`)
                    }
                    pinInputRef.current?.focus()
                  }}
                  className={`px-3 py-2.5 min-h-[44px] rounded-[22px] text-[14px] font-semibold transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#35482A] text-[#F6F1E3]'
                      : 'bg-[#EADFC4] text-[#35482A] hover:opacity-90'
                  }`}
                >
                  {item.label}
                </button>
              )
            })}
          </div>

          <div className="flex flex-col sm:flex-row gap-2.5">
            <div className="flex items-center gap-1.5 shrink-0">
              <label
                htmlFor={`pin-sec-${submission.id}`}
                className="text-[13px] font-semibold text-[#5E7040]"
              >
                الثانية:
              </label>
              <input
                id={`pin-sec-${submission.id}`}
                type="number"
                min={0}
                value={pinTime}
                onChange={(e) =>
                  setPinTime(Math.max(0, Number(e.target.value) || 0))
                }
                className="w-20 px-2.5 py-2 min-h-[44px] rounded-[14px] border border-[#EADFC4] bg-[#FFFDF6] text-center font-mono text-[14px] font-bold text-[#35482A]"
              />
              <span className="text-[13px] font-mono text-[#5E7040]">
                ({formatDuration(pinTime)})
              </span>
            </div>

            <input
              ref={pinInputRef}
              type="text"
              value={pinText}
              onChange={(e) => setPinText(e.target.value)}
              placeholder="اكتب الملاحظة عند هذه اللحظة..."
              className="flex-1 px-3.5 py-2 min-h-[44px] rounded-[14px] border border-[#EADFC4] bg-[#FFFDF6] text-[14px] text-[#35482A] outline-none focus:border-[#5E7040]"
            />

            <button
              type="button"
              onClick={handleSavePin}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 min-h-[44px] rounded-[22px] bg-[#35482A] text-[#F6F1E3] font-semibold text-[14px] hover:opacity-95 transition-opacity shrink-0 cursor-pointer"
            >
              <Plus className="w-4 h-4 text-[#F2BE82]" />
              {editingPinIndex !== null ? 'حفظ التعديل' : 'تثبيت'}
            </button>
          </div>

          {pins.length > 0 && (
            <div className="space-y-2 pt-1">
              {pins.map((p, idx) => (
                <div
                  key={`${p.time}-${idx}`}
                  className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-[14px] bg-[#FFFDF6] border border-[#EADFC4] text-[14px]"
                >
                  <button
                    type="button"
                    onClick={() => jumpToPin(p.time)}
                    className="flex items-center flex-wrap gap-2 text-right flex-1 min-w-0 cursor-pointer"
                  >
                    <span className="font-mono font-bold text-[#35482A] bg-[#F6F1E3] px-2 py-0.5 rounded-lg border border-[#EADFC4] shrink-0">
                      {formatDuration(p.time)}
                    </span>
                    {p.category && (
                      <span className="text-[13px] font-semibold text-[#5A2A12] bg-[#F2BE82]/35 px-2 py-0.5 rounded-lg shrink-0">
                        {p.category}
                      </span>
                    )}
                    <span className="text-[#35482A]">{p.comment}</span>
                  </button>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => startEditPin(idx)}
                      className="p-2 min-w-[36px] min-h-[36px] rounded-full text-[#5E7040] hover:bg-[#EADFC4]/60 flex items-center justify-center cursor-pointer"
                      aria-label="تعديل الملاحظة الزمنية"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeletePinIdx(idx)}
                      className="p-2 min-w-[36px] min-h-[36px] rounded-full text-[#5A2A12] hover:bg-[#5A2A12]/10 flex items-center justify-center cursor-pointer"
                      aria-label="حذف الملاحظة الزمنية"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Teacher Voice Feedback */}
      {!submission.audio_expired && (
        <div className="space-y-2">
          <label className="block text-[15px] font-bold text-[#5A2A12]">
            ملاحظة صوتية للشيخ (اختياري)
          </label>
          {submission.teacher_audio_url && !replyBlob && (
            <WaveformPlayer
              audioSource={submission.teacher_audio_url}
              label="الرد الصوتي المحفوظ حالياً"
              height={42}
              compact
            />
          )}
          <VoiceRecorder compact onRecorded={(blob) => setReplyBlob(blob)} />
        </div>
      )}

      {/* Written Notes */}
      <div className="space-y-1.5">
        <label
          htmlFor={`notes-${submission.id}`}
          className="block text-[15px] font-bold text-[#5A2A12]"
        >
          ملاحظة مكتوبة للطالب
        </label>
        <textarea
          id={`notes-${submission.id}`}
          rows={3}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="اكتب توجيهاتك للطالب حول المخارج والصفات وأحكام التلاوة..."
          className="w-full px-4 py-3 rounded-[16px] border border-[#EADFC4] bg-[#FFFDF6] focus:border-[#5E7040] outline-none text-[15px] text-[#35482A]"
        />
      </div>

      {/* Grading Section (ممتاز / مقبول / يعيد التسجيل + الدرجة من 100) */}
      <div className="space-y-3">
        <h3 className="text-[15px] font-bold text-[#5A2A12]">التقييم</h3>
        <div className="grid grid-cols-3 gap-2">
          {(
            [
              { key: 'excellent', label: 'ممتاز', defaultScore: 95 },
              { key: 'accepted', label: 'مقبول', defaultScore: 80 },
              { key: 'revision', label: 'يعيد التسجيل', defaultScore: 50 },
            ] as const
          ).map((r) => (
            <button
              key={r.key}
              type="button"
              aria-pressed={ratingPreset === r.key}
              onClick={() => {
                setRatingPreset(r.key)
                setScore(r.defaultScore)
              }}
              className={`px-3 py-2.5 min-h-[46px] rounded-[23px] text-[14px] font-semibold transition-colors cursor-pointer ${
                ratingPreset === r.key
                  ? 'bg-[#35482A] text-[#F6F1E3]'
                  : 'bg-[#EADFC4] text-[#35482A] hover:opacity-90'
              }`}
            >
              {r.label}
            </button>
          ))}
        </div>

        <div className="flex items-center justify-between gap-3 bg-[#F6F1E3] border border-[#EADFC4] rounded-[16px] px-4 py-2.5">
          <label
            htmlFor={`score-${submission.id}`}
            className="text-[14px] font-semibold text-[#35482A] inline-flex items-center gap-1.5"
          >
            <Award className="w-4 h-4 text-[#5A2A12]" />
            الدرجة (من 100)
          </label>
          <input
            id={`score-${submission.id}`}
            type="number"
            min={0}
            max={100}
            value={score}
            onChange={(e) => setScore(Number(e.target.value) || 0)}
            className="w-24 px-3 py-1.5 min-h-[42px] rounded-[12px] border border-[#EADFC4] bg-[#FFFDF6] focus:border-[#5E7040] outline-none text-[16px] font-mono font-bold text-center text-[#35482A]"
          />
        </div>
      </div>

      {/* Sticky Primary Approval Action (#5A2A12 Deep Brown — Faithful to Reference HTML) */}
      <div className="sticky bottom-[72px] lg:bottom-3 z-20 pt-2">
        <button
          type="button"
          disabled={isSaving}
          onClick={() => {
            const targetStatus =
              ratingPreset === 'revision'
                ? 'needs_revision'
                : isFullReviewer
                  ? 'approved'
                  : 'supervisor_checked'
            void handleSubmitReview(targetStatus)
          }}
          className="w-full inline-flex items-center justify-center gap-2 px-6 py-3.5 min-h-[54px] rounded-[27px] bg-[#5A2A12] text-[#F6F1E3] font-semibold text-[15px] hover:opacity-95 disabled:opacity-60 transition-opacity shadow-md cursor-pointer"
        >
          {isSaving ? (
            <Loader2 className="w-5 h-5 animate-spin" />
          ) : (
            <CheckCircle2 className="w-5 h-5 text-[#F2BE82]" />
          )}
          <span>
            {ratingPreset === 'revision'
              ? 'طلب إعادة التسجيل والانتقال للتالي'
              : 'اعتمد وانتقل للتالي'}
          </span>
        </button>
      </div>

      <ConfirmDialog
        isOpen={confirmDeletePinIdx !== null}
        title="حذف الملاحظة الزمنية"
        description="هل أنت متأكد من حذف هذه الملاحظة المرتبطة بالتوقيت من تقييم الطالب؟"
        confirmLabel="حذف الملاحظة"
        cancelLabel="إلغاء"
        variant="danger"
        onConfirm={handleConfirmDeletePin}
        onCancel={() => setConfirmDeletePinIdx(null)}
      />
    </div>
  )
}

export function ReviewDashboard({
  currentUser,
  chapters,
  lessons,
  focusedSubmissionId,
  onClearFocusedSubmission,
}: ReviewDashboardProps) {
  const { showToast } = useToast()
  const [section, setSection] = useState<'all_queue' | 'by_lesson' | 'grades'>(
    'all_queue'
  )
  const [selectedChapterId, setSelectedChapterId] = useState<string>(
    () => chapters[0]?.id ?? 'all'
  )
  const [selectedLessonId, setSelectedLessonId] = useState<string | null>(null)
  const [gradeLessonFilter, setGradeLessonFilter] = useState<string>('all')
  const [studentViewTab, setStudentViewTab] = useState<
    'pending' | 'history' | 'unrecorded' | 'watched' | 'unwatched'
  >('pending')

  // Global queue search, filters, sorting, and pagination
  const [queueSearch, setQueueSearch] = useState('')
  const [queueStatusFilter, setQueueStatusFilter] = useState<
    'all' | 'pending' | 'approved' | 'needs_revision'
  >('pending')
  const [queueLessonFilter, setQueueLessonFilter] = useState<string>('all')
  const [queueSort, setQueueSort] = useState<'oldest' | 'newest'>('oldest')
  const [queuePage, setQueuePage] = useState(1)

  const [submissions, setSubmissions] = useState<Submission[]>([])
  const [students, setStudents] = useState<Profile[]>([])
  const [allGrades, setAllGrades] = useState<StudentGrade[]>([])
  const [allProgress, setAllProgress] = useState<LessonProgress[]>([])
  const [gradeSearch, setGradeSearch] = useState('')
  const [isLoading, setIsLoading] = useState(true)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [lockingSubId, setLockingSubId] = useState<string | null>(null)
  const [nowTs, setNowTs] = useState(() => Date.now())
  const [reviewDirty, setReviewDirty] = useState(false)
  const [pendingSwitchAction, setPendingSwitchAction] = useState<
    (() => void) | null
  >(null)

  const cleanupTriggeredRef = useRef(false)
  const workspacePanelRef = useRef<HTMLDivElement | null>(null)

  const canRunCleanup =
    currentUser.role === 'teacher' || currentUser.role === 'admin'
  const isFullReviewer =
    currentUser.role === 'supervisor' ||
    currentUser.role === 'teacher' ||
    currentUser.role === 'admin'

  useEffect(() => {
    if (cleanupTriggeredRef.current || !supabase || !canRunCleanup) return
    cleanupTriggeredRef.current = true
    void supabase.rpc('cleanup_expired_audio').then(({ data }) => {
      if (Array.isArray(data) && data.length > 0) {
        void removeRecitationFiles(data as string[])
      }
    })
  }, [canRunCleanup])

  const fetchData = useCallback(async () => {
    if (!supabase) return
    setIsLoading(true)

    const isAdminUser = currentUser.role === 'admin'
    const myGender = currentUser.gender ?? 'male'

    const [subsRes, studentsRes, gradesRes, progressRes] = await Promise.all([
      supabase
        .from('submissions')
        .select(
          '*, student:profiles!student_id(id, full_name, phone, points, gender), lesson:lessons!lesson_id(id, title, level_order, chapter_id), reviewer:profiles!reviewed_by(id, full_name, role, gender)'
        )
        .order('created_at', { ascending: true }),
      supabase
        .from('profiles')
        .select('*')
        .eq('role', 'student')
        .eq('is_active', true)
        .order('full_name', { ascending: true }),
      supabase
        .from('student_grades')
        .select(
          '*, student:profiles!student_id(id, full_name, phone, points, gender), lesson:lessons!lesson_id(id, title, level_order, chapter_id), grader:profiles!graded_by(id, full_name, role, gender)'
        )
        .order('graded_at', { ascending: false }),
      supabase.from('lesson_progress').select('*'),
    ])

    if (subsRes.error) {
      showToast(`تعذر تحميل التلاوات: ${subsRes.error.message}`, 'error')
    } else if (subsRes.data) {
      const rawSubs = subsRes.data as unknown as Submission[]
      setSubmissions(
        isAdminUser
          ? rawSubs
          : rawSubs.filter((s) => (s.student?.gender ?? 'male') === myGender)
      )
    }
    if (!studentsRes.error && studentsRes.data) {
      const rawStudents = studentsRes.data as Profile[]
      setStudents(
        isAdminUser
          ? rawStudents
          : rawStudents.filter((st) => (st.gender ?? 'male') === myGender)
      )
    }
    if (!gradesRes.error && gradesRes.data) {
      const rawGrades = gradesRes.data as unknown as StudentGrade[]
      setAllGrades(
        isAdminUser
          ? rawGrades
          : rawGrades.filter((g) => (g.student?.gender ?? 'male') === myGender)
      )
    }
    if (!progressRes.error && progressRes.data) {
      setAllProgress(progressRes.data as LessonProgress[])
    }
    setIsLoading(false)
  }, [showToast, currentUser.role, currentUser.gender])

  useEffect(() => {
    void fetchData()
  }, [fetchData])

  // Live Realtime lock synchronization + 25s fallback refresh
  useEffect(() => {
    if (!supabase) return
    const channel = supabase
      .channel('submissions-review-locks')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'submissions' },
        () => {
          setNowTs(Date.now())
          void fetchData()
        }
      )
      .subscribe()

    const interval = window.setInterval(() => {
      setNowTs(Date.now())
      void fetchData()
    }, 25000)

    return () => {
      window.clearInterval(interval)
      void supabase?.removeChannel(channel)
    }
  }, [fetchData])

  const guardUnsavedReview = (action: () => void) => {
    if (reviewDirty) {
      setPendingSwitchAction(() => action)
      return
    }
    action()
  }

  const handleStartReview = async (sub: Submission) => {
    if (!supabase) return
    const lockOwnerName = getStudentLessonLockOwner(
      sub,
      submissions,
      currentUser.id,
      nowTs
    )
    if (lockOwnerName) {
      showToast(
        `هذا الطالب قيد المراجعة الآن في هذا الدرس بواسطة الشيخ ${lockOwnerName}`,
        'warning'
      )
      return
    }

    const proceed = async () => {
      if (sub.status === 'approved' || sub.status === 'needs_revision') {
        setSelectedId(sub.id)
        if (window.innerWidth < 1024) {
          workspacePanelRef.current?.scrollIntoView({ behavior: 'smooth' })
        }
        return
      }

      setLockingSubId(sub.id)
      try {
        const { data, error } = await supabase!.rpc('acquire_submission_lock', {
          p_submission_id: sub.id,
        })

        if (error) {
          showToast(`تعذر حجز التسجيل للمراجعة: ${error.message}`, 'error')
          return
        }

        const result = data as {
          acquired: boolean
          locked_by: string | null
          locked_by_name: string | null
          locked_at: string | null
        }

        if (!result?.acquired) {
          showToast(
            `التسجيل قيد المراجعة الآن بواسطة الشيخ ${result?.locked_by_name || ''}`,
            'warning'
          )
          await fetchData()
          return
        }

        setSubmissions((prev) =>
          prev.map((item) =>
            item.id === sub.id
              ? {
                  ...item,
                  locked_by: result.locked_by,
                  locked_by_name: result.locked_by_name,
                  locked_at: result.locked_at,
                }
              : item
          )
        )
        setSelectedId(sub.id)
        if (window.innerWidth < 1024) {
          workspacePanelRef.current?.scrollIntoView({ behavior: 'smooth' })
        }
      } finally {
        setLockingSubId(null)
      }
    }

    guardUnsavedReview(() => void proceed())
  }

  const handleReleaseLock = async (submissionId: string) => {
    if (!supabase) return
    await supabase.rpc('release_submission_lock', {
      p_submission_id: submissionId,
    })
    setReviewDirty(false)
    setSelectedId(null)
    showToast('تم إلغاء حجز المراجعة وأصبح التسجيل متاحاً لباقي الشيوخ', 'info')
    await fetchData()
  }

  useEffect(() => {
    if (!focusedSubmissionId || submissions.length === 0) return
    const target = submissions.find((s) => s.id === focusedSubmissionId)
    if (target) {
      setSection('by_lesson')
      setSelectedChapterId(target.lesson?.chapter_id ?? 'all')
      setSelectedLessonId(target.lesson_id)
      setStudentViewTab(
        target.status === 'pending' || target.status === 'supervisor_checked'
          ? 'pending'
          : 'history'
      )
      setSelectedId(target.id)
      onClearFocusedSubmission?.()
    }
  }, [focusedSubmissionId, submissions, onClearFocusedSubmission])

  // Global top stats across platform
  const globalStats = useMemo(() => {
    const pendingCount = submissions.filter(
      (s) => s.status === 'pending' || s.status === 'supervisor_checked'
    ).length
    const approvedCount = submissions.filter((s) => s.status === 'approved').length
    const needsRevisionCount = submissions.filter(
      (s) => s.status === 'needs_revision'
    ).length
    const aLessons = lessons.filter(
      (l) =>
        isAssignmentItem(l) ||
        l.has_assignment ||
        submissions.some((s) => s.lesson_id === l.id)
    )
    let missingCount = 0
    for (const al of aLessons) {
      const recIds = new Set(
        submissions.filter((s) => s.lesson_id === al.id).map((s) => s.student_id)
      )
      missingCount += Math.max(0, students.length - recIds.size)
    }
    return { pendingCount, approvedCount, needsRevisionCount, missingCount }
  }, [submissions, lessons, students])

  // Filtered global queue
  const filteredGlobalQueue = useMemo(() => {
    const q = queueSearch.trim().toLowerCase()
    const list = submissions.filter((s) => {
      if (queueStatusFilter === 'pending') {
        if (s.status !== 'pending' && s.status !== 'supervisor_checked') {
          return false
        }
      } else if (
        queueStatusFilter !== 'all' &&
        s.status !== queueStatusFilter
      ) {
        return false
      }
      if (queueLessonFilter !== 'all' && s.lesson_id !== queueLessonFilter) {
        return false
      }
      if (q) {
        const match =
          (s.student?.full_name ?? '').toLowerCase().includes(q) ||
          (s.student?.phone ?? '').toLowerCase().includes(q) ||
          (s.lesson?.title ?? '').toLowerCase().includes(q)
        if (!match) return false
      }
      return true
    })

    return list.slice().sort((a, b) => {
      const ta = new Date(a.created_at).getTime()
      const tb = new Date(b.created_at).getTime()
      return queueSort === 'oldest' ? ta - tb : tb - ta
    })
  }, [submissions, queueSearch, queueStatusFilter, queueLessonFilter, queueSort])

  const totalQueuePages = Math.max(1, Math.ceil(filteredGlobalQueue.length / PAGE_SIZE))
  const safeQueuePage = Math.min(queuePage, totalQueuePages)
  const paginatedGlobalQueue = filteredGlobalQueue.slice(
    (safeQueuePage - 1) * PAGE_SIZE,
    safeQueuePage * PAGE_SIZE
  )

  const visibleLessons = useMemo(() => {
    const list =
      selectedChapterId === 'all'
        ? lessons
        : lessons.filter((l) => l.chapter_id === selectedChapterId)
    return list
      .slice()
      .sort(
        (a, b) =>
          (a.order_index || a.level_order) - (b.order_index || b.level_order)
      )
  }, [lessons, selectedChapterId])

  const assignmentLessons = useMemo(
    () =>
      visibleLessons.filter(
        (l) =>
          isAssignmentItem(l) ||
          l.has_assignment ||
          submissions.some((s) => s.lesson_id === l.id)
      ),
    [visibleLessons, submissions]
  )
  const normalLessons = useMemo(
    () => visibleLessons.filter(isEducationalLesson),
    [visibleLessons]
  )

  const effectiveLessonId = selectedLessonId
  const lessonScopedSubmissions = useMemo(
    () =>
      effectiveLessonId
        ? submissions.filter((s) => s.lesson_id === effectiveLessonId)
        : [],
    [submissions, effectiveLessonId]
  )
  const pendingInLesson = useMemo(
    () =>
      lessonScopedSubmissions.filter(
        (s) => s.status === 'pending' || s.status === 'supervisor_checked'
      ),
    [lessonScopedSubmissions]
  )
  const historyInLesson = useMemo(
    () =>
      lessonScopedSubmissions
        .filter((s) => s.status === 'approved' || s.status === 'needs_revision')
        .slice()
        .sort(
          (a, b) =>
            new Date(b.reviewed_at || b.created_at).getTime() -
            new Date(a.reviewed_at || a.created_at).getTime()
        ),
    [lessonScopedSubmissions]
  )
  const unrecordedStudents = useMemo(() => {
    if (!effectiveLessonId) return []
    const recordedIds = new Set(lessonScopedSubmissions.map((s) => s.student_id))
    return students.filter((st) => !recordedIds.has(st.id))
  }, [effectiveLessonId, lessonScopedSubmissions, students])

  const progressByStudentInLesson = useMemo(() => {
    const map = new Map<string, LessonProgress>()
    if (!effectiveLessonId) return map
    for (const p of allProgress) {
      if (p.lesson_id === effectiveLessonId) map.set(p.user_id, p)
    }
    return map
  }, [allProgress, effectiveLessonId])

  const watchedStudents = useMemo(
    () =>
      effectiveLessonId
        ? students.filter(
            (st) => progressByStudentInLesson.get(st.id)?.completed === true
          )
        : [],
    [effectiveLessonId, students, progressByStudentInLesson]
  )
  const unwatchedStudents = useMemo(
    () =>
      effectiveLessonId
        ? students.filter(
            (st) => progressByStudentInLesson.get(st.id)?.completed !== true
          )
        : [],
    [effectiveLessonId, students, progressByStudentInLesson]
  )

  const displayedLessonSubmissions =
    studentViewTab === 'pending' ? pendingInLesson : historyInLesson

  const activeSubmission = useMemo(() => {
    const pool =
      section === 'all_queue' ? filteredGlobalQueue : displayedLessonSubmissions
    if (!selectedId || pool.length === 0) return null
    const found = pool.find((s) => s.id === selectedId) ?? null
    if (!found) return null
    if (
      (found.status === 'pending' || found.status === 'supervisor_checked') &&
      getStudentLessonLockOwner(found, submissions, currentUser.id, nowTs) !==
        null
    ) {
      return null
    }
    return found
  }, [
    section,
    filteredGlobalQueue,
    displayedLessonSubmissions,
    selectedId,
    submissions,
    currentUser.id,
    nowTs,
  ])

  const currentLessonObj =
    lessons.find((l) => l.id === effectiveLessonId) ?? null

  const filteredGrades = useMemo(() => {
    const q = gradeSearch.trim().toLowerCase()
    return allGrades.filter((g) => {
      if (gradeLessonFilter !== 'all' && g.lesson_id !== gradeLessonFilter) {
        return false
      }
      if (!q) return true
      return (
        (g.student?.full_name ?? '').toLowerCase().includes(q) ||
        (g.student?.phone ?? '').toLowerCase().includes(q) ||
        (g.lesson?.title ?? '').toLowerCase().includes(q)
      )
    })
  }, [allGrades, gradeLessonFilter, gradeSearch])

  const exportGradesToExcel = () => {
    if (filteredGrades.length === 0) {
      showToast('لا توجد درجات لتصديرها حالياً', 'warning')
      return
    }
    const escapeCsv = (val: string | number | null | undefined) => {
      const str = String(val ?? '').replace(/"/g, '""')
      return `"${str}"`
    }

    const headers = [
      'اسم الطالب',
      'رقم الموبايل',
      'الباب',
      'الدرس',
      'الدرجة',
      'الدرجة العظمى',
      'التقييم',
      'المصحح',
      'الملاحظات',
      'تاريخ التقييم',
    ]

    const rows = filteredGrades.map((g) => {
      const chName =
        chapters.find((c) => c.id === g.lesson?.chapter_id)?.title ?? 'عام'
      return [
        escapeCsv(g.student?.full_name),
        escapeCsv(g.student?.phone),
        escapeCsv(chName),
        escapeCsv(g.lesson?.title),
        escapeCsv(g.score),
        escapeCsv(g.max_score),
        escapeCsv(STATUS_META[g.status].label),
        escapeCsv(g.grader?.full_name ?? 'الشيخ'),
        escapeCsv(g.notes ?? ''),
        escapeCsv(formatArabicDate(g.graded_at)),
      ].join(',')
    })

    const csvContent = '\uFEFF' + [headers.join(','), ...rows].join('\n')
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `درجات_طلاب_سراج_${new Date().toISOString().slice(0, 10)}.csv`
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    URL.revokeObjectURL(url)
    showToast('تم تصدير ملف الدرجات بصيغة Excel بنجاح', 'success')
  }

  const renderSubmissionCard = (sub: Submission, showLessonName = false) => {
    const isSelected = activeSubmission?.id === sub.id
    const statusMeta = STATUS_META[sub.status]
    const isPendingItem =
      sub.status === 'pending' || sub.status === 'supervisor_checked'
    const lockOwnerName = isPendingItem
      ? getStudentLessonLockOwner(sub, submissions, currentUser.id, nowTs)
      : null
    const lockedOther = Boolean(lockOwnerName)
    const lockedMe =
      isPendingItem &&
      sub.locked_by === currentUser.id &&
      isLockActive(sub.locked_at, nowTs)

    return (
      <div
        key={sub.id}
        className={`w-full text-right p-4 rounded-2xl border transition-all space-y-2.5 ${
          lockedOther
            ? 'bg-slate-100/90 border-slate-200 opacity-70 cursor-not-allowed'
            : isSelected
              ? 'bg-emerald-50/75 border-[#145B36] ring-2 ring-[#145B36]/15'
              : 'bg-[#F8F7F3]/70 border-[#E5E2D9] hover:border-[#C6A334]'
        }`}
      >
        <div className="flex items-start justify-between gap-2 flex-wrap">
          <div className="min-w-0">
            <p className="font-bold text-sm sm:text-base text-[#202B24] truncate">
              {sub.student?.full_name || 'طالب'}
            </p>
            <p className="text-xs text-[#526058] flex items-center gap-1 mt-0.5">
              <Phone className="w-3 h-3" />
              <span dir="ltr">{sub.student?.phone}</span>
            </p>
          </div>
          <StatusBadge
            label={statusMeta.label}
            badgeClass={statusMeta.badgeClass}
            dotColor={statusMeta.dotColor}
          />
        </div>

        <div className="flex items-center justify-between text-xs text-[#526058] pt-1 border-t border-[#E5E2D9]/80 gap-2">
          {showLessonName && (
            <span className="font-semibold text-[#202B24] truncate max-w-[60%]">
              {sub.lesson?.title || 'واجب تجويد'}
            </span>
          )}
          <span className="shrink-0">{formatArabicDate(sub.created_at)}</span>
        </div>

        {lockedOther ? (
          <div className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-amber-100/80 border border-amber-300 text-amber-950 text-xs font-bold">
            <Lock className="w-3.5 h-3.5 shrink-0" />
            <span>قيد المراجعة الآن بواسطة الشيخ {lockOwnerName || 'آخر'}</span>
          </div>
        ) : (
          <button
            type="button"
            disabled={lockingSubId === sub.id}
            onClick={() => void handleStartReview(sub)}
            className={`w-full inline-flex items-center justify-center gap-2 py-2.5 min-h-[42px] rounded-xl text-xs sm:text-sm font-bold transition-colors cursor-pointer ${
              lockedMe || isSelected
                ? 'bg-[#145B36] text-white'
                : 'bg-white border border-[#145B36]/40 text-[#145B36] hover:bg-[#145B36] hover:text-white'
            }`}
          >
            {lockingSubId === sub.id ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Play className="w-4 h-4" />
            )}
            {lockedMe
              ? 'متابعة التصحيح (محجوز لك)'
              : isPendingItem
                ? 'بدء التصحيح'
                : 'عرض تفاصيل التصحيح'}
          </button>
        )}
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="لوحة تصحيح الواجبات والتلاوات"
        subtitle="راجع تلاوات الطلاب، أضف ملاحظات زمنية وردوداً صوتية، وتابع نسب المشاهدة والدرجات"
        icon={<ClipboardCheck className="w-6 h-6" />}
      />

      {/* Clickable Top Stat Filter Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <StatCard
          label="بانتظار التصحيح"
          value={globalStats.pendingCount}
          tone="gold"
          active={section === 'all_queue' && queueStatusFilter === 'pending'}
          onClick={() =>
            guardUnsavedReview(() => {
              setSection('all_queue')
              setQueueStatusFilter('pending')
              setQueuePage(1)
              setSelectedId(null)
            })
          }
          icon={<Clock className="w-4 h-4" />}
        />
        <StatCard
          label="تم التصحيح (معتمد)"
          value={globalStats.approvedCount}
          tone="emerald"
          active={section === 'all_queue' && queueStatusFilter === 'approved'}
          onClick={() =>
            guardUnsavedReview(() => {
              setSection('all_queue')
              setQueueStatusFilter('approved')
              setQueuePage(1)
              setSelectedId(null)
            })
          }
          icon={<CheckCircle2 className="w-4 h-4" />}
        />
        <StatCard
          label="يحتاج إلى إعادة"
          value={globalStats.needsRevisionCount}
          tone="rose"
          active={
            section === 'all_queue' && queueStatusFilter === 'needs_revision'
          }
          onClick={() =>
            guardUnsavedReview(() => {
              setSection('all_queue')
              setQueueStatusFilter('needs_revision')
              setQueuePage(1)
              setSelectedId(null)
            })
          }
          icon={<RotateCcw className="w-4 h-4" />}
        />
        <StatCard
          label="لم يتم التسليم"
          value={globalStats.missingCount}
          helper="إجمالي غير المسلّم في دروس الواجب"
          tone="neutral"
          active={section === 'by_lesson' && !effectiveLessonId}
          onClick={() =>
            guardUnsavedReview(() => {
              setSection('by_lesson')
              setSelectedLessonId(null)
              setSelectedId(null)
            })
          }
          icon={<UserX className="w-4 h-4" />}
        />
      </div>

      {/* Mode Switcher Pills (Faithful to screen_2_Correction.html) */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() =>
            guardUnsavedReview(() => {
              setSection('all_queue')
              setSelectedId(null)
            })
          }
          className={`inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] rounded-[22px] text-[14px] font-semibold transition-colors cursor-pointer ${
            section === 'all_queue'
              ? 'bg-[#35482A] text-[#F6F1E3]'
              : 'bg-[#EADFC4] text-[#35482A] hover:opacity-90'
          }`}
        >
          <ListFilter className="w-4 h-4" />
          كل المنتظر ({globalStats.pendingCount})
        </button>

        <button
          type="button"
          onClick={() =>
            guardUnsavedReview(() => {
              setSection('by_lesson')
              setSelectedId(null)
            })
          }
          className={`inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] rounded-[22px] text-[14px] font-semibold transition-colors cursor-pointer ${
            section === 'by_lesson'
              ? 'bg-[#35482A] text-[#F6F1E3]'
              : 'bg-[#EADFC4] text-[#35482A] hover:opacity-90'
          }`}
        >
          <Layers className="w-4 h-4" />
          حسب الباب والدرس
        </button>

        <button
          type="button"
          onClick={() =>
            guardUnsavedReview(() => {
              setSection('grades')
              setSelectedId(null)
            })
          }
          className={`inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] rounded-[22px] text-[14px] font-semibold transition-colors cursor-pointer ${
            section === 'grades'
              ? 'bg-[#35482A] text-[#F6F1E3]'
              : 'bg-[#EADFC4] text-[#35482A] hover:opacity-90'
          }`}
        >
          <FileSpreadsheet className="w-4 h-4" />
          سجل الدرجات (Excel)
        </button>
      </div>

      {/* SECTION 1: GRADES LOG (Desktop Table + Mobile Cards) */}
      {section === 'grades' && (
        <div className="bg-white rounded-3xl border border-[#E5E2D9] shadow-2xs p-5 sm:p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#EFECE4] pb-4">
            <div>
              <h2 className="text-lg font-extrabold text-[#202B24]">
                سجل درجات جميع الطلاب ({filteredGrades.length})
              </h2>
              <p className="text-xs sm:text-sm text-[#526058] mt-0.5">
                جميع الدرجات محفوظة بشكل دائم ويمكن تصديرها لملف Excel بضغطة زر
              </p>
            </div>

            <button
              type="button"
              onClick={exportGradesToExcel}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 min-h-[46px] rounded-xl bg-[#145B36] text-white font-bold text-sm hover:bg-[#1D7548] transition-colors cursor-pointer"
            >
              <FileSpreadsheet className="w-4 h-4 text-[#FDE68A]" />
              تصدير إلى Excel
            </button>
          </div>

          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1 sm:max-w-xs">
              <Search className="w-4 h-4 text-[#526058] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={gradeSearch}
                onChange={(e) => setGradeSearch(e.target.value)}
                placeholder="ابحث باسم الطالب أو رقم الموبايل أو الدرس..."
                aria-label="ابحث في سجل الدرجات"
                className="w-full pr-10 pl-4 py-2.5 min-h-[44px] rounded-xl border border-[#CFCBC0] focus:border-[#145B36] outline-none text-sm"
              />
            </div>

            <select
              value={gradeLessonFilter}
              aria-label="تصفية الدرجات حسب الدرس"
              onChange={(e) => setGradeLessonFilter(e.target.value)}
              className="px-3.5 py-2.5 min-h-[44px] rounded-xl border border-[#CFCBC0] bg-[#F8F7F3] text-sm font-bold"
            >
              <option value="all">كل الدروس</option>
              {lessons.map((l) => (
                <option key={l.id} value={l.id}>
                  الدرس {l.order_index || l.level_order}: {l.title}
                </option>
              ))}
            </select>
          </div>

          {filteredGrades.length === 0 ? (
            <EmptyState
              icon={<FileSpreadsheet className="w-6 h-6" />}
              title="لم نجد درجات مطابقة لبحثك."
              action={
                (gradeSearch || gradeLessonFilter !== 'all') && (
                  <button
                    type="button"
                    onClick={() => {
                      setGradeSearch('')
                      setGradeLessonFilter('all')
                    }}
                    className="px-4 py-2 min-h-[42px] rounded-xl bg-[#145B36] text-white text-sm font-bold cursor-pointer"
                  >
                    إزالة الفلاتر
                  </button>
                )
              }
            />
          ) : (
            <>
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-right border-collapse">
                  <thead>
                    <tr className="border-b border-[#E5E2D9] text-sm text-[#526058]">
                      <th className="py-3 px-3 font-bold">الطالب</th>
                      <th className="py-3 px-3 font-bold">رقم الموبايل</th>
                      <th className="py-3 px-3 font-bold">الدرس</th>
                      <th className="py-3 px-3 font-bold">الدرجة</th>
                      <th className="py-3 px-3 font-bold">التقييم</th>
                      <th className="py-3 px-3 font-bold">المصحح</th>
                      <th className="py-3 px-3 font-bold">التاريخ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EFECE4] text-sm">
                    {filteredGrades.map((g) => {
                      const meta = STATUS_META[g.status]
                      return (
                        <tr key={g.id} className="hover:bg-[#F8F7F3]/70">
                          <td className="py-3 px-3 font-bold text-[#202B24]">
                            {g.student?.full_name || 'طالب'}
                          </td>
                          <td className="py-3 px-3 font-mono text-xs text-[#526058]">
                            <span dir="ltr">{g.student?.phone}</span>
                          </td>
                          <td className="py-3 px-3 font-semibold text-[#202B24]">
                            {g.lesson?.title || 'درس'}
                          </td>
                          <td className="py-3 px-3 font-mono font-extrabold text-[#145B36]">
                            {g.score} / {g.max_score}
                          </td>
                          <td className="py-3 px-3">
                            <StatusBadge
                              label={meta.label}
                              badgeClass={meta.badgeClass}
                              dotColor={meta.dotColor}
                            />
                          </td>
                          <td className="py-3 px-3 text-[#526058]">
                            {g.grader?.full_name || 'الشيخ'}
                          </td>
                          <td className="py-3 px-3 text-xs text-[#526058] whitespace-nowrap">
                            {formatArabicDate(g.graded_at)}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile Grade Cards */}
              <div className="md:hidden space-y-3">
                {filteredGrades.map((g) => {
                  const meta = STATUS_META[g.status]
                  return (
                    <article
                      key={g.id}
                      className="rounded-2xl border border-[#E5E2D9] bg-[#F8F7F3]/70 p-4 space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <h3 className="font-bold text-base text-[#202B24]">
                            {g.student?.full_name || 'طالب'}
                          </h3>
                          <p className="text-xs text-[#526058]">
                            {g.lesson?.title || 'درس'}
                          </p>
                        </div>
                        <span className="font-mono font-extrabold text-[#145B36]">
                          {g.score}/{g.max_score}
                        </span>
                      </div>
                      <StatusBadge
                        label={meta.label}
                        badgeClass={meta.badgeClass}
                        dotColor={meta.dotColor}
                      />
                      <div className="flex items-center justify-between text-xs text-[#526058] pt-1">
                        <span>المصحح: {g.grader?.full_name || 'الشيخ'}</span>
                        <span>{formatArabicDate(g.graded_at)}</span>
                      </div>
                    </article>
                  )
                })}
              </div>
            </>
          )}
        </div>
      )}

      {/* SECTION 2: GLOBAL ALL-SUBMISSIONS QUEUE WITH SEARCH, FILTER, SORT, PAGINATION */}
      {section === 'all_queue' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 bg-white rounded-3xl border border-[#E5E2D9] shadow-2xs p-4 sm:p-5 space-y-4 h-fit">
            <SearchFilterBar
              embedded
              searchQuery={queueSearch}
              onSearchChange={(val) => {
                setQueueSearch(val)
                setQueuePage(1)
              }}
              searchPlaceholder="ابحث باسم الطالب أو الموبايل أو الواجب..."
              searchAriaLabel="ابحث في الواجبات المرسلة"
              activeFilterCount={
                (queueStatusFilter !== 'all' ? 1 : 0) +
                (queueLessonFilter !== 'all' ? 1 : 0) +
                (queueSort !== 'oldest' ? 1 : 0)
              }
              activeFilterLabel={
                queueStatusFilter === 'pending'
                  ? 'بانتظار التصحيح'
                  : queueStatusFilter === 'approved'
                    ? 'تم التصحيح'
                    : queueStatusFilter === 'needs_revision'
                      ? 'يحتاج إعادة'
                      : queueLessonFilter !== 'all'
                        ? 'مصفّى حسب الواجب'
                        : queueSort === 'newest'
                          ? 'الأحدث أولاً'
                          : undefined
              }
              onClearFilters={() => {
                setQueueStatusFilter('all')
                setQueueLessonFilter('all')
                setQueueSort('oldest')
                setQueuePage(1)
              }}
              filterContent={
                <div className="space-y-2">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <select
                      value={queueStatusFilter}
                      aria-label="تصفية حسب حالة التصحيح"
                      onChange={(e) => {
                        setQueueStatusFilter(
                          e.target.value as typeof queueStatusFilter
                        )
                        setQueuePage(1)
                      }}
                      className="px-3 py-2 min-h-[42px] rounded-xl border border-[#CFCBC0] bg-[#F8F7F3] text-xs sm:text-sm font-bold"
                    >
                      <option value="all">كل الحالات</option>
                      <option value="pending">بانتظار التصحيح</option>
                      <option value="approved">تم التصحيح (معتمد)</option>
                      <option value="needs_revision">يحتاج إعادة تسليم</option>
                    </select>

                    <select
                      value={queueSort}
                      aria-label="ترتيب حسب تاريخ الإرسال"
                      onChange={(e) =>
                        setQueueSort(e.target.value as 'oldest' | 'newest')
                      }
                      className="px-3 py-2 min-h-[42px] rounded-xl border border-[#CFCBC0] bg-[#F8F7F3] text-xs sm:text-sm font-bold"
                    >
                      <option value="oldest">الأقدم أولاً (أولوية)</option>
                      <option value="newest">الأحدث أولاً</option>
                    </select>
                  </div>

                  <select
                    value={queueLessonFilter}
                    aria-label="تصفية حسب الواجب أو الدرس"
                    onChange={(e) => {
                      setQueueLessonFilter(e.target.value)
                      setQueuePage(1)
                    }}
                    className="w-full px-3 py-2 min-h-[42px] rounded-xl border border-[#CFCBC0] bg-[#F8F7F3] text-xs sm:text-sm font-bold"
                  >
                    <option value="all">كل الواجبات والدروس</option>
                    {lessons
                      .filter(
                        (l) =>
                          isAssignmentItem(l) ||
                          l.has_assignment ||
                          submissions.some((s) => s.lesson_id === l.id)
                      )
                      .map((l) => (
                        <option key={l.id} value={l.id}>
                          {isAssignmentItem(l) ? 'واجب' : 'الدرس'}{' '}
                          {l.order_index || l.level_order}: {l.title}
                        </option>
                      ))}
                  </select>
                </div>
              }
            />

            {isLoading ? (
              <div className="space-y-3">
                {[1, 2, 3].map((n) => (
                  <div
                    key={n}
                    className="h-24 rounded-2xl bg-slate-100 animate-pulse"
                  />
                ))}
              </div>
            ) : paginatedGlobalQueue.length === 0 ? (
              <EmptyState
                icon={<Search className="w-6 h-6" />}
                title="لم نجد نتائج مطابقة."
                action={
                  <button
                    type="button"
                    onClick={() => {
                      setQueueSearch('')
                      setQueueStatusFilter('all')
                      setQueueLessonFilter('all')
                    }}
                    className="px-4 py-2 min-h-[42px] rounded-xl bg-[#145B36] text-white text-sm font-bold cursor-pointer"
                  >
                    إزالة الفلاتر
                  </button>
                }
              />
            ) : (
              <div className="space-y-2.5 max-h-[650px] overflow-y-auto pl-1">
                {paginatedGlobalQueue.map((sub) =>
                  renderSubmissionCard(sub, true)
                )}
              </div>
            )}

            {totalQueuePages > 1 && (
              <div className="flex items-center justify-between pt-2 border-t border-[#EFECE4]">
                <button
                  type="button"
                  disabled={safeQueuePage <= 1}
                  onClick={() => setQueuePage((p) => Math.max(1, p - 1))}
                  className="inline-flex items-center gap-1 px-3 py-2 min-h-[40px] rounded-xl border border-[#CFCBC0] text-xs font-bold disabled:opacity-40 cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" />
                  السابق
                </button>
                <span className="text-xs font-bold text-[#526058]">
                  صفحة {safeQueuePage} من {totalQueuePages}
                </span>
                <button
                  type="button"
                  disabled={safeQueuePage >= totalQueuePages}
                  onClick={() =>
                    setQueuePage((p) => Math.min(totalQueuePages, p + 1))
                  }
                  className="inline-flex items-center gap-1 px-3 py-2 min-h-[40px] rounded-xl border border-[#CFCBC0] text-xs font-bold disabled:opacity-40 cursor-pointer"
                >
                  التالي
                  <ChevronLeft className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>

          <div
            ref={workspacePanelRef}
            className="lg:col-span-7 bg-white rounded-3xl border border-[#E5E2D9] shadow-2xs p-5 sm:p-6"
          >
            {!activeSubmission ? (
              <EmptyState
                icon={<ClipboardCheck className="w-7 h-7" />}
                title="اختر تلاوة لبدء التصحيح"
                description="اضغط على «بدء التصحيح» لأي تسجيل من القائمة لعرض المشغل الصوتي والملاحظات الزمنية."
              />
            ) : (
              <SubmissionReviewPanel
                key={activeSubmission.id}
                submission={activeSubmission}
                currentUser={currentUser}
                isFullReviewer={isFullReviewer}
                onDirtyChange={setReviewDirty}
                onSaved={async () => {
                  setSelectedId(null)
                  await fetchData()
                }}
                onReleaseLock={handleReleaseLock}
              />
            )}
          </div>
        </div>
      )}

      {/* SECTION 3: BY CHAPTER & LESSON (PRESERVES SEPARATED ASSIGNMENT VS NORMAL LESSONS) */}
      {section === 'by_lesson' && !effectiveLessonId && (
        <div className="space-y-5">
          <div className="bg-white rounded-3xl border border-[#E5E2D9] shadow-2xs p-5 space-y-4">
            <div className="flex items-center gap-2.5">
              <Layers className="w-5 h-5 text-[#145B36]" />
              <div>
                <h2 className="font-bold text-base text-[#202B24]">
                  اختر الباب ثم اختر الدرس المراد تصحيحه أو متابعة مشاهدته
                </h2>
                <p className="text-xs sm:text-sm text-[#526058]">
                  تم فصل دروس الواجبات الصوتية عن دروس الشرح العادية لسهولة المتابعة
                </p>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              {chapters.map((ch) => {
                const chLessonIds = new Set(
                  lessons.filter((l) => l.chapter_id === ch.id).map((l) => l.id)
                )
                const chPending = submissions.filter(
                  (s) =>
                    chLessonIds.has(s.lesson_id) &&
                    (s.status === 'pending' || s.status === 'supervisor_checked')
                ).length
                const isSelected = selectedChapterId === ch.id

                return (
                  <button
                    key={ch.id}
                    type="button"
                    onClick={() => {
                      setSelectedChapterId(ch.id)
                      setSelectedLessonId(null)
                      setSelectedId(null)
                    }}
                    className={`inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] rounded-2xl text-sm font-bold border transition-all cursor-pointer ${
                      isSelected
                        ? 'bg-[#145B36] text-white border-[#145B36]'
                        : 'bg-[#F8F7F3] text-[#202B24] border-[#E5E2D9] hover:border-[#C6A334]'
                    }`}
                  >
                    <BookOpen className="w-4 h-4 text-[#C6A334]" />
                    <span>باب {ch.title}</span>
                    {chPending > 0 && (
                      <span
                        className={`px-2 py-0.5 rounded-full text-xs font-extrabold ${
                          isSelected
                            ? 'bg-[#C6A334] text-[#202B24]'
                            : 'bg-amber-100 text-amber-950'
                        }`}
                      >
                        {chPending}
                      </span>
                    )}
                  </button>
                )
              })}

              <button
                type="button"
                onClick={() => {
                  setSelectedChapterId('all')
                  setSelectedLessonId(null)
                  setSelectedId(null)
                }}
                className={`inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] rounded-2xl text-sm font-bold border transition-all cursor-pointer ${
                  selectedChapterId === 'all'
                    ? 'bg-[#145B36] text-white border-[#145B36]'
                    : 'bg-[#F8F7F3] text-[#526058] border-[#E5E2D9] hover:border-[#C6A334]'
                }`}
              >
                جميع الأبواب
              </button>
            </div>
          </div>

          {visibleLessons.length === 0 ? (
            <EmptyState
              icon={<BookOpen className="w-7 h-7" />}
              title="لا توجد دروس في هذا الباب بعد."
            />
          ) : (
            <div className="space-y-6">
              {/* Assignment Lessons */}
              <div className="bg-white rounded-3xl border-2 border-[#145B36]/25 shadow-2xs p-5 space-y-3.5">
                <div className="flex items-center justify-between flex-wrap gap-2 border-b border-[#EFECE4] pb-3">
                  <h3 className="font-extrabold text-base text-[#145B36]">
                    دروس تحتوي على واجب تلاوة للتصحيح ({assignmentLessons.length})
                  </h3>
                  <span className="text-xs sm:text-sm text-[#526058]">
                    اضغط على أي درس لتصحيح التلاوات ورصد الدرجات
                  </span>
                </div>

                {assignmentLessons.length === 0 ? (
                  <p className="text-center py-6 text-sm text-[#526058] bg-[#F8F7F3] rounded-2xl">
                    لا توجد دروس عليها واجب تلاوة في هذا الباب حالياً.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {assignmentLessons.map((lesson) => {
                      const lessonSubs = submissions.filter(
                        (s) => s.lesson_id === lesson.id
                      )
                      const pendingCount = lessonSubs.filter(
                        (s) =>
                          s.status === 'pending' ||
                          s.status === 'supervisor_checked'
                      ).length
                      const reviewedCount = lessonSubs.filter(
                        (s) =>
                          s.status === 'approved' ||
                          s.status === 'needs_revision'
                      ).length
                      const recordedIds = new Set(
                        lessonSubs.map((s) => s.student_id)
                      )
                      const unrecordedCount = students.filter(
                        (st) => !recordedIds.has(st.id)
                      ).length
                      const watchedIds = new Set(
                        allProgress
                          .filter(
                            (p) => p.lesson_id === lesson.id && p.completed
                          )
                          .map((p) => p.user_id)
                      )
                      const watchedCount = students.filter((st) =>
                        watchedIds.has(st.id)
                      ).length

                      return (
                        <button
                          key={lesson.id}
                          type="button"
                          onClick={() => {
                            setSelectedLessonId(lesson.id)
                            setSelectedId(null)
                            setStudentViewTab('pending')
                          }}
                          className="w-full text-right p-4 rounded-2xl border border-[#E5E2D9] bg-[#F8F7F3]/80 hover:bg-emerald-50/60 hover:border-[#145B36] transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-3 group cursor-pointer"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <span className="px-3 py-1.5 rounded-xl bg-[#145B36] text-[#FDE68A] text-xs font-extrabold shrink-0">
                              الدرس {lesson.order_index || lesson.level_order}
                            </span>
                            <span className="font-bold text-sm sm:text-base text-[#202B24] group-hover:text-[#145B36] truncate">
                              {lesson.title}
                            </span>
                          </div>

                          <div className="flex items-center gap-2 flex-wrap shrink-0">
                            <span
                              className={`px-2.5 py-1 rounded-full text-xs font-bold border ${
                                pendingCount > 0
                                  ? 'bg-amber-100 text-amber-950 border-amber-300'
                                  : 'bg-white text-[#526058] border-[#E5E2D9]'
                              }`}
                            >
                              بانتظار التصحيح: {pendingCount}
                            </span>
                            <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-50 text-[#145B36] border border-emerald-200">
                              مصححة: {reviewedCount}
                            </span>
                            <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-rose-50 text-[#8E1B1B] border border-rose-200">
                              لم يسجلوا: {unrecordedCount}
                            </span>
                            <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-sky-50 text-sky-900 border border-sky-200">
                              سمعوا: {watchedCount} / {students.length}
                            </span>
                            <ChevronLeft className="w-5 h-5 text-[#526058] group-hover:text-[#145B36] hidden sm:block" />
                          </div>
                        </button>
                      )
                    })}
                  </div>
                )}
              </div>

              {/* Normal Lessons */}
              <div className="bg-white rounded-3xl border border-[#C6A334]/45 shadow-2xs p-5 space-y-3.5">
                <div className="flex items-center justify-between flex-wrap gap-2 border-b border-[#EFECE4] pb-3">
                  <h3 className="font-extrabold text-base text-[#202B24]">
                    دروس شرح واستماع فقط بدون واجب ({normalLessons.length})
                  </h3>
                  <span className="text-xs sm:text-sm text-[#526058]">
                    متابعة من شاهدوا الدرس ومن لم يشاهدوه بعد
                  </span>
                </div>

                {normalLessons.length === 0 ? (
                  <p className="text-center py-6 text-sm text-[#526058] bg-[#F8F7F3] rounded-2xl">
                    لا توجد دروس بدون واجب في هذا الباب حالياً.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {normalLessons.map((lesson) => {
                      const watchedIds = new Set(
                        allProgress
                          .filter(
                            (p) => p.lesson_id === lesson.id && p.completed
                          )
                          .map((p) => p.user_id)
                      )
                      const watchedCount = students.filter((st) =>
                        watchedIds.has(st.id)
                      ).length
                      const unwatchedCount = Math.max(
                        0,
                        students.length - watchedCount
                      )

                      return (
                        <button
                          key={lesson.id}
                          type="button"
                          onClick={() => {
                            setSelectedLessonId(lesson.id)
                            setSelectedId(null)
                            setStudentViewTab('watched')
                          }}
                          className="w-full text-right p-4 rounded-2xl border border-[#E5E2D9] bg-[#F8F7F3]/70 hover:bg-amber-50/40 hover:border-[#C6A334] transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-3 group cursor-pointer"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <span className="px-3 py-1.5 rounded-xl bg-amber-100 text-amber-950 border border-[#C6A334]/50 text-xs font-extrabold shrink-0">
                              الدرس {lesson.order_index || lesson.level_order}
                            </span>
                            <span className="font-bold text-sm sm:text-base text-[#202B24] group-hover:text-[#145B36] truncate">
                              {lesson.title}
                            </span>
                          </div>

                          <div className="flex items-center gap-2 flex-wrap shrink-0">
                            <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-sky-50 text-sky-900 border border-sky-200">
                              سمعوا الدرس: {watchedCount}
                            </span>
                            <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-amber-50 text-amber-950 border border-amber-200">
                              لم يسمعوا: {unwatchedCount}
                            </span>
                            <ChevronLeft className="w-5 h-5 text-[#526058] group-hover:text-[#145B36] hidden sm:block" />
                          </div>
                        </button>
                      )
                    })}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* SECTION 4: SELECTED LESSON WORKSPACE */}
      {section === 'by_lesson' && effectiveLessonId && (
        <div className="space-y-5">
          <div className="bg-white rounded-2xl border border-[#E5E2D9] px-4 py-3 flex items-center justify-between flex-wrap gap-3">
            <button
              type="button"
              onClick={() =>
                guardUnsavedReview(() => {
                  setSelectedLessonId(null)
                  setSelectedId(null)
                })
              }
              className="inline-flex items-center gap-2 px-4 py-2 min-h-[42px] rounded-xl bg-[#F8F7F3] border border-[#DFDBD0] text-[#202B24] hover:border-[#145B36] text-sm font-bold cursor-pointer"
            >
              <ArrowRight className="w-4 h-4" />
              العودة لقائمة الدروس
            </button>

            <h2 className="font-extrabold text-sm sm:text-base text-[#145B36]">
              الدرس{' '}
              {currentLessonObj?.order_index || currentLessonObj?.level_order}:{' '}
              {currentLessonObj?.title}
            </h2>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-5 bg-white rounded-3xl border border-[#E5E2D9] shadow-2xs p-4 sm:p-5 space-y-4 h-fit">
              <div className="flex flex-wrap gap-1.5 bg-[#F8F7F3] p-1.5 rounded-2xl border border-[#E5E2D9]">
                {(currentLessonObj &&
                  (isAssignmentItem(currentLessonObj) ||
                    currentLessonObj.has_assignment ||
                    lessonScopedSubmissions.length > 0)) && (
                  <>
                    <button
                      type="button"
                      onClick={() =>
                        guardUnsavedReview(() => setStudentViewTab('pending'))
                      }
                      className={`flex-1 min-w-[100px] py-2 px-2 min-h-[42px] rounded-xl text-xs font-bold cursor-pointer ${
                        studentViewTab === 'pending'
                          ? 'bg-[#145B36] text-white'
                          : 'text-[#526058] hover:text-[#145B36]'
                      }`}
                    >
                      بانتظار التصحيح ({pendingInLesson.length})
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        guardUnsavedReview(() => setStudentViewTab('history'))
                      }
                      className={`flex-1 min-w-[85px] py-2 px-2 min-h-[42px] rounded-xl text-xs font-bold cursor-pointer ${
                        studentViewTab === 'history'
                          ? 'bg-[#145B36] text-white'
                          : 'text-[#526058] hover:text-[#145B36]'
                      }`}
                    >
                      مصححة ({historyInLesson.length})
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        guardUnsavedReview(() => setStudentViewTab('unrecorded'))
                      }
                      className={`flex-1 min-w-[85px] py-2 px-2 min-h-[42px] rounded-xl text-xs font-bold cursor-pointer ${
                        studentViewTab === 'unrecorded'
                          ? 'bg-[#C62828] text-white'
                          : 'text-[#C62828] hover:bg-rose-50'
                      }`}
                    >
                      لم يسجلوا ({unrecordedStudents.length})
                    </button>
                  </>
                )}

                <button
                  type="button"
                  onClick={() =>
                    guardUnsavedReview(() => setStudentViewTab('watched'))
                  }
                  className={`flex-1 min-w-[95px] py-2 px-2 min-h-[42px] rounded-xl text-xs font-bold cursor-pointer ${
                    studentViewTab === 'watched'
                      ? 'bg-sky-700 text-white'
                      : 'text-sky-900 hover:bg-sky-50'
                  }`}
                >
                  سمعوا ({watchedStudents.length})
                </button>
                <button
                  type="button"
                  onClick={() =>
                    guardUnsavedReview(() => setStudentViewTab('unwatched'))
                  }
                  className={`flex-1 min-w-[95px] py-2 px-2 min-h-[42px] rounded-xl text-xs font-bold cursor-pointer ${
                    studentViewTab === 'unwatched'
                      ? 'bg-[#B4690E] text-white'
                      : 'text-[#B4690E] hover:bg-amber-50'
                  }`}
                >
                  لم يسمعوا ({unwatchedStudents.length})
                </button>
              </div>

              {isLoading ? (
                <div className="space-y-3">
                  {[1, 2, 3].map((n) => (
                    <div
                      key={n}
                      className="h-20 rounded-2xl bg-slate-100 animate-pulse"
                    />
                  ))}
                </div>
              ) : studentViewTab === 'watched' ? (
                watchedStudents.length === 0 ? (
                  <p className="text-center py-8 text-sm text-[#526058]">
                    لم يكمل أي طالب مشاهدة هذا الدرس (٧٠٪+) بعد.
                  </p>
                ) : (
                  <div className="space-y-2.5 max-h-[620px] overflow-y-auto pl-1">
                    {watchedStudents.map((st) => {
                      const prog = progressByStudentInLesson.get(st.id)
                      return (
                        <div
                          key={st.id}
                          className="p-3.5 rounded-2xl border border-sky-200 bg-sky-50/40 flex items-center justify-between gap-3"
                        >
                          <div>
                            <p className="font-bold text-sm text-[#202B24] flex items-center gap-1.5">
                              <Eye className="w-4 h-4 text-sky-700" />
                              {st.full_name}
                            </p>
                            <p className="text-xs text-[#526058]" dir="ltr">
                              {st.phone}
                            </p>
                          </div>
                          <span className="px-2.5 py-1 rounded-full bg-emerald-100 text-[#145B36] text-xs font-extrabold font-mono">
                            {prog?.progress_percent ?? 100}%
                          </span>
                        </div>
                      )
                    })}
                  </div>
                )
              ) : studentViewTab === 'unwatched' ? (
                unwatchedStudents.length === 0 ? (
                  <p className="text-center py-8 text-sm font-bold text-[#145B36]">
                    جميع الطلاب شاهدوا هذا الدرس!
                  </p>
                ) : (
                  <div className="space-y-2.5 max-h-[620px] overflow-y-auto pl-1">
                    {unwatchedStudents.map((st) => {
                      const pct =
                        progressByStudentInLesson.get(st.id)?.progress_percent ??
                        0
                      return (
                        <div
                          key={st.id}
                          className="p-3.5 rounded-2xl border border-amber-200 bg-amber-50/40 flex items-center justify-between gap-3"
                        >
                          <div>
                            <p className="font-bold text-sm text-[#202B24] flex items-center gap-1.5">
                              <EyeOff className="w-4 h-4 text-[#B4690E]" />
                              {st.full_name}
                            </p>
                            <p className="text-xs text-[#526058]">
                              {pct > 0 ? `تقدم ${pct}%` : 'لم يبدأ بعد'}
                            </p>
                          </div>
                          <a
                            href={`https://wa.me/${st.phone.startsWith('0') ? `2${st.phone}` : st.phone}?text=${encodeURIComponent(`السلام عليكم ${st.full_name}، تذكير لطيف بسماع ومشاهدة «${currentLessonObj?.title ?? 'الدرس'}» على منصة سراج.`)}`}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] rounded-xl bg-white border border-emerald-300 text-[#145B36] text-xs font-bold hover:bg-emerald-50 shrink-0"
                          >
                            <MessageCircle className="w-3.5 h-3.5" />
                            تذكير
                          </a>
                        </div>
                      )
                    })}
                  </div>
                )
              ) : studentViewTab === 'unrecorded' ? (
                unrecordedStudents.length === 0 ? (
                  <p className="text-center py-8 text-sm font-bold text-[#145B36]">
                    جميع الطلاب أرسلوا تلاوتهم في هذا الواجب!
                  </p>
                ) : (
                  <div className="space-y-2.5 max-h-[620px] overflow-y-auto pl-1">
                    {unrecordedStudents.map((st) => {
                      const reqIds = currentLessonObj
                        ? getRequiredLessonIds(currentLessonObj)
                        : []
                      const existingReqIds = reqIds.filter((rid) =>
                        lessons.some((l) => l.id === rid && isEducationalLesson(l))
                      )
                      const allReqsDone =
                        existingReqIds.length > 0 &&
                        existingReqIds.every((rid) =>
                          allProgress.some(
                            (p) =>
                              p.user_id === st.id &&
                              p.lesson_id === rid &&
                              (p.completed || p.progress_percent >= 70)
                          )
                        )

                      return (
                        <div
                          key={st.id}
                          className="p-3.5 rounded-2xl border border-rose-200 bg-rose-50/40 flex items-center justify-between gap-3"
                        >
                          <div className="space-y-0.5 min-w-0">
                            <p className="font-bold text-sm text-[#202B24] flex items-center gap-1.5">
                              <UserX className="w-4 h-4 text-[#C62828] shrink-0" />
                              <span className="truncate">{st.full_name}</span>
                            </p>
                            <p className="text-xs text-[#526058]" dir="ltr">
                              {st.phone}
                            </p>
                            {existingReqIds.length > 0 && (
                              <span
                                className={`inline-block mt-1 text-[11px] font-bold px-2 py-0.5 rounded-full ${
                                  allReqsDone
                                    ? 'bg-emerald-100 text-[#145B36]'
                                    : 'bg-amber-100 text-amber-950'
                                }`}
                              >
                                {allReqsDone
                                  ? 'أتمّ سماع الدروس المطلوبة (الواجب مفتوح له)'
                                  : 'لم يُكمل سماع الدروس المرتبطة بعد'}
                              </span>
                            )}
                          </div>
                          <a
                            href={`https://wa.me/${st.phone.startsWith('0') ? `2${st.phone}` : st.phone}?text=${encodeURIComponent(`السلام عليكم ${st.full_name}، تذكير لطيف بتسجيل واجب «${currentLessonObj?.title ?? 'التلاوة'}» على منصة سراج.`)}`}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] rounded-xl bg-white border border-emerald-300 text-[#145B36] text-xs font-bold hover:bg-emerald-50 shrink-0"
                          >
                            <MessageCircle className="w-3.5 h-3.5" />
                            تذكير
                          </a>
                        </div>
                      )
                    })}
                  </div>
                )
              ) : displayedLessonSubmissions.length === 0 ? (
                <EmptyState
                  icon={<ClipboardCheck className="w-6 h-6" />}
                  title={
                    studentViewTab === 'pending'
                      ? 'لا توجد تلاوات منتظرة حالياً.'
                      : 'لا توجد تلاوات مصححة بعد.'
                  }
                />
              ) : (
                <div className="space-y-2.5 max-h-[650px] overflow-y-auto pl-1">
                  {displayedLessonSubmissions.map((sub) =>
                    renderSubmissionCard(sub, false)
                  )}
                </div>
              )}
            </div>

            <div
              ref={workspacePanelRef}
              className="lg:col-span-7 bg-white rounded-3xl border border-[#E5E2D9] shadow-2xs p-5 sm:p-6"
            >
              {studentViewTab === 'watched' ||
              studentViewTab === 'unwatched' ||
              studentViewTab === 'unrecorded' ? (
                <EmptyState
                  icon={
                    studentViewTab === 'watched' ? (
                      <Eye className="w-7 h-7 text-sky-700" />
                    ) : studentViewTab === 'unwatched' ? (
                      <EyeOff className="w-7 h-7 text-[#B4690E]" />
                    ) : (
                      <UserX className="w-7 h-7 text-[#C62828]" />
                    )
                  }
                  title={
                    studentViewTab === 'watched'
                      ? `أتمّ ${watchedStudents.length} من ${students.length} طالباً مشاهدة هذا الدرس.`
                      : studentViewTab === 'unwatched'
                        ? `${unwatchedStudents.length} طالباً لم يكملوا مشاهدة الدرس بعد.`
                        : `${unrecordedStudents.length} طالباً لم يسلموا واجب التلاوة بعد.`
                  }
                  description="يمكنك استخدام زر التذكير بواتساب للتواصل السريع مع الطلاب."
                />
              ) : !activeSubmission ? (
                <EmptyState
                  icon={<ClipboardCheck className="w-7 h-7" />}
                  title="اضغط على «بدء التصحيح» لأي تلاوة من القائمة"
                  description="ستظهر هنا الموجة الصوتية وأدوات التقييم والملاحظات الزمنية."
                />
              ) : (
                <SubmissionReviewPanel
                  key={activeSubmission.id}
                  submission={activeSubmission}
                  currentUser={currentUser}
                  isFullReviewer={isFullReviewer}
                  onDirtyChange={setReviewDirty}
                  onSaved={async () => {
                    setSelectedId(null)
                    await fetchData()
                  }}
                  onReleaseLock={handleReleaseLock}
                />
              )}
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        isOpen={Boolean(pendingSwitchAction)}
        title="تعديلات تصحيح غير محفوظة"
        description="لديك ملاحظات أو تقييم لم يتم إرساله بعد. هل تريد تجاهل هذه التعديلات والانتقال؟"
        confirmLabel="تجاهل والانتقال"
        cancelLabel="البقاء وإكمال التصحيح"
        variant="warning"
        onConfirm={() => {
          const fn = pendingSwitchAction
          setPendingSwitchAction(null)
          setReviewDirty(false)
          fn?.()
        }}
        onCancel={() => setPendingSwitchAction(null)}
      />
    </div>
  )
}
