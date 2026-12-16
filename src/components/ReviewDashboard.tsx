import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowRight,
  Award,
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ClipboardCheck,
  Clock,
  Eye,
  EyeOff,
  FileSpreadsheet,
  Layers,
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
  UserCheck,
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
  TimestampComment,
} from '../types/database'
import {
  EXPIRED_AUDIO_NOTICE,
  formatArabicDate,
  formatDuration,
  STATUS_META,
} from '../utils/formatters'
import { useToast } from './ToastProvider'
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
}

function SubmissionReviewPanel({
  submission,
  currentUser,
  isFullReviewer,
  onSaved,
  onReleaseLock,
}: SubmissionReviewPanelProps) {
  const { showToast } = useToast()
  const [notes, setNotes] = useState(submission.teacher_notes ?? '')
  const [score, setScore] = useState<number>(submission.score ?? 100)
  const [pinTime, setPinTime] = useState(0)
  const [pinText, setPinText] = useState('')
  const [pins, setPins] = useState<TimestampComment[]>(
    submission.timestamp_comments ?? []
  )
  const [replyBlob, setReplyBlob] = useState<Blob | null>(null)
  const [isSaving, setIsSaving] = useState(false)

  const handleAddPin = () => {
    if (!pinText.trim()) {
      showToast('اكتب نص الملاحظة قبل إضافتها', 'warning')
      return
    }
    const nextPin: TimestampComment = {
      time: Math.max(0, Math.floor(pinTime)),
      comment: pinText.trim(),
      author_name: currentUser.full_name,
    }
    setPins((prev) => [...prev, nextPin].sort((a, b) => a.time - b.time))
    setPinText('')
  }

  const handleRemovePin = (idx: number) => {
    setPins((prev) => prev.filter((_, i) => i !== idx))
  }

  const handleSubmitReview = async (nextStatus: SubmissionStatus) => {
    if (!supabase) return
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

      // Persist grade permanently in student_grades even if audio/submission is later deleted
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

      const label = STATUS_META[nextStatus].label
      showToast(`تم حفظ التقييم وإرسال الإشعار: ${label}`, 'success')
      setReplyBlob(null)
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
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-xs font-bold text-[#0F5132]">
          <span className="inline-flex items-center gap-1.5">
            <Unlock className="w-4 h-4 text-[#C59B27]" />
            التسجيل محجوز لمراجعتك الآن (يُفك القفل تلقائياً بعد ٢٠ دقيقة عند عدم الإرسال)
          </span>
          <button
            type="button"
            disabled={isSaving}
            onClick={() => void onReleaseLock(submission.id)}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-white border border-rose-200 text-rose-700 hover:bg-rose-50 text-xs font-bold"
          >
            <LogOut className="w-3.5 h-3.5" />
            إلغاء / ترك المراجعة
          </button>
        </div>
      )}

      <div className="flex items-start justify-between flex-wrap gap-3 border-b border-slate-100 pb-4">
        <div>
          <h2 className="text-lg font-extrabold text-[#1E293B]">
            تلاوة: {submission.student?.full_name}
          </h2>
          <p className="text-xs sm:text-sm text-slate-600 mt-0.5">
            {submission.lesson?.title} • المدة{' '}
            {formatDuration(submission.duration_seconds)}
          </p>
        </div>
        <span
          className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border ${
            STATUS_META[submission.status].badgeClass
          }`}
        >
          {STATUS_META[submission.status].label}
        </span>
      </div>

      {submission.audio_expired ? (
        <div className="flex items-center gap-2.5 px-4 py-3.5 rounded-2xl bg-[#FAF8F5] border border-slate-200 text-xs sm:text-sm text-slate-600 font-medium">
          <Clock className="w-4 h-4 text-[#C59B27] shrink-0" />
          <span>{EXPIRED_AUDIO_NOTICE}</span>
        </div>
      ) : (
        <WaveformPlayer
          audioSource={submission.audio_url}
          label="تسجيل الطالب"
          comments={pins}
          allowSpeedControl
          onSelectTimestamp={(sec) => setPinTime(sec)}
        />
      )}

      {!submission.audio_expired && (
        <div className="rounded-2xl bg-[#FAF8F5] border border-slate-200 p-4 space-y-3">
          <div className="flex items-center gap-2 text-xs font-bold text-[#0F5132]">
            <MapPin className="w-4 h-4 text-[#C59B27]" />
            <span>إضافة ملاحظة مرتبطة بالثانية</span>
          </div>

          <div className="flex flex-col sm:flex-row gap-2.5">
            <div className="flex items-center gap-2 shrink-0">
              <label className="text-xs font-semibold text-slate-600">
                الثانية:
              </label>
              <input
                type="number"
                min={0}
                value={pinTime}
                onChange={(e) =>
                  setPinTime(Math.max(0, Number(e.target.value) || 0))
                }
                className="w-20 px-2.5 py-2 min-h-[42px] rounded-xl border border-slate-300 bg-white text-center font-mono text-sm"
              />
              <span className="text-xs font-mono text-slate-500">
                ({formatDuration(pinTime)})
              </span>
            </div>

            <input
              type="text"
              value={pinText}
              onChange={(e) => setPinText(e.target.value)}
              placeholder="مثال: انتبه لغنة الإخفاء هنا"
              className="flex-1 px-3.5 py-2 min-h-[42px] rounded-xl border border-slate-300 bg-white text-sm outline-none focus:border-[#0F5132]"
            />

            <button
              type="button"
              onClick={handleAddPin}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 min-h-[42px] rounded-xl bg-[#C59B27] text-white font-bold text-xs sm:text-sm hover:bg-[#b0891f] transition-colors shrink-0"
            >
              <Plus className="w-4 h-4" />
              تثبيت
            </button>
          </div>

          {pins.length > 0 && (
            <div className="flex flex-wrap gap-2 pt-1">
              {pins.map((p, idx) => (
                <div
                  key={idx}
                  className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white border border-amber-200 text-xs"
                >
                  <span className="font-mono font-bold text-[#0F5132]">
                    {formatDuration(p.time)}
                  </span>
                  <span className="text-slate-700">{p.comment}</span>
                  <button
                    type="button"
                    onClick={() => handleRemovePin(idx)}
                    className="text-rose-500 hover:text-rose-700"
                    aria-label="حذف الملاحظة الزمنية"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {!submission.audio_expired && (
        <div className="space-y-2">
          <label className="block text-xs font-bold text-slate-700">
            رد صوتي تصحيحي (اختياري)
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

      <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
        <div className="sm:col-span-1 space-y-1.5">
          <label className="block text-xs font-bold text-slate-700">
            الدرجة (من 100)
          </label>
          <div className="relative">
            <Award className="w-4 h-4 text-[#C59B27] absolute right-3 top-1/2 -translate-y-1/2" />
            <input
              type="number"
              min={0}
              max={100}
              value={score}
              onChange={(e) => setScore(Number(e.target.value) || 0)}
              className="w-full pr-9 pl-3 py-2.5 min-h-[46px] rounded-xl border border-slate-300 focus:border-[#0F5132] outline-none text-sm font-mono font-bold text-center"
            />
          </div>
        </div>

        <div className="sm:col-span-3 space-y-1.5">
          <label className="block text-xs font-bold text-slate-700">
            ملاحظات مكتوبة للطالب
          </label>
          <textarea
            rows={3}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="اكتب توجيهاتك للطالب حول المخارج والصفات وأحكام التلاوة..."
            className="w-full px-4 py-3 rounded-xl border border-slate-300 focus:border-[#0F5132] focus:ring-2 focus:ring-[#0F5132]/20 outline-none text-sm"
          />
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-end gap-3 pt-2 border-t border-slate-100">
        <button
          type="button"
          disabled={isSaving}
          onClick={() => void handleSubmitReview('needs_revision')}
          className="inline-flex items-center justify-center gap-2 px-5 py-2.5 min-h-[46px] rounded-xl border border-rose-300 bg-rose-50 text-rose-800 font-bold text-sm hover:bg-rose-100 disabled:opacity-60 transition-colors"
        >
          {isSaving ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <RotateCcw className="w-4 h-4" />
          )}
          طلب إعادة التلاوة
        </button>

        {isFullReviewer ? (
          <button
            type="button"
            disabled={isSaving}
            onClick={() => void handleSubmitReview('approved')}
            className="inline-flex items-center justify-center gap-2 px-6 py-2.5 min-h-[46px] rounded-xl bg-[#0F5132] text-white font-bold text-sm hover:bg-[#145A32] disabled:opacity-60 transition-colors shadow-sm"
          >
            {isSaving ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <CheckCircle2 className="w-4 h-4 text-[#FDE68A]" />
            )}
            اعتماد التلاوة (مقبول)
          </button>
        ) : (
          <button
            type="button"
            disabled={isSaving}
            onClick={() => void handleSubmitReview('supervisor_checked')}
            className="inline-flex items-center justify-center gap-2 px-6 py-2.5 min-h-[46px] rounded-xl bg-sky-700 text-white font-bold text-sm hover:bg-sky-800 disabled:opacity-60 transition-colors shadow-sm"
          >
            {isSaving ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <UserCheck className="w-4 h-4" />
            )}
            تمت المراجعة المبدئية (جاهز للشيخ)
          </button>
        )}
      </div>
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
  const [section, setSection] = useState<'queue' | 'grades'>('queue')
  const [selectedChapterId, setSelectedChapterId] = useState<string>(
    () => chapters[0]?.id ?? 'all'
  )
  const [selectedLessonId, setSelectedLessonId] = useState<string | null>(null)
  const [gradeLessonFilter, setGradeLessonFilter] = useState<string>('all')
  const [studentViewTab, setStudentViewTab] = useState<
    'pending' | 'history' | 'unrecorded' | 'watched' | 'unwatched'
  >('pending')
  const [submissions, setSubmissions] = useState<Submission[]>([])
  const [students, setStudents] = useState<Profile[]>([])
  const [allGrades, setAllGrades] = useState<StudentGrade[]>([])
  const [allProgress, setAllProgress] = useState<LessonProgress[]>([])
  const [gradeSearch, setGradeSearch] = useState('')
  const [isLoading, setIsLoading] = useState(true)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [lockingSubId, setLockingSubId] = useState<string | null>(null)
  const [nowTs, setNowTs] = useState(() => Date.now())

  const cleanupTriggeredRef = useRef(false)
  const canRunCleanup =
    currentUser.role === 'teacher' || currentUser.role === 'admin'
  // Both Sheikh, Admin, and Assistant Sheikh (supervisor) can approve directly;
  // notifications keep the Sheikh informed of every review.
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

    const [subsRes, studentsRes, gradesRes, progressRes] = await Promise.all([
      supabase
        .from('submissions')
        .select(
          '*, student:profiles!student_id(id, full_name, phone, points), lesson:lessons!lesson_id(id, title, level_order, chapter_id), reviewer:profiles!reviewed_by(id, full_name, role)'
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
          '*, student:profiles!student_id(id, full_name, phone, points), lesson:lessons!lesson_id(id, title, level_order, chapter_id), grader:profiles!graded_by(id, full_name, role)'
        )
        .order('graded_at', { ascending: false }),
      supabase.from('lesson_progress').select('*'),
    ])

    if (subsRes.error) {
      showToast(`تعذر تحميل التلاوات: ${subsRes.error.message}`, 'error')
    } else if (subsRes.data) {
      setSubmissions(subsRes.data as unknown as Submission[])
    }

    if (!studentsRes.error && studentsRes.data) {
      setStudents(studentsRes.data as Profile[])
    }
    if (!gradesRes.error && gradesRes.data) {
      setAllGrades(gradesRes.data as unknown as StudentGrade[])
    }
    if (!progressRes.error && progressRes.data) {
      setAllProgress(progressRes.data as LessonProgress[])
    }
    setIsLoading(false)
  }, [showToast])

  useEffect(() => {
    void fetchData()
  }, [fetchData])

  // Live Realtime lock synchronization + 25s fallback refresh so Sheikhs see locks immediately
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
        `🔒 هذا الطالب قيد المراجعة الآن في هذا الدرس بواسطة الشيخ ${lockOwnerName}`,
        'warning'
      )
      return
    }

    // For historical reviewed submissions, simply open without locking
    if (sub.status === 'approved' || sub.status === 'needs_revision') {
      setSelectedId(sub.id)
      return
    }

    setLockingSubId(sub.id)
    try {
      const { data, error } = await supabase.rpc('acquire_submission_lock', {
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
          `🔒 التسجيل قيد المراجعة الآن بواسطة الشيخ ${result?.locked_by_name || ''}`,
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
    } finally {
      setLockingSubId(null)
    }
  }

  const handleReleaseLock = async (submissionId: string) => {
    if (!supabase) return
    await supabase.rpc('release_submission_lock', {
      p_submission_id: submissionId,
    })
    setSelectedId(null)
    showToast('تم إلغاء حجز المراجعة وأصبح التسجيل متاحاً لباقي الشيوخ', 'info')
    await fetchData()
  }

  // Focus a specific submission if user clicked a notification
  useEffect(() => {
    if (!focusedSubmissionId || submissions.length === 0) return
    const target = submissions.find((s) => s.id === focusedSubmissionId)
    if (target) {
      setSection('queue')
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

  const effectiveLessonId = selectedLessonId

  const lessonScopedSubmissions = useMemo(() => {
    if (!effectiveLessonId) return []
    return submissions.filter((s) => s.lesson_id === effectiveLessonId)
  }, [submissions, effectiveLessonId])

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
    const recordedStudentIds = new Set(
      lessonScopedSubmissions.map((s) => s.student_id)
    )
    return students.filter((st) => !recordedStudentIds.has(st.id))
  }, [effectiveLessonId, lessonScopedSubmissions, students])

  const progressByStudentInLesson = useMemo(() => {
    const map = new Map<string, LessonProgress>()
    if (!effectiveLessonId) return map
    for (const p of allProgress) {
      if (p.lesson_id === effectiveLessonId) {
        map.set(p.user_id, p)
      }
    }
    return map
  }, [allProgress, effectiveLessonId])

  const watchedStudents = useMemo(() => {
    if (!effectiveLessonId) return []
    return students.filter(
      (st) => progressByStudentInLesson.get(st.id)?.completed === true
    )
  }, [effectiveLessonId, students, progressByStudentInLesson])

  const unwatchedStudents = useMemo(() => {
    if (!effectiveLessonId) return []
    return students.filter(
      (st) => progressByStudentInLesson.get(st.id)?.completed !== true
    )
  }, [effectiveLessonId, students, progressByStudentInLesson])

  const displayedSubmissions =
    studentViewTab === 'pending' ? pendingInLesson : historyInLesson

  const activeSubmission = useMemo(() => {
    if (displayedSubmissions.length === 0 || !selectedId) return null
    const found = displayedSubmissions.find((s) => s.id === selectedId) ?? null
    if (!found) return null
    if (
      (found.status === 'pending' || found.status === 'supervisor_checked') &&
      getStudentLessonLockOwner(found, submissions, currentUser.id, nowTs) !==
        null
    ) {
      return null
    }
    return found
  }, [displayedSubmissions, selectedId, submissions, currentUser.id, nowTs])

  const assignmentLessons = useMemo(
    () => visibleLessons.filter((l) => l.has_assignment),
    [visibleLessons]
  )

  const normalLessons = useMemo(
    () => visibleLessons.filter((l) => !l.has_assignment),
    [visibleLessons]
  )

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

    // UTF-8 BOM ensures Excel opens Arabic columns cleanly without encoding issues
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

  return (
    <div className="space-y-6">
      {/* Review Page ONLY contains: Grading Lessons + Grades Log */}
      <div className="flex flex-wrap items-center gap-2 bg-white p-2 rounded-2xl border border-slate-200 shadow-xs w-fit">
        <button
          type="button"
          onClick={() => setSection('queue')}
          className={`inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] rounded-xl text-sm font-bold transition-colors ${
            section === 'queue'
              ? 'bg-[#0F5132] text-white'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <ClipboardCheck className="w-4 h-4" />
          تصحيح الدروس
        </button>

        <button
          type="button"
          onClick={() => setSection('grades')}
          className={`inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] rounded-xl text-sm font-bold transition-colors ${
            section === 'grades'
              ? 'bg-[#0F5132] text-white'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <FileSpreadsheet className="w-4 h-4" />
          سجل الدرجات (Excel)
        </button>
      </div>

      {section === 'grades' ? (
        <div className="bg-white rounded-3xl border border-slate-200 shadow-xs p-5 sm:p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
            <div>
              <h2 className="text-lg font-bold text-[#1E293B]">
                سجل درجات جميع الطلاب ({filteredGrades.length})
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                جميع الدرجات محفوظة بشكل دائم ويمكن تصديرها لملف Excel بضغطة زر
              </p>
            </div>

            <button
              type="button"
              onClick={exportGradesToExcel}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 min-h-[44px] rounded-xl bg-[#0F5132] text-white font-bold text-sm hover:bg-[#145A32] transition-colors shadow-xs"
            >
              <FileSpreadsheet className="w-4 h-4 text-[#FDE68A]" />
              تصدير إلى Excel
            </button>
          </div>

          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1 sm:max-w-xs">
              <Search className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={gradeSearch}
                onChange={(e) => setGradeSearch(e.target.value)}
                placeholder="ابحث باسم الطالب أو رقم الموبايل أو الدرس..."
                className="w-full pr-10 pl-4 py-2.5 min-h-[44px] rounded-xl border border-slate-300 focus:border-[#0F5132] outline-none text-sm"
              />
            </div>

            <select
              value={gradeLessonFilter}
              onChange={(e) => setGradeLessonFilter(e.target.value)}
              className="px-3.5 py-2.5 min-h-[44px] rounded-xl border border-slate-300 bg-[#FAF8F5] text-xs sm:text-sm font-bold"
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
            <p className="text-center py-10 text-sm text-slate-500 bg-[#FAF8F5] rounded-2xl">
              لا توجد درجات مسجلة مطابقة للبحث.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-right border-collapse min-w-[760px]">
                <thead>
                  <tr className="border-b border-slate-200 text-xs text-slate-500">
                    <th className="py-3 px-3 font-bold">الطالب</th>
                    <th className="py-3 px-3 font-bold">رقم الموبايل</th>
                    <th className="py-3 px-3 font-bold">الدرس</th>
                    <th className="py-3 px-3 font-bold">الدرجة</th>
                    <th className="py-3 px-3 font-bold">التقييم</th>
                    <th className="py-3 px-3 font-bold">المصحح</th>
                    <th className="py-3 px-3 font-bold">التاريخ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {filteredGrades.map((g) => {
                    const meta = STATUS_META[g.status]
                    return (
                      <tr key={g.id} className="hover:bg-[#FAF8F5]/70">
                        <td className="py-3 px-3 font-bold text-[#1E293B]">
                          {g.student?.full_name || 'طالب'}
                        </td>
                        <td className="py-3 px-3 font-mono text-xs text-slate-600">
                          <span dir="ltr">{g.student?.phone}</span>
                        </td>
                        <td className="py-3 px-3 text-xs font-semibold text-slate-700">
                          {g.lesson?.title || 'درس'}
                        </td>
                        <td className="py-3 px-3 font-mono font-extrabold text-[#0F5132]">
                          {g.score} / {g.max_score}
                        </td>
                        <td className="py-3 px-3">
                          <span
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold border ${meta.badgeClass}`}
                          >
                            {meta.label}
                          </span>
                        </td>
                        <td className="py-3 px-3 text-xs text-slate-600">
                          {g.grader?.full_name || 'الشيخ'}
                        </td>
                        <td className="py-3 px-3 text-xs text-slate-500">
                          {formatArabicDate(g.graded_at)}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : !effectiveLessonId ? (
        /* STEP 1 & 2: Choose Chapter -> Vertical Stacked Lesson Bars */
        <div className="space-y-5">
          {/* Chapter Selector Pills */}
          <div className="bg-white rounded-3xl border border-slate-200 shadow-xs p-5 space-y-4">
            <div className="flex items-center gap-2.5">
              <Layers className="w-5 h-5 text-[#0F5132]" />
              <div>
                <h2 className="font-bold text-base text-[#1E293B]">
                  اختر الباب ثم اختر الدرس المراد تصحيحه
                </h2>
                <p className="text-xs text-slate-500">
                  يظهر أمام كل درس عدد من شاهدوا/سمعوا الدرس ومن لم يسمعوا، بالإضافة لحالة الواجب إن وُجد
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
                    className={`inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] rounded-2xl text-xs sm:text-sm font-bold border transition-all ${
                      isSelected
                        ? 'bg-[#0F5132] text-white border-[#0F5132] shadow-xs'
                        : 'bg-[#FAF8F5] text-[#1E293B] border-slate-200 hover:border-[#C59B27]'
                    }`}
                  >
                    <BookOpen className="w-4 h-4 text-[#D4AF37]" />
                    <span>باب {ch.title}</span>
                    {chPending > 0 && (
                      <span
                        className={`px-2 py-0.5 rounded-full text-[11px] font-extrabold ${
                          isSelected
                            ? 'bg-[#D4AF37] text-[#1E293B]'
                            : 'bg-amber-100 text-amber-900'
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
                className={`inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] rounded-2xl text-xs sm:text-sm font-bold border transition-all ${
                  selectedChapterId === 'all'
                    ? 'bg-[#0F5132] text-white border-[#0F5132] shadow-xs'
                    : 'bg-[#FAF8F5] text-slate-600 border-slate-200 hover:border-[#C59B27]'
                }`}
              >
                جميع الأبواب
              </button>
            </div>
          </div>

          {/* Two Separate Sections on the SAME Page: Assignment Lessons vs Normal Lessons */}
          {visibleLessons.length === 0 ? (
            <div className="bg-white rounded-3xl border border-slate-200 shadow-xs p-8 text-center text-sm text-slate-500">
              لا توجد دروس في هذا الباب بعد.
            </div>
          ) : (
            <div className="space-y-6">
              {/* SECTION A: Lessons WITH Assignment (دروس الواجب والتصحيح) */}
              <div className="bg-white rounded-3xl border-2 border-[#0F5132]/25 shadow-xs p-5 space-y-3.5">
                <div className="flex items-center justify-between flex-wrap gap-2 border-b border-slate-100 pb-3">
                  <div className="flex items-center gap-2.5">
                    <span className="w-3 h-3 rounded-full bg-[#0F5132]" />
                    <h3 className="font-extrabold text-sm sm:text-base text-[#0F5132]">
                      دروس تحتوي على واجب تلاوة للتصحيح ({assignmentLessons.length})
                    </h3>
                  </div>
                  <span className="text-xs text-slate-500">
                    اضغط على أي درس لتصحيح التلاوات ورصد الدرجات
                  </span>
                </div>

                {assignmentLessons.length === 0 ? (
                  <p className="text-center py-6 text-xs sm:text-sm text-slate-500 bg-[#FAF8F5] rounded-2xl">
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
                      const recordedStudentIds = new Set(
                        lessonSubs.map((s) => s.student_id)
                      )
                      const unrecordedCount = students.filter(
                        (st) => !recordedStudentIds.has(st.id)
                      ).length

                      const watchedStudentIds = new Set(
                        allProgress
                          .filter(
                            (p) => p.lesson_id === lesson.id && p.completed
                          )
                          .map((p) => p.user_id)
                      )
                      const watchedCount = students.filter((st) =>
                        watchedStudentIds.has(st.id)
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
                            setStudentViewTab('pending')
                          }}
                          className="w-full text-right p-4 rounded-2xl border border-slate-200 bg-[#FAF8F5]/80 hover:bg-emerald-50/60 hover:border-[#0F5132] transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-3 group"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <span className="px-3 py-1.5 rounded-xl bg-[#0F5132] text-[#FDE68A] text-xs font-extrabold shrink-0">
                              الدرس {lesson.order_index || lesson.level_order}
                            </span>
                            <span className="font-bold text-sm sm:text-base text-[#1E293B] group-hover:text-[#0F5132] truncate">
                              {lesson.title}
                            </span>
                          </div>

                          <div className="flex items-center gap-2 flex-wrap shrink-0">
                            <span
                              className={`px-2.5 py-1 rounded-full text-xs font-bold border ${
                                pendingCount > 0
                                  ? 'bg-amber-100 text-amber-900 border-amber-300'
                                  : 'bg-white text-slate-500 border-slate-200'
                              }`}
                            >
                              بانتظار التصحيح: {pendingCount}
                            </span>
                            <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-50 text-[#0F5132] border border-emerald-200">
                              مصححة: {reviewedCount}
                            </span>
                            <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-rose-50 text-rose-700 border border-rose-200">
                              لم يسجلوا: {unrecordedCount}
                            </span>
                            <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-sky-50 text-sky-800 border border-sky-200">
                              سمعوا الدرس: {watchedCount} / {watchedCount + unwatchedCount}
                            </span>
                            <ChevronLeft className="w-5 h-5 text-slate-400 group-hover:text-[#0F5132] hidden sm:block" />
                          </div>
                        </button>
                      )
                    })}
                  </div>
                )}
              </div>

              {/* SECTION B: Normal Lessons WITHOUT Assignment (دروس عادية — شرح واستماع فقط) */}
              <div className="bg-white rounded-3xl border border-[#C59B27]/40 shadow-xs p-5 space-y-3.5">
                <div className="flex items-center justify-between flex-wrap gap-2 border-b border-slate-100 pb-3">
                  <div className="flex items-center gap-2.5">
                    <span className="w-3 h-3 rounded-full bg-[#D4AF37]" />
                    <h3 className="font-extrabold text-sm sm:text-base text-[#1E293B]">
                      دروس عادية — شرح واستماع فقط بدون واجب ({normalLessons.length})
                    </h3>
                  </div>
                  <span className="text-xs text-slate-500">
                    متابعة من سمع الدرس ومن لم يسمعه بعد
                  </span>
                </div>

                {normalLessons.length === 0 ? (
                  <p className="text-center py-6 text-xs sm:text-sm text-slate-500 bg-[#FAF8F5] rounded-2xl">
                    لا توجد دروس بدون واجب في هذا الباب حالياً.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {normalLessons.map((lesson) => {
                      const watchedStudentIds = new Set(
                        allProgress
                          .filter(
                            (p) => p.lesson_id === lesson.id && p.completed
                          )
                          .map((p) => p.user_id)
                      )
                      const watchedCount = students.filter((st) =>
                        watchedStudentIds.has(st.id)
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
                          className="w-full text-right p-4 rounded-2xl border border-slate-200 bg-[#FAF8F5]/70 hover:bg-amber-50/40 hover:border-[#C59B27] transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-3 group"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <span className="px-3 py-1.5 rounded-xl bg-amber-100 text-amber-950 border border-[#D4AF37]/50 text-xs font-extrabold shrink-0">
                              الدرس {lesson.order_index || lesson.level_order}
                            </span>
                            <span className="font-bold text-sm sm:text-base text-[#1E293B] group-hover:text-[#0F5132] truncate">
                              {lesson.title}
                            </span>
                          </div>

                          <div className="flex items-center gap-2 flex-wrap shrink-0">
                            <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-sky-50 text-sky-800 border border-sky-200">
                              سمعوا الدرس: {watchedCount}
                            </span>
                            <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-amber-50 text-amber-900 border border-amber-200">
                              لم يسمعوا: {unwatchedCount}
                            </span>
                            <ChevronLeft className="w-5 h-5 text-slate-400 group-hover:text-[#0F5132] hidden sm:block" />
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
      ) : (
        /* STEP 3: Selected Lesson Grading Workspace */
        <div className="space-y-5">
          <div className="bg-white rounded-2xl border border-slate-200 px-4 py-3 flex items-center justify-between flex-wrap gap-3">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  setSelectedLessonId(null)
                  setSelectedId(null)
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] rounded-xl bg-[#FAF8F5] border border-slate-200 text-slate-700 hover:border-[#0F5132] hover:text-[#0F5132] text-xs font-bold"
              >
                <ArrowRight className="w-4 h-4" />
                العودة لقائمة الدروس
              </button>
              <div>
                <h2 className="font-bold text-sm sm:text-base text-[#0F5132]">
                  الدرس{' '}
                  {currentLessonObj?.order_index || currentLessonObj?.level_order}
                  : {currentLessonObj?.title}
                </h2>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Left Column: Tabs based on whether lesson has assignment */}
            <div className="lg:col-span-5 bg-white rounded-3xl border border-slate-200 shadow-xs p-4 sm:p-5 space-y-4 h-fit">
              <div className="flex flex-wrap gap-1.5 bg-[#FAF8F5] p-1.5 rounded-2xl border border-slate-200/70">
                {currentLessonObj?.has_assignment && (
                  <>
                    <button
                      type="button"
                      onClick={() => setStudentViewTab('pending')}
                      className={`flex-1 min-w-[100px] py-2 px-2 min-h-[40px] rounded-xl text-xs font-bold transition-colors ${
                        studentViewTab === 'pending'
                          ? 'bg-[#0F5132] text-white'
                          : 'text-slate-600 hover:text-[#0F5132]'
                      }`}
                    >
                      بانتظار التصحيح ({pendingInLesson.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setStudentViewTab('history')}
                      className={`flex-1 min-w-[90px] py-2 px-2 min-h-[40px] rounded-xl text-xs font-bold transition-colors ${
                        studentViewTab === 'history'
                          ? 'bg-[#0F5132] text-white'
                          : 'text-slate-600 hover:text-[#0F5132]'
                      }`}
                    >
                      مصححة ({historyInLesson.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setStudentViewTab('unrecorded')}
                      className={`flex-1 min-w-[90px] py-2 px-2 min-h-[40px] rounded-xl text-xs font-bold transition-colors ${
                        studentViewTab === 'unrecorded'
                          ? 'bg-rose-700 text-white'
                          : 'text-rose-700 hover:bg-rose-50'
                      }`}
                    >
                      لم يسجلوا ({unrecordedStudents.length})
                    </button>
                  </>
                )}

                <button
                  type="button"
                  onClick={() => setStudentViewTab('watched')}
                  className={`flex-1 min-w-[95px] py-2 px-2 min-h-[40px] rounded-xl text-xs font-bold transition-colors ${
                    studentViewTab === 'watched'
                      ? 'bg-sky-700 text-white'
                      : 'text-sky-800 hover:bg-sky-50'
                  }`}
                >
                  سمعوا الدرس ({watchedStudents.length})
                </button>
                <button
                  type="button"
                  onClick={() => setStudentViewTab('unwatched')}
                  className={`flex-1 min-w-[95px] py-2 px-2 min-h-[40px] rounded-xl text-xs font-bold transition-colors ${
                    studentViewTab === 'unwatched'
                      ? 'bg-amber-700 text-white'
                      : 'text-amber-800 hover:bg-amber-50'
                  }`}
                >
                  لم يسمعوا ({unwatchedStudents.length})
                </button>
              </div>

              {isLoading ? (
                <div className="space-y-3">
                  {[1, 2, 3].map((n) => (
                    <div key={n} className="h-20 rounded-2xl bg-slate-100 animate-pulse" />
                  ))}
                </div>
              ) : studentViewTab === 'watched' ? (
                watchedStudents.length === 0 ? (
                  <div className="text-center py-10 text-sm text-slate-500 bg-[#FAF8F5] rounded-2xl">
                    لم يكمل أي طالب سماع/مشاهدة هذا الدرس (٧٠٪+) بعد.
                  </div>
                ) : (
                  <div className="space-y-2.5 max-h-[650px] overflow-y-auto pl-1">
                    {watchedStudents.map((st) => {
                      const prog = progressByStudentInLesson.get(st.id)
                      return (
                        <div
                          key={st.id}
                          className="p-3.5 rounded-2xl border border-sky-200/80 bg-sky-50/40 flex items-center justify-between gap-3"
                        >
                          <div className="space-y-0.5">
                            <div className="flex items-center gap-2">
                              <Eye className="w-4 h-4 text-sky-700 shrink-0" />
                              <p className="font-bold text-sm text-[#1E293B]">
                                {st.full_name}
                              </p>
                            </div>
                            <p className="text-xs text-slate-600 flex items-center gap-1 pr-6">
                              <Phone className="w-3 h-3" />
                              <span dir="ltr">{st.phone}</span>
                            </p>
                          </div>

                          <div className="text-left shrink-0">
                            <span className="inline-block px-2.5 py-1 rounded-full bg-emerald-100 text-[#0F5132] text-xs font-extrabold font-mono">
                              {prog?.progress_percent ?? 100}%
                            </span>
                            {prog?.updated_at && (
                              <p className="text-[10px] text-slate-400 mt-1">
                                {formatArabicDate(prog.updated_at)}
                              </p>
                            )}
                          </div>
                        </div>
                      )
                    })}
                  </div>
                )
              ) : studentViewTab === 'unwatched' ? (
                unwatchedStudents.length === 0 ? (
                  <div className="text-center py-10 text-sm text-emerald-700 bg-emerald-50/70 rounded-2xl font-bold">
                    جميع الطلاب المسجلين قد شاهدوا/سمعوا هذا الدرس!
                  </div>
                ) : (
                  <div className="space-y-2.5 max-h-[650px] overflow-y-auto pl-1">
                    {unwatchedStudents.map((st) => {
                      const prog = progressByStudentInLesson.get(st.id)
                      const pct = prog?.progress_percent ?? 0
                      return (
                        <div
                          key={st.id}
                          className="p-3.5 rounded-2xl border border-amber-200/80 bg-amber-50/40 flex items-center justify-between gap-3"
                        >
                          <div className="space-y-0.5">
                            <div className="flex items-center gap-2">
                              <EyeOff className="w-4 h-4 text-amber-700 shrink-0" />
                              <p className="font-bold text-sm text-[#1E293B]">
                                {st.full_name}
                              </p>
                            </div>
                            <p className="text-xs text-slate-600 flex items-center gap-2 pr-6">
                              <span dir="ltr">{st.phone}</span>
                              <span className="text-[11px] font-bold text-amber-800">
                                ({pct > 0 ? `تقدم ${pct}%` : 'لم يبدأ بعد'})
                              </span>
                            </p>
                          </div>

                          <a
                            href={`https://wa.me/${
                              st.phone.startsWith('0')
                                ? `2${st.phone}`
                                : st.phone
                            }?text=${encodeURIComponent(
                              `السلام عليكم ${st.full_name}، تذكير لطيف بسماع ومشاهدة «${
                                currentLessonObj?.title ?? 'الدرس'
                              }» على منصة سراج.`
                            )}`}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[38px] rounded-xl bg-white border border-emerald-300 text-[#0F5132] text-xs font-bold hover:bg-emerald-50 shrink-0"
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
                  <div className="text-center py-10 text-sm text-emerald-700 bg-emerald-50/70 rounded-2xl font-bold">
                    جميع الطلاب المسجلين قد أرسلوا تلاوتهم في هذا الدرس!
                  </div>
                ) : (
                  <div className="space-y-2.5 max-h-[650px] overflow-y-auto pl-1">
                    {unrecordedStudents.map((st) => (
                      <div
                        key={st.id}
                        className="p-3.5 rounded-2xl border border-rose-200/80 bg-rose-50/40 flex items-center justify-between gap-3"
                      >
                        <div className="space-y-0.5">
                          <div className="flex items-center gap-2">
                            <UserX className="w-4 h-4 text-rose-600 shrink-0" />
                            <p className="font-bold text-sm text-[#1E293B]">
                              {st.full_name}
                            </p>
                          </div>
                          <p className="text-xs text-slate-600 flex items-center gap-1 pr-6">
                            <Phone className="w-3 h-3" />
                            <span dir="ltr">{st.phone}</span>
                          </p>
                        </div>

                        <a
                          href={`https://wa.me/${
                            st.phone.startsWith('0')
                              ? `2${st.phone}`
                              : st.phone
                          }?text=${encodeURIComponent(
                            `السلام عليكم ${st.full_name}، تذكير لطيف بتسجيل تلاوة «${
                              currentLessonObj?.title ?? 'الدرس'
                            }» على منصة سراج.`
                          )}`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[38px] rounded-xl bg-white border border-emerald-300 text-[#0F5132] text-xs font-bold hover:bg-emerald-50 shrink-0"
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                          تذكير
                        </a>
                      </div>
                    ))}
                  </div>
                )
              ) : displayedSubmissions.length === 0 ? (
                <div className="text-center py-10 text-sm text-slate-500 bg-[#FAF8F5] rounded-2xl">
                  {studentViewTab === 'pending'
                    ? 'لا توجد تلاوات منتظرة في هذا القسم حالياً.'
                    : 'لا توجد تلاوات مصححة في هذا القسم بعد.'}
                </div>
              ) : (
                <div className="space-y-2.5 max-h-[650px] overflow-y-auto pl-1">
                  {displayedSubmissions.map((sub) => {
                    const isSelected = activeSubmission?.id === sub.id
                    const statusMeta = STATUS_META[sub.status]
                    const isPendingItem =
                      sub.status === 'pending' ||
                      sub.status === 'supervisor_checked'
                    const lockOwnerName = isPendingItem
                      ? getStudentLessonLockOwner(
                          sub,
                          submissions,
                          currentUser.id,
                          nowTs
                        )
                      : null
                    const lockedOther = Boolean(lockOwnerName)
                    const lockedMe =
                      isPendingItem &&
                      sub.locked_by === currentUser.id &&
                      isLockActive(sub.locked_at, nowTs)

                    return (
                      <div
                        key={sub.id}
                        className={`w-full text-right p-3.5 rounded-2xl border transition-all space-y-2.5 ${
                          lockedOther
                            ? 'bg-slate-100/90 border-slate-200 opacity-60 cursor-not-allowed'
                            : isSelected
                              ? 'bg-emerald-50/70 border-[#0F5132] shadow-xs'
                              : 'bg-[#FAF8F5]/60 border-slate-200 hover:border-[#C59B27]'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="font-bold text-sm text-[#1E293B]">
                              {sub.student?.full_name || 'طالب'}
                            </p>
                            <p className="text-xs text-slate-500 flex items-center gap-1 mt-0.5">
                              <Phone className="w-3 h-3" />
                              <span dir="ltr">{sub.student?.phone}</span>
                            </p>
                          </div>

                          <span
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold border ${statusMeta.badgeClass}`}
                          >
                            <span
                              className={`w-1.5 h-1.5 rounded-full ${statusMeta.dotColor}`}
                            />
                            {statusMeta.label}
                          </span>
                        </div>

                        <div className="flex items-center justify-between text-xs text-slate-600 pt-1 border-t border-slate-200/60">
                          <span className="font-semibold truncate max-w-[65%]">
                            {sub.lesson?.title || 'درس تجويد'}
                          </span>
                          <span className="text-[11px] text-slate-500">
                            {formatArabicDate(sub.created_at)}
                          </span>
                        </div>

                        {/* Lock Status Badge & Start Review Action */}
                        {lockedOther ? (
                          <div className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-amber-100/80 border border-amber-300 text-amber-950 text-xs font-bold">
                            <Lock className="w-3.5 h-3.5 shrink-0" />
                            <span>
                              🔒 قيد المراجعة الآن بواسطة الشيخ{' '}
                              {lockOwnerName || 'آخر'}
                            </span>
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled={lockingSubId === sub.id}
                            onClick={() => void handleStartReview(sub)}
                            className={`w-full inline-flex items-center justify-center gap-2 py-2 min-h-[40px] rounded-xl text-xs font-bold transition-colors ${
                              lockedMe || isSelected
                                ? 'bg-[#0F5132] text-white'
                                : 'bg-white border border-[#0F5132]/40 text-[#0F5132] hover:bg-[#0F5132] hover:text-white'
                            }`}
                          >
                            {lockingSubId === sub.id ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Play className="w-3.5 h-3.5" />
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
                  })}
                </div>
              )}
            </div>

            {/* Right Review Panel */}
            <div className="lg:col-span-7 bg-white rounded-3xl border border-slate-200 shadow-xs p-5 sm:p-6">
              {studentViewTab === 'watched' ? (
                <div className="text-center py-14 space-y-3">
                  <div className="w-14 h-14 mx-auto rounded-2xl bg-sky-50 text-sky-700 flex items-center justify-center">
                    <Eye className="w-7 h-7" />
                  </div>
                  <h3 className="font-bold text-base text-[#1E293B]">
                    الطلاب الذين سمعوا/شاهدوا {currentLessonObj?.title ?? 'هذا الدرس'}
                  </h3>
                  <p className="text-xs sm:text-sm text-slate-600 max-w-md mx-auto leading-relaxed">
                    أتمّ {watchedStudents.length} من أصل {students.length} طالباً سماع
                    ومشاهدة هذا الدرس بنسبة ٧٠٪ فأكثر.
                  </p>
                </div>
              ) : studentViewTab === 'unwatched' ? (
                <div className="text-center py-14 space-y-3">
                  <div className="w-14 h-14 mx-auto rounded-2xl bg-amber-50 text-amber-700 flex items-center justify-center">
                    <EyeOff className="w-7 h-7" />
                  </div>
                  <h3 className="font-bold text-base text-[#1E293B]">
                    الطلاب الذين لم يسمعوا {currentLessonObj?.title ?? 'هذا الدرس'} بعد
                  </h3>
                  <p className="text-xs sm:text-sm text-slate-600 max-w-md mx-auto leading-relaxed">
                    يظهر على اليمين {unwatchedStudents.length} طالباً لم يكملوا سماع
                    الدرس بعد، ويمكنك تذكيرهم مباشرة عبر زر التذكير بواتساب.
                  </p>
                </div>
              ) : studentViewTab === 'unrecorded' ? (
                <div className="text-center py-14 space-y-3">
                  <div className="w-14 h-14 mx-auto rounded-2xl bg-rose-50 text-rose-700 flex items-center justify-center">
                    <UserX className="w-7 h-7" />
                  </div>
                  <h3 className="font-bold text-base text-[#1E293B]">
                    قائمة الطلاب الذين لم يسجلوا في{' '}
                    {currentLessonObj?.title ?? 'هذا الدرس'}
                  </h3>
                  <p className="text-xs sm:text-sm text-slate-600 max-w-md mx-auto leading-relaxed">
                    يظهر على اليمين {unrecordedStudents.length} طالباً لم يرسلوا
                    تسجيلاً لهذا الدرس بعد، ويمكنك مراسلتهم مباشرة عبر زر التذكير.
                  </p>
                </div>
              ) : !activeSubmission ? (
                <div className="text-center py-16 text-slate-500 text-sm">
                  اضغط على «بدء التصحيح» لأي تلاوة متاحة من القائمة للبدء في الاستماع والتقييم.
                </div>
              ) : (
                <SubmissionReviewPanel
                  key={activeSubmission.id}
                  submission={activeSubmission}
                  currentUser={currentUser}
                  isFullReviewer={isFullReviewer}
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
    </div>
  )
}
