import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  ArrowRight,
  Award,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  ExternalLink,
  FileText,
  Headphones,
  Lock,
  LogIn,
  MessageSquareText,
  Mic,
  Palette,
  Paperclip,
  Search,
} from 'lucide-react'
import { supabase, uploadAudioBlob } from '../lib/supabase'
import type {
  Chapter,
  Lesson,
  LessonProgress,
  Profile,
  StudentGrade,
  Submission,
} from '../types/database'
import {
  buildLatestSubmissionMap,
  EXPIRED_AUDIO_NOTICE,
  formatArabicDate,
  formatDuration,
  getAssignmentPrerequisiteStatus,
  getAssignmentStatusMeta,
  getVisibleAttachments,
  isAssignmentItem,
  ROLE_META,
  STATUS_META,
} from '../utils/formatters'
import { renderTajweedQuranText } from '../utils/tajweedHighlighter'
import { CorrectionsView } from './CorrectionsView'
import { useToast } from './ToastProvider'
import { ConfirmDialog } from './ui/ConfirmDialog'
import { MushafFrame } from './ui/MushafFrame'
import { EmptyState, StatusBadge } from './ui/Primitives'
import { SearchFilterBar } from './ui/SearchFilterBar'
import { VoiceRecorder } from './VoiceRecorder'
import { WaveformPlayer } from './WaveformPlayer'

interface AssignmentsViewProps {
  chapters: Chapter[]
  lessons: Lesson[]
  submissions: Submission[]
  grades: StudentGrade[]
  lessonProgressMap: Record<string, LessonProgress>
  currentUser: Profile | null
  focusedAssignmentLessonId?: string | null
  onClearFocusedAssignment?: () => void
  onOpenLesson: (lessonId: string) => void
  onOpenCorrection: (submissionId?: string) => void
  onOpenAuth: (tab?: 'login' | 'register') => void
  onSubmissionCreated: () => Promise<void>
  onRecordingDirtyChange: (dirty: boolean) => void
}

type AssignmentFilter =
  | 'all'
  | 'required'
  | 'submitted'
  | 'pending_review'
  | 'corrected'

export function AssignmentsView({
  chapters,
  lessons,
  submissions,
  grades,
  lessonProgressMap,
  currentUser,
  focusedAssignmentLessonId,
  onClearFocusedAssignment,
  onOpenLesson,
  onOpenCorrection,
  onOpenAuth,
  onSubmissionCreated,
  onRecordingDirtyChange,
}: AssignmentsViewProps) {
  const { showToast } = useToast()
  const [selectedLessonId, setSelectedLessonId] = useState<string | null>(null)
  const [mainTab, setMainTab] = useState<'required' | 'corrections'>('required')
  const [filter, setFilter] = useState<AssignmentFilter>('all')
  const [searchQuery, setSearchQuery] = useState('')
  const [colorCodedTajweed, setColorCodedTajweed] = useState(true)
  const [recorderDirty, setRecorderDirty] = useState(false)
  const [confirmLeaveOpen, setConfirmLeaveOpen] = useState(false)
  const [justSubmittedLessonId, setJustSubmittedLessonId] = useState<string | null>(
    null
  )

  const handleDirtyChange = useCallback(
    (dirty: boolean) => {
      setRecorderDirty(dirty)
      onRecordingDirtyChange(dirty)
    },
    [onRecordingDirtyChange]
  )

  useEffect(() => {
    return () => onRecordingDirtyChange(false)
  }, [onRecordingDirtyChange])

  // Support native mobile Back button inside Assignment Details → Assignments List
  useEffect(() => {
    const onPopState = (e: PopStateEvent) => {
      const st = e.state as { sirajAssignmentId?: string | null } | null
      if (recorderDirty) {
        setConfirmLeaveOpen(true)
        try {
          window.history.pushState(
            { sirajView: 'assignments', sirajAssignmentId: selectedLessonId },
            '',
            '#assignments'
          )
        } catch {
          // Ignore
        }
        return
      }
      setSelectedLessonId(st?.sirajAssignmentId ?? null)
      setJustSubmittedLessonId(null)
    }
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  }, [recorderDirty, selectedLessonId])

  const openAssignmentDetail = useCallback((lessonId: string) => {
    setJustSubmittedLessonId(null)
    setSelectedLessonId(lessonId)
    try {
      window.history.pushState(
        { sirajView: 'assignments', sirajAssignmentId: lessonId },
        '',
        '#assignments'
      )
    } catch {
      // Ignore history restrictions
    }
  }, [])

  const isStaff =
    currentUser?.role === 'teacher' ||
    currentUser?.role === 'supervisor' ||
    currentUser?.role === 'admin'

  const assignmentLessons = useMemo(
    () =>
      lessons
        .filter(isAssignmentItem)
        .slice()
        .sort(
          (a, b) =>
            (a.order_index || a.level_order) - (b.order_index || b.level_order)
        ),
    [lessons]
  )

  const latestSubmissionByLesson = useMemo(
    () => buildLatestSubmissionMap(submissions),
    [submissions]
  )

  const gradeByLesson = useMemo(() => {
    const map = new Map<string, StudentGrade>()
    for (const g of grades) {
      if (!map.has(g.lesson_id)) map.set(g.lesson_id, g)
    }
    return map
  }, [grades])

  const getPrereqStatus = useCallback(
    (assignment: Lesson) =>
      getAssignmentPrerequisiteStatus(
        assignment,
        lessons,
        lessonProgressMap,
        isStaff
      ),
    [lessons, lessonProgressMap, isStaff]
  )

  useEffect(() => {
    if (!focusedAssignmentLessonId) return
    const target = assignmentLessons.find((l) => l.id === focusedAssignmentLessonId)
    if (target) {
      setSelectedLessonId(target.id)
      setJustSubmittedLessonId(null)
    }
    onClearFocusedAssignment?.()
  }, [focusedAssignmentLessonId, assignmentLessons, onClearFocusedAssignment])

  // Summary counts strictly derived from assignment lessons
  const stats = useMemo(() => {
    let required = 0
    let submitted = 0
    let pendingReview = 0
    let corrected = 0

    for (const lesson of assignmentLessons) {
      const sub = latestSubmissionByLesson.get(lesson.id)
      if (sub) {
        submitted += 1
        if (sub.status === 'pending' || sub.status === 'supervisor_checked') {
          pendingReview += 1
        } else if (sub.status === 'approved') {
          corrected += 1
        } else if (sub.status === 'needs_revision') {
          required += 1
        }
      } else {
        required += 1
      }
    }

    return {
      total: assignmentLessons.length,
      required,
      submitted,
      pendingReview,
      corrected,
    }
  }, [assignmentLessons, latestSubmissionByLesson])

  const filteredAssignments = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    return assignmentLessons.filter((lesson) => {
      const sub = latestSubmissionByLesson.get(lesson.id)
      if (filter === 'required') {
        if (sub && sub.status !== 'needs_revision') return false
      } else if (filter === 'submitted') {
        if (!sub) return false
      } else if (filter === 'pending_review') {
        if (!sub || (sub.status !== 'pending' && sub.status !== 'supervisor_checked')) {
          return false
        }
      } else if (filter === 'corrected') {
        if (!sub || (sub.status !== 'approved' && sub.status !== 'needs_revision')) {
          return false
        }
      }

      if (q) {
        const chTitle =
          chapters.find((c) => c.id === lesson.chapter_id)?.title ?? ''
        const matches =
          lesson.title.toLowerCase().includes(q) ||
          chTitle.toLowerCase().includes(q) ||
          (lesson.description ?? '').toLowerCase().includes(q)
        if (!matches) return false
      }
      return true
    })
  }, [assignmentLessons, latestSubmissionByLesson, filter, searchQuery, chapters])

  const activeLesson = useMemo(
    () => assignmentLessons.find((l) => l.id === selectedLessonId) ?? null,
    [assignmentLessons, selectedLessonId]
  )

  const activeLessonSubmissions = useMemo(() => {
    if (!activeLesson) return []
    return submissions
      .filter((s) => s.lesson_id === activeLesson.id)
      .slice()
      .sort(
        (a, b) =>
          new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
      )
  }, [activeLesson, submissions])

  const handleBackToList = () => {
    if (recorderDirty) {
      setConfirmLeaveOpen(true)
      return
    }
    setSelectedLessonId(null)
    setJustSubmittedLessonId(null)
  }

  const handleUploadRecitation = async (blob: Blob, durationSeconds: number) => {
    if (!supabase || !currentUser || !activeLesson) {
      showToast('يرجى تسجيل الدخول أولاً لإرسال الواجب', 'warning')
      onOpenAuth('login')
      return
    }

    const isFemaleStudent = currentUser.gender === 'female'
    const existingSub = latestSubmissionByLesson.get(activeLesson.id)
    const existingGrade = gradeByLesson.get(activeLesson.id)
    if (
      existingSub?.status === 'approved' ||
      (!existingSub && existingGrade?.status === 'approved')
    ) {
      showToast(
        isFemaleStudent
          ? 'تم اعتماد هذا الواجب واجتيازه بالفعل، ولا يمكن إعادة التسجيل إلا إذا طلبت المعلمة إعادة التصحيح.'
          : 'تم اعتماد هذا الواجب واجتيازه بالفعل، ولا يمكن إعادة التسجيل إلا إذا طلب الشيخ إعادة التصحيح.',
        'warning'
      )
      return
    }
    if (
      existingSub?.status === 'pending' ||
      existingSub?.status === 'supervisor_checked'
    ) {
      showToast(
        isFemaleStudent
          ? 'لديكِ تسجيل قيد المراجعة بالفعل لهذا الواجب، يرجى انتظار تصحيح المعلمة.'
          : 'لديك تسجيل قيد المراجعة بالفعل لهذا الواجب، يرجى انتظار تصحيح الشيخ.',
        'warning'
      )
      return
    }

    try {
      const storagePath = await uploadAudioBlob(blob, 'students', currentUser.id)
      const { error } = await supabase.from('submissions').insert({
        student_id: currentUser.id,
        lesson_id: activeLesson.id,
        audio_url: storagePath,
        duration_seconds: durationSeconds,
        status: 'pending',
      })

      if (error) {
        showToast(`تعذر إرسال الواجب: ${error.message}`, 'error')
        return
      }

      handleDirtyChange(false)
      setJustSubmittedLessonId(activeLesson.id)
      showToast(
        isFemaleStudent
          ? 'تم تسليم الواجب بنجاح! وصل إشعار للمعلمة للمراجعة والتصحيح.'
          : 'تم تسليم الواجب بنجاح! وصل إشعار للشيخ للمراجعة والتصحيح.',
        'success'
      )
      await onSubmissionCreated()
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'حدث خطأ أثناء رفع التسجيل الصوتي',
        'error'
      )
    }
  }

  // DEDICATED ASSIGNMENT DETAILS & RECORDING WORKSPACE
  if (activeLesson) {
    const ch = chapters.find((c) => c.id === activeLesson.chapter_id)
    const latestSub = latestSubmissionByLesson.get(activeLesson.id)
    const prereq = getPrereqStatus(activeLesson)
    const unlocked = prereq.isUnlocked
    const meta = getAssignmentStatusMeta(
      latestSub,
      unlocked,
      prereq.missingLessons.length
    )
    const grade = gradeByLesson.get(activeLesson.id)
    const visibleAtts = getVisibleAttachments(activeLesson)

    return (
      <div className="space-y-6">
        <div className="flex items-center justify-between flex-wrap gap-3 bg-white rounded-2xl border border-[#E5E2D9] px-4 py-3">
          <button
            type="button"
            onClick={handleBackToList}
            className="inline-flex items-center gap-2 px-4 py-2 min-h-[44px] rounded-xl bg-[#F8F7F3] border border-[#DFDBD0] text-[#202B24] hover:border-[#145B36] hover:text-[#145B36] text-sm font-bold transition-colors cursor-pointer"
          >
            <ArrowRight className="w-4 h-4" />
            العودة إلى قائمة الواجبات
          </button>

          {prereq.missingLessons.length > 0 && (
            <button
              type="button"
              onClick={() => onOpenLesson(prereq.missingLessons[0].id)}
              className="inline-flex items-center gap-2 px-4 py-2 min-h-[44px] rounded-xl bg-amber-50 border border-[#C6A334] text-[#8B6914] hover:bg-amber-100 text-sm font-bold transition-colors cursor-pointer"
            >
              <Headphones className="w-4 h-4" />
              الاستماع إلى «{prereq.missingLessons[0].title}»
            </button>
          )}
        </div>

        {/* Assignment Header */}
        <section className="bg-white rounded-3xl border border-[#E5E2D9] shadow-2xs p-5 sm:p-7 space-y-4">
          <div className="flex items-start justify-between flex-wrap gap-3">
            <div className="space-y-2">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="px-3 py-1 rounded-full bg-amber-50 border border-[#C6A334]/60 text-[#8B6914] text-xs font-bold">
                  {ch ? `باب ${ch.title}` : 'واجب تلاوة'} • واجب{' '}
                  {activeLesson.order_index || activeLesson.level_order}
                </span>
                <StatusBadge
                  label={meta.label}
                  badgeClass={meta.badgeClass}
                  dotColor={meta.dotColor}
                  icon={
                    !unlocked ? (
                      <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                    ) : undefined
                  }
                />
              </div>
              <h1 className="text-2xl sm:text-3xl font-extrabold text-[#202B24] leading-snug">
                {activeLesson.title}
              </h1>
              <p className="text-sm sm:text-base text-[#526058] leading-relaxed whitespace-pre-line">
                {activeLesson.description ||
                  'اقرأ الآيات الكريمة المطلوبة بتأنٍّ مراعياً أحكام التجويد، ثم سجّل تلاوتك واستمع إليها قبل الإرسال.'}
              </p>
            </div>

            {grade && (
              <div className="px-4 py-3 rounded-2xl bg-emerald-50 border border-emerald-200 text-center shrink-0">
                <div className="flex items-center justify-center gap-1.5 text-2xl font-extrabold font-mono text-[#145B36]">
                  <Award className="w-5 h-5 text-[#C6A334]" />
                  {grade.score} / {grade.max_score}
                </div>
                <p className="text-xs font-bold text-[#526058]">الدرجة المسجلة</p>
              </div>
            )}
          </div>

          {justSubmittedLessonId === activeLesson.id && (
            <div
              role="status"
              className="rounded-2xl bg-emerald-50 border-2 border-[#16804A]/50 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="w-5 h-5 text-[#16804A] shrink-0 mt-0.5" />
                <div>
                  <p className="font-extrabold text-sm sm:text-base text-[#145B36]">
                    تم تسليم الواجب بنجاح!
                  </p>
                  <p className="text-sm text-[#202B24]">
                    أصبح تسجيلك الآن قيد التصحيح، وسيصلك إشعار فور مراجعة الشيخ.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onOpenCorrection()}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] rounded-xl bg-[#145B36] text-white text-sm font-bold hover:bg-[#1D7548] shrink-0 cursor-pointer"
              >
                <ClipboardCheck className="w-4 h-4" />
                متابعة تصحيحاتي
              </button>
            </div>
          )}

          {/* Prerequisite Lessons Checklist */}
          {prereq.requiredLessons.length > 0 && (
            <div
              className={`rounded-2xl border p-4 space-y-3 ${
                unlocked
                  ? 'bg-emerald-50/60 border-emerald-200'
                  : 'bg-amber-50/80 border-[#C6A334]'
              }`}
            >
              <div className="flex items-center justify-between flex-wrap gap-2">
                <span className="text-sm font-extrabold text-[#202B24] flex items-center gap-1.5">
                  {unlocked ? (
                    <CheckCircle2 className="w-4 h-4 text-[#16804A]" />
                  ) : (
                    <Lock className="w-4 h-4 text-[#B4690E]" />
                  )}
                  الدروس الواجب سماعها قبل تسليم الواجب (
                  {prereq.completedLessons.length}/
                  {prereq.requiredLessons.length})
                </span>
                {unlocked && (
                  <span className="text-xs font-bold text-[#145B36]">
                    تم إتمام جميع الدروس — الواجب مفتوح الآن
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {prereq.requiredLessons.map((rl) => {
                  const pct = lessonProgressMap[rl.id]?.progress_percent ?? 0
                  const done =
                    Boolean(lessonProgressMap[rl.id]?.completed) || pct >= 70
                  return (
                    <button
                      key={rl.id}
                      type="button"
                      onClick={() => onOpenLesson(rl.id)}
                      className={`p-3 rounded-xl border text-right flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                        done
                          ? 'bg-white border-emerald-300 text-[#145B36]'
                          : 'bg-white border-amber-300 text-[#202B24] hover:border-[#145B36]'
                      }`}
                    >
                      <span className="text-xs sm:text-sm font-bold truncate">
                        الدرس {rl.order_index || rl.level_order}: {rl.title}
                      </span>
                      <span
                        className={`text-xs font-bold px-2 py-0.5 rounded-full shrink-0 ${
                          done
                            ? 'bg-emerald-100 text-[#145B36]'
                            : 'bg-amber-100 text-amber-950'
                        }`}
                      >
                        {done
                          ? '✓ مكتمل'
                          : pct > 0
                            ? `${pct}% — أكمل`
                            : 'استمع الآن'}
                      </span>
                    </button>
                  )
                })}
              </div>
            </div>
          )}

          {/* Assignment Attachments (if any) */}
          {visibleAtts.length > 0 && (
            <div className="space-y-2 pt-1">
              <p className="text-sm font-bold text-[#145B36] flex items-center gap-1.5">
                <Paperclip className="w-4 h-4 text-[#C6A334]" />
                ملحقات الواجب ({visibleAtts.length})
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {visibleAtts.map((att) => {
                  const safe = /^https?:\/\//i.test(att.url.trim())
                  return (
                    <a
                      key={att.id}
                      href={safe ? att.url.trim() : '#'}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center justify-between gap-2 p-3 rounded-xl bg-[#F8F7F3] border border-[#E5E2D9] hover:border-[#145B36] text-sm font-bold text-[#202B24]"
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <FileText className="w-4 h-4 text-[#C6A334] shrink-0" />
                        <span className="truncate">{att.title}</span>
                      </span>
                      <ExternalLink className="w-4 h-4 text-[#526058] shrink-0" />
                    </a>
                  )
                })}
              </div>
            </div>
          )}

          {/* Step-by-step micro guide */}
          <ol className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 pt-2">
            {(activeLesson.audio_url
              ? [
                  '١. استمع للتلاوة النموذجية',
                  '٢. اقرأ الآيات بتأنٍّ',
                  '٣. سجّل تلاوتك مثل النموذج',
                  '٤. استمع لتسجيلك ثم أرسل الواجب',
                ]
              : [
                  '١. اقرأ الآيات جيداً',
                  '٢. اضغط بدء التسجيل',
                  '٣. استمع للتسجيل للمراجعة',
                  '٤. اضغط إرسال الواجب',
                ]
            ).map((step) => (
              <li
                key={step}
                className="px-3.5 py-2.5 rounded-xl bg-[#F8F7F3] border border-[#E5E2D9] text-xs sm:text-sm font-bold text-[#202B24] text-center"
              >
                {step}
              </li>
            ))}
          </ol>
        </section>

        {/* 1. Sheikh Model Audio → 2. Required Verses → 3. Student Recording Workspace */}
        <section className="bg-[#FFFDF6] rounded-[18px] border border-[#EADFC4] p-5 sm:p-7 space-y-6">
          {/* 1. Model Recitation Audio Clip (Sheikh Recording First) */}
          {activeLesson.audio_url && (
            <div className="rounded-[18px] bg-[#F6F1E3] border border-[#EADFC4] p-4 sm:p-5 space-y-3">
              <div className="space-y-1">
                <h2 className="font-display text-lg sm:text-xl font-bold text-[#5A2A12] flex items-center gap-2">
                  <Headphones className="w-5 h-5 text-[#5E7040] shrink-0" />
                  <span>تسجيل الشيخ (التلاوة النموذجية)</span>
                </h2>
                {unlocked && (
                  <p className="text-[13px] text-[#5E7040]">
                    {isStaff
                      ? 'استمع للتلاوة النموذجية مع إمكانية التحكم في سرعة التشغيل أو إعادة التشغيل.'
                      : 'استمع لتلاوة الشيخ أولاً ثم اقرأ الآيات بالأسفل وسجّل تلاوتك مثلها.'}
                  </p>
                )}
              </div>

              {unlocked ? (
                <WaveformPlayer
                  audioSource={activeLesson.audio_url}
                  label="المقطع الصوتي النموذجي للواجب"
                  allowSpeedControl={isStaff}
                  height={56}
                />
              ) : (
                <p className="text-[13px] text-[#5A2A12] font-semibold bg-[#FFFDF6] border border-[#EADFC4] rounded-[14px] px-3.5 py-2.5">
                  يحتوي هذا الواجب على تسجيل صوتي للشيخ — سيظهر فور إتمام الدروس المطلوبة وفتح الواجب.
                </p>
              )}
            </div>
          )}

          {/* 2. Required Verses / Text */}
          {activeLesson.quran_text && (
            <div className="space-y-4">
              <div className="flex items-center justify-between flex-wrap gap-3">
                <h2 className="font-display text-xl font-bold text-[#5A2A12]">
                  الآيات المطلوبة للتلاوة
                </h2>
                <button
                  type="button"
                  onClick={() => setColorCodedTajweed((v) => !v)}
                  className={`inline-flex items-center gap-2 px-4 py-2 min-h-[42px] rounded-[21px] text-[13px] font-semibold border transition-colors cursor-pointer ${
                    colorCodedTajweed
                      ? 'bg-[#35482A] text-[#F6F1E3] border-[#35482A]'
                      : 'bg-[#EADFC4] text-[#35482A] border-[#EADFC4]'
                  }`}
                >
                  <Palette className="w-4 h-4 text-[#F2BE82]" />
                  {colorCodedTajweed
                    ? 'إخفاء ألوان التجويد'
                    : 'إظهار ألوان التجويد'}
                </button>
              </div>

              <MushafFrame
                headerTitle={activeLesson.title}
                showTajweedLegend={colorCodedTajweed}
              >
                {renderTajweedQuranText(activeLesson.quran_text, colorCodedTajweed)}
              </MushafFrame>
            </div>
          )}

          {/* 3. Student Recording & Submission Controls */}
          <div className="space-y-3 pt-2 border-t border-[#EADFC4]">
            <h2 className="font-display text-xl font-bold text-[#5A2A12]">
              تسجيل وتسليم الواجب الصوتي
            </h2>

            {!unlocked ? (
              <div className="rounded-2xl bg-amber-50 border-2 border-[#C6A334]/60 p-5 flex flex-col sm:flex-row items-center justify-between gap-4">
                <div className="flex items-start gap-3 text-sm text-[#202B24]">
                  <Lock className="w-5 h-5 text-[#B4690E] shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <p className="font-extrabold">
                      هذا الواجب مغلق حالياً حتى تُكمل سماع الدروس المرتبطة به
                    </p>
                    <p className="text-xs sm:text-sm text-[#526058]">
                      أتمّ سماع ({prereq.missingLessons.length}) دروس متبقية بنسبة
                      ٧٠٪ على الأقل ليُفتح لك التسجيل تلقائياً.
                    </p>
                  </div>
                </div>
                {prereq.missingLessons[0] && (
                  <button
                    type="button"
                    onClick={() => onOpenLesson(prereq.missingLessons[0].id)}
                    className="inline-flex items-center justify-center gap-2 px-5 py-2.5 min-h-[46px] rounded-xl bg-[#145B36] text-white text-sm font-bold hover:bg-[#1D7548] shrink-0 cursor-pointer"
                  >
                    <Headphones className="w-4 h-4 text-[#FDE68A]" />
                    استمع إلى «{prereq.missingLessons[0].title}»
                  </button>
                )}
              </div>
            ) : !currentUser ? (
              <div className="rounded-2xl bg-[#F8F7F3] border border-[#C6A334]/50 p-5 flex flex-col sm:flex-row items-center justify-between gap-4">
                <div className="space-y-1 text-center sm:text-right">
                  <p className="font-bold text-base text-[#202B24]">
                    سجّل دخولك لتتمكن من تسجيل وإرسال الواجب
                  </p>
                  <p className="text-sm text-[#526058]">
                    حساب مجاني برقم الموبايل فقط لتلقي تصحيح الشيخ ومتابعة درجاتك.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onOpenAuth('login')}
                  className="inline-flex items-center gap-2 px-5 py-2.5 min-h-[46px] rounded-xl bg-[#145B36] text-white text-sm font-bold hover:bg-[#1D7548] shrink-0 cursor-pointer"
                >
                  <LogIn className="w-4 h-4 text-[#FDE68A]" />
                  تسجيل الدخول
                </button>
              </div>
            ) : latestSub?.status === 'approved' ||
              (!latestSub && grade?.status === 'approved') ? (
              <div className="rounded-[18px] bg-[#F6F1E3] border border-[#9AA77C] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-start gap-3">
                  <CheckCircle2 className="w-6 h-6 text-[#35482A] shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <p className="font-bold text-[15px] text-[#35482A]">
                      تم اجتياز واعتماد هذا الواجب بنجاح
                      {grade ? ` (الدرجة: ${grade.score}/100)` : ''}
                    </p>
                    <p className="text-[13px] sm:text-[14px] text-[#5E7040] leading-relaxed">
                      {currentUser.gender === 'female'
                        ? 'لقد تم تصحيح تلاوتك واعتمادها من قِبل المعلمة، ولا يمكن إعادة التسجيل مرة أخرى لنفس الواجب إلا إذا اختارت المعلمة طلب إعادة التصحيح. يمكنك مراجعة الدرجة والملاحظات في قسم تصحيحاتي.'
                        : 'لقد تم تصحيح تلاوتك واعتمادها من قِبل الشيخ، ولا يمكن إعادة التسجيل مرة أخرى لنفس الواجب إلا إذا اختار الشيخ طلب إعادة التصحيح. يمكنك مراجعة الدرجة والملاحظات في قسم تصحيحاتي.'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onOpenCorrection(latestSub?.id)}
                  className="inline-flex items-center justify-center gap-2 px-5 py-2.5 min-h-[46px] rounded-[23px] bg-[#EADFC4] text-[#35482A] text-[14px] font-semibold hover:opacity-90 shrink-0 cursor-pointer"
                >
                  <ClipboardCheck className="w-4 h-4" />
                  عرض تصحيحاتي
                </button>
              </div>
            ) : latestSub &&
              (latestSub.status === 'pending' ||
                latestSub.status === 'supervisor_checked') ? (
              <div className="rounded-[18px] bg-[#F6F1E3] border border-[#EADFC4] p-5 flex items-start gap-3">
                <Clock className="w-5 h-5 text-[#5A2A12] shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <p className="font-bold text-[15px] text-[#5A2A12]">
                    تسجيلك قيد المراجعة والتصحيح الآن
                  </p>
                  <p className="text-[13px] sm:text-[14px] text-[#5E7040] leading-relaxed">
                    {currentUser.gender === 'female'
                      ? 'تم إرسال واجبك للمعلمة بنجاح. لا يمكن إرسال تسجيل جديد أثناء انتظار التصحيح؛ وسيصلك إشعار فور انتهاء المعلمة من المراجعة.'
                      : 'تم إرسال واجبك للشيخ بنجاح. لا يمكن إرسال تسجيل جديد أثناء انتظار التصحيح؛ وسيصلك إشعار فور انتهاء الشيخ من المراجعة.'}
                  </p>
                </div>
              </div>
            ) : (
              <VoiceRecorder
                onSubmit={handleUploadRecitation}
                onDirtyChange={handleDirtyChange}
                recipientGender={currentUser.gender === 'female' ? 'female' : 'male'}
                submitLabel={
                  latestSub?.status === 'needs_revision'
                    ? 'إرسال إعادة التلاوة للواجب'
                    : currentUser.gender === 'female'
                      ? 'تأكيد وإرسال الواجب للمعلمة'
                      : 'تأكيد وإرسال الواجب للشيخ'
                }
              />
            )}
          </div>
        </section>

        {/* Previous Submissions for this Assignment */}
        {currentUser && activeLessonSubmissions.length > 0 && (
          <section className="bg-white rounded-3xl border border-[#E5E2D9] p-5 sm:p-6 space-y-4">
            <h2 className="text-lg font-extrabold text-[#202B24]">
              تسليماتك السابقة لهذا الواجب ({activeLessonSubmissions.length})
            </h2>

            <div className="space-y-4">
              {activeLessonSubmissions.map((sub) => {
                const st = STATUS_META[sub.status]
                const reviewerRoleLabel =
                  sub.reviewer_role && sub.reviewer_role in ROLE_META
                    ? ROLE_META[sub.reviewer_role as keyof typeof ROLE_META].label
                    : 'المصحح'

                return (
                  <div
                    key={sub.id}
                    className="rounded-2xl border border-[#E5E2D9] bg-[#F8F7F3]/50 p-4 sm:p-5 space-y-3.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-sm text-[#526058]">
                        <span className="font-bold text-[#202B24]">
                          {formatArabicDate(sub.created_at)}
                        </span>
                        {' • '}المدة {formatDuration(sub.duration_seconds)}
                        {sub.score !== null && ` • الدرجة: ${sub.score}/100`}
                      </div>
                      <StatusBadge
                        label={st.label}
                        badgeClass={st.badgeClass}
                        dotColor={st.dotColor}
                      />
                    </div>

                    {sub.audio_expired ? (
                      <div className="flex items-center gap-2.5 px-4 py-3 rounded-xl bg-white border border-[#E5E2D9] text-sm text-[#526058]">
                        <Clock className="w-4 h-4 text-[#C6A334] shrink-0" />
                        <span>{EXPIRED_AUDIO_NOTICE}</span>
                      </div>
                    ) : (
                      <div className="space-y-3">
                        {sub.audio_url && (
                          <WaveformPlayer
                            audioSource={sub.audio_url}
                            label="تسجيلك المرسل"
                            comments={sub.timestamp_comments ?? []}
                            allowSpeedControl={isStaff}
                          />
                        )}
                        {sub.teacher_audio_url && (
                          <WaveformPlayer
                            audioSource={sub.teacher_audio_url}
                            label={`الرد الصوتي من ${sub.reviewer?.full_name || reviewerRoleLabel}`}
                            height={44}
                            compact
                          />
                        )}
                      </div>
                    )}

                    {sub.teacher_notes && (
                      <div className="rounded-xl bg-emerald-50/70 border border-emerald-200 p-4 space-y-1.5">
                        <div className="flex items-center gap-2 text-sm font-bold text-[#145B36]">
                          <MessageSquareText className="w-4 h-4 text-[#C6A334]" />
                          <span>
                            ملاحظات {sub.reviewer?.full_name || reviewerRoleLabel}
                          </span>
                        </div>
                        <p className="text-sm text-[#202B24] leading-relaxed whitespace-pre-line">
                          {sub.teacher_notes}
                        </p>
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          </section>
        )}

        <ConfirmDialog
          isOpen={confirmLeaveOpen}
          title="لديك تسجيل صوتي غير محفوظ"
          description="إذا غادرت صفحة الواجب الآن، فستفقد التسجيل الحالي قبل إرساله للشيخ. هل ترغب في المغادرة على أي حال؟"
          confirmLabel="مغادرة وتجاهل التسجيل"
          cancelLabel="البقاء وإرسال الواجب"
          variant="warning"
          onConfirm={() => {
            setConfirmLeaveOpen(false)
            handleDirtyChange(false)
            setSelectedLessonId(null)
            setJustSubmittedLessonId(null)
          }}
          onCancel={() => setConfirmLeaveOpen(false)}
        />
      </div>
    )
  }

  // ASSIGNMENTS LIST & MY CORRECTIONS TABS (Part 12)
  return (
    <div className="space-y-5 max-w-4xl mx-auto">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="space-y-1">
          <h1 className="font-display text-[26px] sm:text-[30px] font-bold text-[#5A2A12]">
            الواجبات
          </h1>
          <p className="text-[14px] text-[#5E7040]">
            سجّل تلاوتك وتابع تصحيحات الشيخ ودرجاتك في مكان واحد
          </p>
        </div>
      </div>

      {/* Two Clean Tabs: المطلوب / تصحيحاتي */}
      {currentUser && (
        <div
          role="tablist"
          aria-label="أقسام الواجبات"
          className="grid grid-cols-2 gap-2 bg-[#FFFDF6] p-1.5 rounded-[24px] border border-[#EADFC4] max-w-md"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mainTab === 'required'}
            onClick={() => setMainTab('required')}
            className={`py-2.5 px-4 min-h-[44px] rounded-[20px] text-[14px] font-semibold transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer ${
              mainTab === 'required'
                ? 'bg-[#35482A] text-[#F6F1E3]'
                : 'text-[#35482A] hover:bg-[#EADFC4]/50'
            }`}
          >
            <span>المطلوب</span>
            <span
              className={`px-2 py-0.5 rounded-full text-[13px] font-bold ${
                mainTab === 'required'
                  ? 'bg-[#F2BE82] text-[#35482A]'
                  : 'bg-[#EADFC4] text-[#5A2A12]'
              }`}
            >
              {stats.required}
            </span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={mainTab === 'corrections'}
            onClick={() => setMainTab('corrections')}
            className={`py-2.5 px-4 min-h-[44px] rounded-[20px] text-[14px] font-semibold transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer ${
              mainTab === 'corrections'
                ? 'bg-[#35482A] text-[#F6F1E3]'
                : 'text-[#35482A] hover:bg-[#EADFC4]/50'
            }`}
          >
            <span>تصحيحاتي</span>
            <span
              className={`px-2 py-0.5 rounded-full text-[13px] font-bold ${
                mainTab === 'corrections'
                  ? 'bg-[#F2BE82] text-[#35482A]'
                  : 'bg-[#EADFC4] text-[#5A2A12]'
              }`}
            >
              {submissions.length}
            </span>
          </button>
        </div>
      )}

      {mainTab === 'corrections' && currentUser ? (
        <CorrectionsView
          currentUser={currentUser}
          submissions={submissions}
          grades={grades}
          isLoading={false}
          embedded
          onGoToAssignments={(lessonId) => {
            setMainTab('required')
            if (lessonId) {
              setJustSubmittedLessonId(null)
              setSelectedLessonId(lessonId)
            }
          }}
        />
      ) : (
        <>

      {/* Compact Search & Collapsible Filter Bar */}
      <SearchFilterBar
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        searchPlaceholder="ابحث باسم الواجب أو الباب..."
        searchAriaLabel="ابحث في الواجبات"
        activeFilterCount={filter !== 'all' ? 1 : 0}
        activeFilterLabel={
          filter === 'required'
            ? 'الواجبات المطلوبة'
            : filter === 'submitted'
              ? 'التي تم تسليمها'
              : filter === 'pending_review'
                ? 'قيد التصحيح'
                : filter === 'corrected'
                  ? 'التي تم تصحيحها'
                  : undefined
        }
        onClearFilters={() => setFilter('all')}
        filterContent={
          <div
            role="group"
            aria-label="تصنيف الواجبات"
            className="flex flex-wrap gap-2"
          >
            {(
              [
                { key: 'all', label: `الكل (${stats.total})` },
                { key: 'required', label: `الواجبات المطلوبة (${stats.required})` },
                {
                  key: 'submitted',
                  label: `التي تم تسليمها (${stats.submitted})`,
                },
                {
                  key: 'pending_review',
                  label: `قيد التصحيح (${stats.pendingReview})`,
                },
                {
                  key: 'corrected',
                  label: `التي تم تصحيحها (${stats.corrected})`,
                },
              ] as const
            ).map((item) => (
              <button
                key={item.key}
                type="button"
                aria-pressed={filter === item.key}
                onClick={() => setFilter(item.key)}
                className={`px-3.5 py-2 min-h-[40px] rounded-xl text-xs sm:text-sm font-bold border transition-colors cursor-pointer ${
                  filter === item.key
                    ? 'bg-[#145B36] text-white border-[#145B36]'
                    : 'bg-[#F8F7F3] text-[#202B24] border-[#E5E2D9] hover:border-[#C6A334]'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        }
      />

      {/* Assignments Task Cards */}
      {assignmentLessons.length === 0 ? (
        <EmptyState
          icon={<Mic className="w-7 h-7" />}
          title="ليس لديك واجبات مطلوبة حالياً."
          description="ستظهر هنا كل الواجبات التي ينشرها الشيخ في خانة «إدارة الواجبات»."
          action={
            <button
              type="button"
              onClick={() => onOpenLesson('')}
              className="px-5 py-2.5 min-h-[44px] rounded-xl bg-[#145B36] text-white text-sm font-bold hover:bg-[#1D7548] cursor-pointer"
            >
              تصفح الدروس التعليمية
            </button>
          }
        />
      ) : filteredAssignments.length === 0 ? (
        <EmptyState
          icon={<Search className="w-7 h-7" />}
          title="لم نجد نتائج مطابقة لبحثك."
          description="جرّب اختيار تصنيف آخر أو مسح كلمة البحث لعرض جميع الواجبات."
          action={
            <button
              type="button"
              onClick={() => {
                setFilter('all')
                setSearchQuery('')
              }}
              className="px-5 py-2.5 min-h-[44px] rounded-xl bg-[#145B36] text-white text-sm font-bold hover:bg-[#1D7548] cursor-pointer"
            >
              إزالة الفلاتر
            </button>
          }
        />
      ) : (
        <div className="space-y-3.5">
          {filteredAssignments.map((lesson) => {
            const chapter = chapters.find((c) => c.id === lesson.chapter_id)
            const sub = latestSubmissionByLesson.get(lesson.id)
            const grade = gradeByLesson.get(lesson.id)
            const prereq = getPrereqStatus(lesson)
            const unlocked = prereq.isUnlocked
            const meta = getAssignmentStatusMeta(
              sub,
              unlocked,
              prereq.missingLessons.length
            )

            const openAssignment = () => {
              openAssignmentDetail(lesson.id)
            }

            // Locked Assignment: Compact single-line row that opens the required lesson directly (Part 12)
            if (!unlocked) {
              const targetLesson = prereq.missingLessons[0]
              return (
                <button
                  key={lesson.id}
                  type="button"
                  onClick={() => {
                    if (targetLesson) {
                      onOpenLesson(targetLesson.id)
                    } else {
                      openAssignment()
                    }
                  }}
                  className="w-full text-right bg-[#FFFDF6] rounded-[18px] border border-[#EADFC4] hover:border-[#9AA77C] px-4 py-3.5 min-h-[54px] flex items-center justify-between gap-3 transition-colors cursor-pointer"
                >
                  <span className="text-[15px] font-semibold text-[#35482A] truncate">
                    {lesson.title}
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-[13px] text-[#5E7040] shrink-0">
                    <Lock className="w-3.5 h-3.5" />
                    <span>مغلق: استمع للدرس أولاً</span>
                  </span>
                </button>
              )
            }

            return (
              <article
                key={lesson.id}
                role="button"
                tabIndex={0}
                onClick={openAssignment}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault()
                    openAssignment()
                  }
                }}
                className="group bg-[#FFFDF6] rounded-[18px] border-[1.5px] border-[#35482A]/20 hover:border-[#35482A]/55 p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#35482A] focus-visible:ring-offset-2"
              >
                <div className="space-y-2.5 flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="px-2.5 py-1 rounded-lg bg-[#F8F7F3] border border-[#E5E2D9] text-xs font-bold text-[#526058]">
                      {chapter ? `باب ${chapter.title}` : 'واجب عام'} • واجب{' '}
                      {lesson.order_index || lesson.level_order}
                    </span>
                    <StatusBadge
                      label={meta.label}
                      badgeClass={meta.badgeClass}
                      dotColor={meta.dotColor}
                      icon={
                        !unlocked ? (
                          <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                        ) : undefined
                      }
                    />
                    {grade && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-[#145B36] text-xs font-extrabold font-mono">
                        <Award className="w-3.5 h-3.5 text-[#C6A334]" />
                        {grade.score}/{grade.max_score}
                      </span>
                    )}
                    {lesson.audio_url && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-[#145B36] text-xs font-bold">
                        <Headphones className="w-3.5 h-3.5 text-[#C6A334]" />
                        يتضمن تلاوة نموذجية للاستماع
                      </span>
                    )}
                  </div>

                  <h2 className="text-base sm:text-lg font-extrabold text-[#202B24] leading-snug">
                    {lesson.title}
                  </h2>

                  {lesson.description && (
                    <p className="text-xs sm:text-sm text-[#526058] line-clamp-2">
                      {lesson.description}
                    </p>
                  )}

                  {/* Interactive Prerequisite Lessons Chips */}
                  {prereq.requiredLessons.length > 0 ? (
                    <div className="space-y-1.5 pt-1">
                      <p className="text-xs font-bold text-[#526058]">
                        الدروس الواجب سماعها أولاً ({prereq.completedLessons.length}
                        /{prereq.requiredLessons.length}):
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {prereq.requiredLessons.map((rl) => {
                          const pct =
                            lessonProgressMap[rl.id]?.progress_percent ?? 0
                          const done =
                            Boolean(lessonProgressMap[rl.id]?.completed) ||
                            pct >= 70
                          return (
                            <button
                              key={rl.id}
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation()
                                onOpenLesson(rl.id)
                              }}
                              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 min-h-[34px] rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                                done
                                  ? 'bg-emerald-50 border-emerald-300 text-[#145B36]'
                                  : 'bg-amber-50 border-[#C6A334]/70 text-[#8B6914] hover:bg-amber-100'
                              }`}
                            >
                              {done ? (
                                <CheckCircle2 className="w-3.5 h-3.5" />
                              ) : (
                                <Headphones className="w-3.5 h-3.5" />
                              )}
                              <span>
                                الدرس {rl.order_index || rl.level_order}:{' '}
                                {rl.title}
                                {!done && pct > 0 ? ` (${pct}%)` : ''}
                              </span>
                            </button>
                          )
                        })}
                      </div>
                    </div>
                  ) : (
                    <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[#16804A]">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>متاح مباشرة للتسجيل (لا يشترط دروساً مسبقة)</span>
                    </div>
                  )}

                  {(sub?.reviewer?.full_name || sub) && (
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#526058] pt-0.5">
                      {sub?.reviewer?.full_name && (
                        <span>المصحح: {sub.reviewer.full_name}</span>
                      )}
                      {sub && (
                        <span>آخر تسليم: {formatArabicDate(sub.created_at)}</span>
                      )}
                    </div>
                  )}
                </div>

                <div className="flex flex-col sm:flex-row lg:flex-col items-stretch gap-2 shrink-0 lg:min-w-[210px]">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation()
                      openAssignment()
                    }}
                    className={`inline-flex items-center justify-center gap-2 px-5 py-2.5 min-h-[46px] rounded-[23px] text-[14px] font-semibold transition-opacity cursor-pointer ${
                      meta.key === 'new' || meta.key === 'needs_revision'
                        ? 'bg-[#35482A] text-[#F6F1E3] hover:opacity-95'
                        : 'bg-[#EADFC4] text-[#35482A] hover:opacity-90'
                    }`}
                  >
                    <Mic className="w-4 h-4" />
                    <span>{meta.ctaLabel}</span>
                  </button>
                </div>
              </article>
            )
          })}
        </div>
      )}
        </>
      )}
    </div>
  )
}
