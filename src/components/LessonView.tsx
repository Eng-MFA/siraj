import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  Bell,
  BellRing,
  BookOpen,
  ChevronDown,
  ChevronLeft,
  ChevronUp,
  ClipboardCheck,
  ExternalLink,
  FileText,
  Film,
  Headphones,
  Layers,
  Lock,
  Mic,
  Paperclip,
  PlayCircle,
  Search,
} from 'lucide-react'
import type {
  Chapter,
  Lesson,
  LessonProgress,
  Profile,
  Submission,
} from '../types/database'
import {
  buildLatestSubmissionMap,
  getAssignmentPrerequisiteStatus,
  getAssignmentStatusMeta,
  getLessonProgressMeta,
  getLessonTypeInfo,
  getRequiredLessonIds,
  getVisibleAttachments,
  isAssignmentItem,
  isEducationalLesson,
  isLessonUnlockedInChapter,
} from '../utils/formatters'
import { getYouTubeThumbnailUrl } from '../utils/youtube'
import { AnnouncementsBanner } from './AnnouncementsBanner'
import { DualMediaPlayer } from './DualMediaPlayer'
import { useToast } from './ToastProvider'
import { EmptyState, ProgressBar, StatusBadge } from './ui/Primitives'
import { SearchFilterBar } from './ui/SearchFilterBar'

interface LessonViewProps {
  chapters: Chapter[]
  lessons: Lesson[]
  submissions: Submission[]
  lessonProgressMap: Record<string, LessonProgress>
  subscribedChapterIds: string[]
  currentUser: Profile | null
  isLoadingLessons: boolean
  announcementRefreshKey: number
  homeResetKey?: number
  focusedLessonId?: string | null
  onClearFocusedLesson?: () => void
  onLessonOpened?: (lessonId: string) => void
  onSaveLessonProgress: (
    lessonId: string,
    progressPercent: number,
    completed: boolean
  ) => Promise<void>
  onToggleChapterSubscription: (chapterId: string) => Promise<void>
  onOpenAuth: (tab?: 'login' | 'register') => void
  onOpenAssignmentForLesson: (lessonId: string) => void
  onOpenCorrectionForLesson: (submissionId?: string) => void
}

type LessonFilterStatus = 'all' | 'not_started' | 'in_progress' | 'completed'

const CHAPTERS_PAGE_SIZE = 12

export function LessonView({
  chapters,
  lessons,
  submissions,
  lessonProgressMap,
  subscribedChapterIds,
  currentUser,
  isLoadingLessons,
  announcementRefreshKey,
  homeResetKey = 0,
  focusedLessonId,
  onClearFocusedLesson,
  onLessonOpened,
  onSaveLessonProgress,
  onToggleChapterSubscription,
  onOpenAuth,
  onOpenAssignmentForLesson,
  onOpenCorrectionForLesson,
}: LessonViewProps) {
  const { showToast } = useToast()
  const [selectedChapterId, setSelectedChapterId] = useState<string | null>(null)
  const [selectedLessonId, setSelectedLessonId] = useState<string | null>(null)
  const [expandedMobileLessonId, setExpandedMobileLessonId] = useState<
    string | null
  >(null)
  const [lessonTab, setLessonTab] = useState<'content' | 'assignments'>('content')
  const [searchQuery, setSearchQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState<LessonFilterStatus>('all')
  const [visibleChaptersCount, setVisibleChaptersCount] =
    useState(CHAPTERS_PAGE_SIZE)
  const [togglingSubId, setTogglingSubId] = useState<string | null>(null)

  useEffect(() => {
    if (homeResetKey > 0) {
      setSelectedChapterId(null)
      setSelectedLessonId(null)
      setLessonTab('content')
      setSearchQuery('')
      setStatusFilter('all')
    }
  }, [homeResetKey])

  // Support native mobile hardware/gesture Back button: Lesson → Chapter → Chapters List
  useEffect(() => {
    const onPopState = (e: PopStateEvent) => {
      const st = e.state as {
        sirajChapterId?: string | null
        sirajLessonId?: string | null
      } | null
      if (st && ('sirajChapterId' in st || 'sirajLessonId' in st)) {
        setSelectedChapterId(st.sirajChapterId ?? null)
        setSelectedLessonId(st.sirajLessonId ?? null)
        setLessonTab('content')
      } else {
        setSelectedLessonId(null)
        setSelectedChapterId(null)
        setLessonTab('content')
      }
    }
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  }, [])

  const openChapter = useCallback((chapterId: string | null) => {
    setSelectedChapterId(chapterId)
    setSelectedLessonId(null)
    try {
      window.history.pushState(
        { sirajView: 'lessons', sirajChapterId: chapterId, sirajLessonId: null },
        '',
        '#lessons'
      )
    } catch {
      // Ignore history restrictions
    }
  }, [])

  const isStaff =
    currentUser?.role === 'teacher' ||
    currentUser?.role === 'supervisor' ||
    currentUser?.role === 'admin'

  const educationalLessons = useMemo(
    () => lessons.filter(isEducationalLesson),
    [lessons]
  )

  const assignmentItems = useMemo(
    () => lessons.filter(isAssignmentItem),
    [lessons]
  )

  const latestSubmissionByLesson = useMemo(
    () => buildLatestSubmissionMap(submissions),
    [submissions]
  )

  const checkUnlocked = useCallback(
    (lesson: Lesson): boolean =>
      isLessonUnlockedInChapter(
        lesson,
        educationalLessons,
        lessonProgressMap,
        latestSubmissionByLesson,
        isStaff
      ),
    [educationalLessons, lessonProgressMap, latestSubmissionByLesson, isStaff]
  )

  useEffect(() => {
    if (!focusedLessonId || educationalLessons.length === 0) return
    const target = educationalLessons.find((l) => l.id === focusedLessonId)
    if (target) {
      const chId = target.chapter_id ?? '__all__'
      const unlocked = checkUnlocked(target)
      setSelectedChapterId(chId)
      if (unlocked) {
        setSelectedLessonId(target.id)
        setLessonTab('content')
        onLessonOpened?.(target.id)
      } else {
        setSelectedLessonId(null)
        showToast(
          'يرجى إكمال الدروس السابقة بنسبة ٧٠٪ أولاً لفتح هذا الدرس بالترتيب.',
          'warning'
        )
      }
      onClearFocusedLesson?.()
    }
  }, [
    focusedLessonId,
    educationalLessons,
    checkUnlocked,
    onClearFocusedLesson,
    onLessonOpened,
    showToast,
  ])

  const activeChapter = useMemo(() => {
    if (!selectedChapterId || selectedChapterId === '__all__') return null
    return chapters.find((c) => c.id === selectedChapterId) ?? null
  }, [chapters, selectedChapterId])

  // Filter chapters by search query (when on Chapters screen)
  const filteredChapters = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    if (!q) return chapters
    return chapters.filter((ch) => {
      const matchChapter =
        ch.title.toLowerCase().includes(q) ||
        (ch.description ?? '').toLowerCase().includes(q)
      const matchChildLesson = educationalLessons.some(
        (l) => l.chapter_id === ch.id && l.title.toLowerCase().includes(q)
      )
      return matchChapter || matchChildLesson
    })
  }, [chapters, educationalLessons, searchQuery])

  const baseLessonPool = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    const list =
      selectedChapterId === null
        ? []
        : selectedChapterId === '__all__'
          ? educationalLessons
          : educationalLessons.filter((l) => l.chapter_id === selectedChapterId)

    return list
      .slice()
      .sort(
        (a, b) =>
          (a.order_index || a.level_order) - (b.order_index || b.level_order)
      )
      .filter((l) => {
        if (q) {
          const matchText =
            l.title.toLowerCase().includes(q) ||
            (l.description ?? '').toLowerCase().includes(q) ||
            (l.tajweed_rules_summary ?? '').toLowerCase().includes(q)
          if (!matchText) return false
        }
        if (statusFilter !== 'all') {
          const meta = getLessonProgressMeta(
            lessonProgressMap[l.id],
            checkUnlocked(l)
          )
          if (statusFilter === 'completed' && meta.key !== 'completed') return false
          if (statusFilter === 'in_progress' && meta.key !== 'in_progress') {
            return false
          }
          if (
            statusFilter === 'not_started' &&
            meta.key !== 'not_started' &&
            meta.key !== 'locked'
          ) {
            return false
          }
        }
        return true
      })
  }, [
    educationalLessons,
    selectedChapterId,
    searchQuery,
    statusFilter,
    lessonProgressMap,
    checkUnlocked,
  ])

  const chapterOrderedLessons = useMemo(() => {
    if (!selectedChapterId) return []
    const list =
      selectedChapterId === '__all__'
        ? educationalLessons
        : educationalLessons.filter((l) => l.chapter_id === selectedChapterId)
    return list
      .slice()
      .sort(
        (a, b) =>
          (a.order_index || a.level_order) - (b.order_index || b.level_order)
      )
  }, [educationalLessons, selectedChapterId])

  const activeLesson = useMemo(() => {
    if (!selectedLessonId) return null
    return educationalLessons.find((l) => l.id === selectedLessonId) ?? null
  }, [educationalLessons, selectedLessonId])

  const activeLessonIndex = activeLesson
    ? chapterOrderedLessons.findIndex((l) => l.id === activeLesson.id)
    : -1
  const nextLessonInChapter =
    activeLessonIndex >= 0 && activeLessonIndex + 1 < chapterOrderedLessons.length
      ? chapterOrderedLessons[activeLessonIndex + 1]
      : null
  const isNextLessonUnlocked =
    nextLessonInChapter !== null && checkUnlocked(nextLessonInChapter)

  const handleOpenLesson = (lesson: Lesson) => {
    if (!checkUnlocked(lesson)) {
      showToast(
        'هذا الدرس مغلق حالياً. أكمل الدرس السابق بنسبة ٧٠٪ لفتحه بالترتيب.',
        'warning'
      )
      return
    }
    const targetChapterId = selectedChapterId ?? lesson.chapter_id ?? '__all__'
    if (!selectedChapterId && lesson.chapter_id) {
      setSelectedChapterId(lesson.chapter_id)
    }
    setSelectedLessonId(lesson.id)
    setLessonTab('content')
    try {
      window.history.pushState(
        {
          sirajView: 'lessons',
          sirajChapterId: targetChapterId,
          sirajLessonId: lesson.id,
        },
        '',
        '#lessons'
      )
    } catch {
      // Ignore history restrictions
    }
    onLessonOpened?.(lesson.id)
  }

  const handleSubscribeClick = async (chapterId: string) => {
    if (!currentUser) {
      showToast('سجّل دخولك أولاً للاشتراك في تنبيهات الباب', 'info')
      onOpenAuth('register')
      return
    }
    setTogglingSubId(chapterId)
    try {
      await onToggleChapterSubscription(chapterId)
    } finally {
      setTogglingSubId(null)
    }
  }

  const uncategorizedCount = educationalLessons.filter((l) => !l.chapter_id).length
  const isShowingLessonList = !activeLesson && selectedChapterId !== null

  // =========================================================================
  // LEVEL 3: LESSON DETAIL VIEW (2 Clear Tabs: محتوى الدرس / واجبات الدرس)
  // =========================================================================
  if (activeLesson) {
    const linkedAssignments = assignmentItems.filter((a) =>
      getRequiredLessonIds(a).includes(activeLesson.id)
    )
    const visibleAtts = getVisibleAttachments(activeLesson)
    const progressMeta = getLessonProgressMeta(
      lessonProgressMap[activeLesson.id],
      true
    )

    return (
      <div className="space-y-5 max-w-4xl mx-auto">
        {/* Desktop Breadcrumbs + Back Action */}
        <div className="flex items-center justify-between flex-wrap gap-3">
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => {
                setSelectedLessonId(null)
                if (!selectedChapterId && activeLesson.chapter_id) {
                  setSelectedChapterId(activeLesson.chapter_id)
                }
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[44px] rounded-[22px] bg-[#EADFC4] text-[#35482A] text-[14px] font-semibold hover:opacity-90 cursor-pointer"
            >
              <ArrowRight className="w-4 h-4" />
              العودة
            </button>

            <nav
              aria-label="مسار الدرس"
              className="hidden sm:flex items-center gap-1.5 text-[13px] text-[#5E7040] font-medium"
            >
              <button
                type="button"
                onClick={() => {
                  setSelectedLessonId(null)
                  setSelectedChapterId(null)
                }}
                className="hover:text-[#35482A] cursor-pointer"
              >
                الأبواب
              </button>
              <ChevronLeft className="w-4 h-4" />
              {activeChapter && (
                <>
                  <button
                    type="button"
                    onClick={() => setSelectedLessonId(null)}
                    className="hover:text-[#35482A] cursor-pointer"
                  >
                    باب {activeChapter.title}
                  </button>
                  <ChevronLeft className="w-4 h-4" />
                </>
              )}
              <span className="text-[#35482A] font-semibold truncate max-w-[220px]">
                {activeLesson.title}
              </span>
            </nav>
          </div>

          {nextLessonInChapter && isNextLessonUnlocked && (
            <button
              type="button"
              onClick={() => handleOpenLesson(nextLessonInChapter)}
              className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[44px] rounded-[22px] bg-[#35482A] text-[#F6F1E3] text-[14px] font-semibold hover:opacity-95 cursor-pointer"
            >
              <span>الدرس التالي</span>
              <ArrowLeft className="w-4 h-4 text-[#F2BE82]" />
            </button>
          )}
        </div>

        {/* Lesson Title Header */}
        <section className="bg-[#FFFDF6] rounded-[18px] border border-[#EADFC4] p-5 space-y-3">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="px-3 py-1 rounded-full bg-[#F6F1E3] border border-[#EADFC4] text-[13px] font-semibold text-[#5E7040]">
              الدرس {activeLesson.order_index || activeLesson.level_order}
            </span>
            <StatusBadge
              label={progressMeta.label}
              badgeClass={progressMeta.badgeClass}
              dotColor={progressMeta.dotColor}
            />
          </div>
          <h1 className="font-display text-2xl sm:text-[28px] font-bold text-[#5A2A12] leading-snug">
            {activeLesson.title}
          </h1>
          {activeLesson.description && (
            <p className="text-[15px] text-[#5E7040] leading-relaxed">
              {activeLesson.description}
            </p>
          )}

          {/* Two Clear Lesson Tabs: محتوى الدرس / واجبات الدرس */}
          <div
            role="tablist"
            aria-label="أقسام الدرس"
            className="grid grid-cols-2 gap-2 bg-[#F6F1E3] p-1.5 rounded-[22px] border border-[#EADFC4] pt-1.5"
          >
            <button
              type="button"
              role="tab"
              aria-selected={lessonTab === 'content'}
              onClick={() => setLessonTab('content')}
              className={`py-2.5 px-3 min-h-[44px] rounded-[18px] text-[14px] font-semibold transition-colors cursor-pointer ${lessonTab === 'content'
                ? 'bg-[#35482A] text-[#F6F1E3]'
                : 'text-[#35482A] hover:bg-[#EADFC4]/50'
                }`}
            >
              محتوى الدرس
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={lessonTab === 'assignments'}
              onClick={() => setLessonTab('assignments')}
              className={`py-2.5 px-3 min-h-[44px] rounded-[18px] text-[14px] font-semibold transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer ${lessonTab === 'assignments'
                ? 'bg-[#35482A] text-[#F6F1E3]'
                : 'text-[#35482A] hover:bg-[#EADFC4]/50'
                }`}
            >
              <span>واجبات الدرس</span>
              {linkedAssignments.length > 0 && (
                <span
                  className={`px-2 py-0.5 rounded-full text-[13px] font-bold ${lessonTab === 'assignments'
                    ? 'bg-[#F2BE82] text-[#35482A]'
                    : 'bg-[#EADFC4] text-[#5A2A12]'
                    }`}
                >
                  {linkedAssignments.length}
                </span>
              )}
            </button>
          </div>
        </section>

        {/* TAB 1: LESSON CONTENT */}
        {lessonTab === 'content' ? (
          <div className="space-y-5">
            <section className="bg-[#FFFDF6] rounded-[18px] border border-[#EADFC4] p-4 sm:p-6 space-y-5">
              <DualMediaPlayer
                lessonId={activeLesson.id}
                title={activeLesson.title}
                videoUrl={activeLesson.video_url}
                audioUrl={activeLesson.audio_url}
                initialProgress={
                  lessonProgressMap[activeLesson.id]?.progress_percent ?? 0
                }
                initialCompleted={
                  lessonProgressMap[activeLesson.id]?.completed ?? false
                }
                isLoggedIn={Boolean(currentUser)}
                allowSpeedControl={isStaff}
                onProgressChange={(pct, done) => {
                  if (currentUser) {
                    void onSaveLessonProgress(activeLesson.id, pct, done)
                  }
                }}
              />

              {activeLesson.tajweed_rules_summary && (
                <div className="pt-4 border-t border-[#EADFC4] space-y-2.5">
                  <h2 className="font-display text-lg font-bold text-[#5A2A12]">
                    ملخص أحكام التجويد
                  </h2>
                  <div className="text-[15px] text-[#35482A] leading-loose whitespace-pre-line bg-[#F6F1E3] rounded-[16px] p-4 sm:p-5 border border-[#EADFC4]">
                    {activeLesson.tajweed_rules_summary}
                  </div>
                </div>
              )}

              {visibleAtts.length > 0 && (
                <div className="pt-4 border-t border-[#EADFC4] space-y-3">
                  <h2 className="font-display text-lg font-bold text-[#5A2A12] flex items-center gap-2">
                    <Paperclip className="w-4 h-4 text-[#5E7040]" />
                    مصادر وملحقات الدرس ({visibleAtts.length})
                  </h2>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {visibleAtts.map((att) => {
                      const isSafeHttpUrl = /^https?:\/\//i.test(att.url.trim())
                      return (
                        <a
                          key={att.id}
                          href={isSafeHttpUrl ? att.url.trim() : '#'}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex items-center justify-between gap-3 p-3.5 min-h-[64px] rounded-[16px] bg-[#F6F1E3] border border-[#EADFC4] hover:border-[#5E7040] transition-colors"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            {att.type === 'pdf' ? (
                              <div className="w-10 h-10 rounded-xl bg-[#FFFDF6] border border-[#EADFC4] text-[#5A2A12] flex items-center justify-center shrink-0">
                                <FileText className="w-5 h-5" />
                              </div>
                            ) : att.type === 'image' ? (
                              <img
                                src={att.url}
                                alt={att.title}
                                loading="lazy"
                                className="w-12 h-12 rounded-xl object-contain bg-[#FFFDF6] p-0.5 border border-[#EADFC4] shrink-0"
                              />
                            ) : (
                              <div className="w-10 h-10 rounded-xl bg-[#FFFDF6] border border-[#EADFC4] text-[#35482A] flex items-center justify-center shrink-0">
                                <ExternalLink className="w-5 h-5" />
                              </div>
                            )}
                            <div className="min-w-0">
                              <p className="font-semibold text-[14px] text-[#35482A] truncate">
                                {att.title}
                              </p>
                              <p className="text-[13px] text-[#5E7040]">
                                {att.type === 'pdf'
                                  ? 'ملف PDF'
                                  : att.type === 'image'
                                    ? 'صورة توضيحية'
                                    : 'رابط إضافي'}
                              </p>
                            </div>
                          </div>
                          <ExternalLink className="w-4 h-4 text-[#5E7040] shrink-0" />
                        </a>
                      )
                    })}
                  </div>
                </div>
              )}
            </section>
          </div>
        ) : (
          /* TAB 2: LESSON ASSIGNMENTS ONLY */
          <section className="space-y-3">
            {linkedAssignments.length === 0 ? (
              <EmptyState
                icon={<Mic className="w-6 h-6" />}
                title="لا توجد واجبات مرتبطة بهذا الدرس."
                description="يمكنك متابعة الدرس التالي أو تصفح كل الواجبات من قسم «الواجبات»."
              />
            ) : (
              linkedAssignments.map((ass) => {
                const prereq = getAssignmentPrerequisiteStatus(
                  ass,
                  lessons,
                  lessonProgressMap,
                  isStaff
                )
                const sub = latestSubmissionByLesson.get(ass.id)
                const aMeta = getAssignmentStatusMeta(
                  sub,
                  prereq.isUnlocked,
                  prereq.missingLessons.length
                )

                return (
                  <div
                    key={ass.id}
                    className="bg-[#FFFDF6] rounded-[18px] border border-[#EADFC4] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="text-[16px] font-bold text-[#35482A]">
                          {ass.title}
                        </h3>
                        <StatusBadge
                          label={aMeta.label}
                          badgeClass={aMeta.badgeClass}
                          dotColor={aMeta.dotColor}
                          icon={
                            !prereq.isUnlocked ? (
                              <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                            ) : undefined
                          }
                        />
                      </div>
                      <p className="text-[13px] text-[#5E7040]">
                        {prereq.isUnlocked
                          ? 'واجب تلاوة صوتية — متاح الآن للتسجيل'
                          : `مغلق: أتمّ سماع ${prereq.missingLessons.map((m) => m.title).join('، ')} أولاً`}
                      </p>
                    </div>

                    <div className="flex flex-wrap gap-2 shrink-0">
                      {sub &&
                        (sub.status === 'approved' ||
                          sub.status === 'needs_revision') && (
                          <button
                            type="button"
                            onClick={() => onOpenCorrectionForLesson(sub.id)}
                            className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[44px] rounded-[22px] bg-[#EADFC4] text-[#35482A] text-[13px] font-semibold cursor-pointer"
                          >
                            <ClipboardCheck className="w-4 h-4" />
                            عرض التصحيح
                          </button>
                        )}
                      <button
                        type="button"
                        onClick={() => onOpenAssignmentForLesson(ass.id)}
                        className="inline-flex items-center gap-1.5 px-5 py-2 min-h-[44px] rounded-[22px] bg-[#35482A] text-[#F6F1E3] text-[14px] font-semibold hover:opacity-95 cursor-pointer"
                      >
                        <Mic className="w-4 h-4 text-[#F2BE82]" />
                        {prereq.isUnlocked ? 'فتح الواجب' : 'عرض التفاصيل'}
                      </button>
                    </div>
                  </div>
                )
              })
            )}
          </section>
        )}
      </div>
    )
  }

  // =========================================================================
  // LEVEL 1 (CHAPTERS / DOORS) & LEVEL 2 (LESSONS INSIDE SELECTED CHAPTER)
  // =========================================================================
  return (
    <div className="space-y-5 max-w-4xl mx-auto">
      {currentUser && (
        <AnnouncementsBanner refreshTrigger={announcementRefreshKey} />
      )}

      {/* Header Row */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="space-y-1">
          {isShowingLessonList && (
            <div className="flex items-center gap-2 mb-1">
              <button
                type="button"
                onClick={() => {
                  setSelectedChapterId(null)
                  setStatusFilter('all')
                  setSearchQuery('')
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 min-h-[40px] rounded-[20px] bg-[#EADFC4] text-[#35482A] text-[13px] font-semibold hover:opacity-90 cursor-pointer"
              >
                <ArrowRight className="w-4 h-4" />
                الأبواب
              </button>
            </div>
          )}
          <h1 className="font-display text-[26px] sm:text-[30px] font-bold text-[#5A2A12] leading-snug">
            {selectedChapterId === null
              ? 'الأبواب'
              : activeChapter
                ? `باب ${activeChapter.title}`
                : 'جميع الدروس'}
          </h1>
          {activeChapter?.description && (
            <p className="text-[14px] text-[#5E7040]">
              {activeChapter.description}
            </p>
          )}
        </div>

        {activeChapter && (
          <button
            type="button"
            disabled={togglingSubId === activeChapter.id}
            onClick={() => void handleSubscribeClick(activeChapter.id)}
            className={`inline-flex items-center justify-center gap-2 px-4 py-2 min-h-[44px] rounded-[22px] text-[13px] font-semibold transition-opacity cursor-pointer ${subscribedChapterIds.includes(activeChapter.id)
              ? 'bg-[#EADFC4] text-[#5A2A12]'
              : 'bg-[#35482A] text-[#F6F1E3]'
              }`}
          >
            {subscribedChapterIds.includes(activeChapter.id) ? (
              <>
                <BellRing className="w-4 h-4" />
                مشترك في التنبيهات
              </>
            ) : (
              <>
                <Bell className="w-4 h-4" />
                اشتراك في الباب
              </>
            )}
          </button>
        )}
      </div>

      {/* Unified Compact Search & Collapsible Filter Bar */}
      {(chapters.length > 0 || educationalLessons.length > 0) && (
        <SearchFilterBar
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          searchPlaceholder={
            isShowingLessonList
              ? 'ابحث عن درس داخل الباب...'
              : 'ابحث عن باب أو درس'
          }
          searchAriaLabel="ابحث عن باب أو درس"
          activeFilterCount={
            isShowingLessonList && statusFilter !== 'all' ? 1 : 0
          }
          activeFilterLabel={
            statusFilter === 'not_started'
              ? 'لم يبدأ'
              : statusFilter === 'in_progress'
                ? 'قيد المشاهدة'
                : statusFilter === 'completed'
                  ? 'مكتمل'
                  : undefined
          }
          onClearFilters={() => setStatusFilter('all')}
          filterContent={
            isShowingLessonList ? (
              <div
                role="group"
                aria-label="تصفية الدروس حسب حالة المشاهدة"
                className="flex flex-wrap items-center gap-2"
              >
                {(
                  [
                    { key: 'all', label: 'الكل' },
                    { key: 'not_started', label: 'لم يبدأ' },
                    { key: 'in_progress', label: 'قيد المشاهدة' },
                    { key: 'completed', label: 'مكتمل' },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    aria-pressed={statusFilter === item.key}
                    onClick={() => setStatusFilter(item.key)}
                    className={`px-3.5 py-2 min-h-[40px] rounded-[20px] text-[13px] font-semibold border transition-colors cursor-pointer ${statusFilter === item.key
                      ? 'bg-[#35482A] text-[#F6F1E3] border-[#35482A]'
                      : 'bg-[#F6F1E3] text-[#35482A] border-[#EADFC4] hover:border-[#9AA77C]'
                      }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            ) : undefined
          }
        />
      )}

      {/* LEVEL 1: CHAPTERS LIST (Faithful to screen_3_Chapters.html) */}
      {!isShowingLessonList && (
        <>
          {isLoadingLessons ? (
            <div className="space-y-3">
              {[1, 2, 3, 4].map((i) => (
                <div
                  key={i}
                  className="h-24 rounded-[18px] bg-[#FFFDF6] border border-[#EADFC4] animate-pulse"
                />
              ))}
            </div>
          ) : chapters.length === 0 && educationalLessons.length === 0 ? (
            <EmptyState
              icon={<Layers className="w-7 h-7" />}
              title="لم تتم إضافة أبواب بعد."
              description="ستظهر الأبواب والدروس التعليمية هنا فور نشرها من قِبل المشايخ."
            />
          ) : filteredChapters.length === 0 ? (
            <EmptyState
              icon={<Search className="w-7 h-7" />}
              title="لم نجد باباً أو درساً مطابقاً لبحثك."
              description="جرّب كلمة بحث أخرى أو امسح البحث لعرض جميع الأبواب."
              action={
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="px-5 py-2.5 min-h-[44px] rounded-[22px] bg-[#35482A] text-[#F6F1E3] text-[14px] font-semibold cursor-pointer"
                >
                  عرض كل الأبواب
                </button>
              }
            />
          ) : (
            <div className="space-y-3">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {filteredChapters
                  .slice(0, visibleChaptersCount)
                  .map((chapter) => {
                    const chapterLessonList = educationalLessons.filter(
                      (l) => l.chapter_id === chapter.id
                    )
                    const completedCount = chapterLessonList.filter(
                      (l) => lessonProgressMap[l.id]?.completed
                    ).length
                    const chapterPct =
                      chapterLessonList.length > 0
                        ? Math.round(
                          (completedCount / chapterLessonList.length) * 100
                        )
                        : 0
                    const isSubscribed = subscribedChapterIds.includes(
                      chapter.id
                    )

                    return (
                      <article
                        key={chapter.id}
                        role="button"
                        tabIndex={0}
                        onClick={() => openChapter(chapter.id)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault()
                            openChapter(chapter.id)
                          }
                        }}
                        className="bg-[#FFFDF6] rounded-[18px] border border-[#EADFC4] hover:border-[#9AA77C] p-3.5 sm:p-4 flex items-center justify-between gap-3 transition-colors cursor-pointer"
                      >
                        {/* Islamic Arch Thumbnail (Reference HTML exact shape) */}
                        <div className="w-[58px] h-[58px] siraj-arch bg-[#35482A] border-b-[8px] border-[#5E7040] overflow-hidden shrink-0 flex items-center justify-center">
                          {chapter.thumbnail_url ? (
                            <img
                              src={chapter.thumbnail_url}
                              alt={`غلاف باب ${chapter.title}`}
                              loading="lazy"
                              decoding="async"
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <BookOpen className="w-5 h-5 text-[#F2BE82]" />
                          )}
                        </div>

                        {/* Middle Info: Title + Lesson Count + Slim Progress Bar */}
                        <div className="flex-1 min-w-0 space-y-1.5">
                          <h2 className="text-[17px] font-bold text-[#35482A] truncate leading-snug">
                            باب {chapter.title}
                          </h2>
                          <div className="flex items-center gap-2 text-[13px] text-[#5E7040]">
                            <span>
                              {chapterLessonList.length}{' '}
                              {chapterLessonList.length === 1 ? 'درس' : 'دروس'}
                            </span>
                            {currentUser && chapterLessonList.length > 0 && (
                              <span>• {chapterPct}%</span>
                            )}
                          </div>
                          <ProgressBar
                            value={currentUser ? chapterPct : 0}
                            label={`نسبة التقدم في باب ${chapter.title}`}
                            size="sm"
                          />
                        </div>

                        {/* Right/End Actions: Subscribe icon + ادخل pill */}
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            disabled={togglingSubId === chapter.id}
                            onClick={(e) => {
                              e.stopPropagation()
                              void handleSubscribeClick(chapter.id)
                            }}
                            aria-label={
                              isSubscribed
                                ? 'إلغاء الاشتراك في تنبيهات الباب'
                                : 'الاشتراك في تنبيهات الباب'
                            }
                            title={
                              isSubscribed
                                ? 'مشترك في تنبيهات هذا الباب'
                                : 'تفعيل تنبيهات الدروس الجديدة'
                            }
                            className={`w-10 h-10 min-w-[40px] min-h-[40px] rounded-full flex items-center justify-center transition-colors cursor-pointer ${isSubscribed
                              ? 'bg-[#F2BE82]/40 text-[#5A2A12]'
                              : 'bg-[#F6F1E3] text-[#5E7040] hover:bg-[#EADFC4]'
                              }`}
                          >
                            {isSubscribed ? (
                              <BellRing className="w-4 h-4" />
                            ) : (
                              <Bell className="w-4 h-4" />
                            )}
                          </button>

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation()
                              openChapter(chapter.id)
                            }}
                            className="px-4 py-2 min-h-[46px] rounded-[23px] bg-[#EADFC4] text-[#35482A] text-[15px] font-semibold hover:opacity-90 cursor-pointer"
                          >
                            ادخل
                          </button>
                        </div>
                      </article>
                    )
                  })}

                {uncategorizedCount > 0 && !searchQuery.trim() && (
                  <article className="bg-[#FFFDF6] rounded-[18px] border border-[#EADFC4] p-4 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="w-[58px] h-[58px] siraj-arch bg-[#5E7040] border-b-[8px] border-[#35482A] flex items-center justify-center shrink-0">
                        <BookOpen className="w-5 h-5 text-[#F6F1E3]" />
                      </div>
                      <div>
                        <h2 className="text-[17px] font-bold text-[#35482A]">
                          دروس عامة
                        </h2>
                        <p className="text-[13px] text-[#5E7040]">
                          {uncategorizedCount} دروس
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => openChapter('__all__')}
                      className="px-4 py-2 min-h-[46px] rounded-[23px] bg-[#EADFC4] text-[#35482A] text-[15px] font-semibold cursor-pointer"
                    >
                      ادخل
                    </button>
                  </article>
                )}
              </div>

              {/* Scalability Pagination for 12+ / 20+ / 50+ chapters */}
              {filteredChapters.length > visibleChaptersCount && (
                <div className="text-center pt-2">
                  <button
                    type="button"
                    onClick={() =>
                      setVisibleChaptersCount((c) => c + CHAPTERS_PAGE_SIZE)
                    }
                    className="px-6 py-2.5 min-h-[46px] rounded-[23px] bg-[#EADFC4] text-[#35482A] text-[14px] font-semibold hover:opacity-90 cursor-pointer"
                  >
                    عرض المزيد من الأبواب (
                    {filteredChapters.length - visibleChaptersCount} متبقي)
                  </button>
                </div>
              )}
            </div>
          )}
        </>
      )}

      {/* LEVEL 2: CHAPTER LESSONS — Compact List on Mobile, Clean Grid on Desktop */}
      {isShowingLessonList && (
        <>
          {baseLessonPool.length === 0 ? (
            <EmptyState
              icon={<Search className="w-7 h-7" />}
              title={
                searchQuery || statusFilter !== 'all'
                  ? 'لم نجد دروساً مطابقة لبحثك.'
                  : 'لا توجد دروس في هذا الباب حالياً.'
              }
              description={
                searchQuery || statusFilter !== 'all'
                  ? 'جرّب إزالة الفلاتر أو البحث بكلمة أخرى.'
                  : 'سيتم عرض دروس الباب هنا فور إضافتها.'
              }
              action={
                (searchQuery || statusFilter !== 'all') && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('')
                      setStatusFilter('all')
                    }}
                    className="px-5 py-2.5 min-h-[44px] rounded-[22px] bg-[#35482A] text-[#F6F1E3] text-[14px] font-semibold cursor-pointer"
                  >
                    إزالة الفلاتر
                  </button>
                )
              }
            />
          ) : (
            <>
              {/* MOBILE COMPACT LIST with Expandable Details Preview (Works for Unlocked & Locked Lessons) */}
              <div className="sm:hidden space-y-2.5">
                {baseLessonPool.map((lesson) => {
                  const thumbUrl =
                    lesson.thumbnail_url ||
                    getYouTubeThumbnailUrl(lesson.video_url)
                  const unlocked = checkUnlocked(lesson)
                  const progressRow = lessonProgressMap[lesson.id]
                  const progressMeta = getLessonProgressMeta(
                    progressRow,
                    unlocked
                  )
                  const typeInfo = getLessonTypeInfo(lesson)
                  const isExpanded = expandedMobileLessonId === lesson.id
                  const toggleDetails = () =>
                    setExpandedMobileLessonId((prev) =>
                      prev === lesson.id ? null : lesson.id
                    )

                  return (
                    <article
                      key={lesson.id}
                      className={`bg-[#FFFDF6] rounded-[18px] border overflow-hidden transition-colors ${isExpanded
                        ? 'border-[#5E7040]'
                        : unlocked
                          ? 'border-[#EADFC4]'
                          : 'border-[#EADFC4]/80'
                        }`}
                    >
                      {/* Compact Header Row */}
                      <div className="p-3.5 flex items-center justify-between gap-2.5">
                        <button
                          type="button"
                          onClick={() =>
                            unlocked ? handleOpenLesson(lesson) : toggleDetails()
                          }
                          className="flex items-center gap-2.5 flex-1 min-w-0 text-right cursor-pointer"
                        >
                          <div
                            className={`w-10 h-10 rounded-[14px] bg-[#F6F1E3] border border-[#EADFC4] flex items-center justify-center font-bold text-[15px] shrink-0 ${unlocked ? 'text-[#35482A]' : 'text-[#5E7040]'
                              }`}
                          >
                            {unlocked ? (
                              lesson.order_index || lesson.level_order
                            ) : (
                              <Lock className="w-4 h-4 text-[#5E7040]" />
                            )}
                          </div>

                          <div className="flex-1 min-w-0 space-y-0.5">
                            <h3
                              className={`text-[15px] font-bold truncate ${unlocked ? 'text-[#35482A]' : 'text-[#5E7040]'
                                }`}
                            >
                              {lesson.title}
                            </h3>
                            <div className="flex items-center gap-1.5 text-[13px] text-[#5E7040]">
                              <span>{typeInfo.label}</span>
                              <span>•</span>
                              <span>{progressMeta.label}</span>
                              {currentUser &&
                                unlocked &&
                                progressMeta.percent > 0 && (
                                  <span className="font-mono">
                                    ({progressMeta.percent}%)
                                  </span>
                                )}
                            </div>
                          </div>
                        </button>

                        {/* Details Toggle + Open/Locked Pill */}
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={toggleDetails}
                            aria-expanded={isExpanded}
                            aria-label={
                              isExpanded
                                ? `إخفاء تفاصيل ${lesson.title}`
                                : `عرض تفاصيل ${lesson.title}`
                            }
                            className={`inline-flex items-center gap-1 px-2.5 py-2 min-h-[40px] rounded-[18px] border text-[13px] font-semibold transition-colors cursor-pointer ${isExpanded
                              ? 'bg-[#35482A] text-[#F6F1E3] border-[#35482A]'
                              : 'bg-[#F6F1E3] text-[#35482A] border-[#EADFC4]'
                              }`}
                          >
                            <span>التفاصيل</span>
                            {isExpanded ? (
                              <ChevronUp className="w-3.5 h-3.5" />
                            ) : (
                              <ChevronDown className="w-3.5 h-3.5" />
                            )}
                          </button>

                          {unlocked ? (
                            <button
                              type="button"
                              onClick={() => handleOpenLesson(lesson)}
                              className="px-3.5 py-2 min-h-[40px] rounded-[18px] bg-[#EADFC4] text-[#35482A] text-[13px] font-semibold cursor-pointer"
                            >
                              فتح
                            </button>
                          ) : (
                            <span className="px-3 py-2 min-h-[40px] rounded-[18px] bg-[#F6F1E3] text-[#5E7040] text-[13px] font-semibold inline-flex items-center">
                              مغلق
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Expandable Card Preview (Same Rich Details as Desktop — Even When Locked!) */}
                      {isExpanded && (
                        <div className="border-t border-[#EADFC4] bg-[#F6F1E3]/45">
                          {thumbUrl ? (
                            <div className="w-full bg-[#F6F1E3] border-b border-[#EADFC4] flex items-center justify-center overflow-hidden">
                              <img
                                src={thumbUrl}
                                alt={`صورة درس ${lesson.title}`}
                                loading="lazy"
                                decoding="async"
                                className="w-full h-auto max-h-[280px] object-contain mx-auto block"
                              />
                            </div>
                          ) : (
                            <div className="h-32 w-full bg-[#35482A] flex flex-col items-center justify-center p-4 text-center">
                              <BookOpen className="w-7 h-7 text-[#F2BE82] mb-1" />
                              <span className="font-display text-lg text-[#F6F1E3]">
                                الدرس {lesson.order_index || lesson.level_order}
                              </span>
                            </div>
                          )}

                          <div className="p-4 space-y-3">
                            <div className="flex items-center justify-between gap-2 flex-wrap">
                              <span className="text-[13px] font-semibold text-[#5E7040]">
                                الدرس {lesson.order_index || lesson.level_order}
                              </span>
                              <StatusBadge
                                label={progressMeta.label}
                                badgeClass={progressMeta.badgeClass}
                                dotColor={progressMeta.dotColor}
                                icon={
                                  !unlocked ? (
                                    <Lock
                                      className="w-3.5 h-3.5"
                                      aria-hidden="true"
                                    />
                                  ) : undefined
                                }
                              />
                            </div>

                            <h4 className="text-[16px] font-bold text-[#35482A] leading-snug">
                              {lesson.title}
                            </h4>

                            {lesson.description && (
                              <p className="text-[14px] text-[#5E7040] leading-relaxed">
                                {lesson.description}
                              </p>
                            )}

                            <div className="flex flex-wrap items-center gap-2 text-[13px] text-[#5E7040]">
                              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[12px] bg-[#FFFDF6] border border-[#EADFC4]">
                                {typeInfo.kind === 'audio' ? (
                                  <Headphones className="w-3.5 h-3.5 text-[#35482A]" />
                                ) : (
                                  <Film className="w-3.5 h-3.5 text-[#35482A]" />
                                )}
                                {typeInfo.label}
                              </span>

                              {getVisibleAttachments(lesson).length > 0 && (
                                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[12px] bg-[#FFFDF6] border border-[#EADFC4]">
                                  <Paperclip className="w-3.5 h-3.5 text-[#5A2A12]" />
                                  {getVisibleAttachments(lesson).length} مرفقات
                                </span>
                              )}
                            </div>

                            {currentUser && unlocked && (
                              <div className="space-y-1">
                                <div className="flex items-center justify-between text-[13px] font-semibold text-[#5E7040]">
                                  <span>نسبة المشاهدة</span>
                                  <span className="font-mono text-[#35482A]">
                                    {progressMeta.percent}%
                                  </span>
                                </div>
                                <ProgressBar
                                  value={progressMeta.percent}
                                  label={`نسبة مشاهدة درس ${lesson.title}`}
                                  size="sm"
                                />
                              </div>
                            )}

                            {unlocked ? (
                              <button
                                type="button"
                                onClick={() => handleOpenLesson(lesson)}
                                className="w-full py-2.5 min-h-[46px] rounded-[23px] bg-[#35482A] text-[#F6F1E3] text-[14px] font-semibold flex items-center justify-center gap-2 cursor-pointer"
                              >
                                <PlayCircle className="w-4 h-4 text-[#F2BE82]" />
                                <span>{progressMeta.ctaLabel}</span>
                              </button>
                            ) : (
                              <div className="rounded-[14px] bg-[#EADFC4]/55 border border-[#EADFC4] px-3.5 py-2.5 text-[13px] font-semibold text-[#5A2A12] flex items-center gap-2">
                                <Lock className="w-4 h-4 shrink-0" />
                                <span>
                                  أكمل الدرس السابق بنسبة ٧٠٪ لفتح هذا الدرس بالترتيب.
                                </span>
                              </div>
                            )}
                          </div>
                        </div>
                      )}
                    </article>
                  )
                })}
              </div>

              {/* DESKTOP / TABLET CLEAN GRID VIEW */}
              <div className="hidden sm:grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {baseLessonPool.map((lesson) => {
                  const thumbUrl =
                    lesson.thumbnail_url ||
                    getYouTubeThumbnailUrl(lesson.video_url)
                  const unlocked = checkUnlocked(lesson)
                  const progressRow = lessonProgressMap[lesson.id]
                  const progressMeta = getLessonProgressMeta(
                    progressRow,
                    unlocked
                  )
                  const typeInfo = getLessonTypeInfo(lesson)

                  return (
                    <article
                      key={lesson.id}
                      className={`bg-[#FFFDF6] rounded-[18px] border overflow-hidden flex flex-col justify-between transition-all ${unlocked
                        ? 'border-[#EADFC4] hover:border-[#5E7040]'
                        : 'border-[#EADFC4]/70 opacity-75'
                        }`}
                    >
                      <button
                        type="button"
                        disabled={!unlocked}
                        onClick={() => handleOpenLesson(lesson)}
                        className={`text-right flex-1 flex flex-col w-full ${unlocked ? 'cursor-pointer' : 'cursor-not-allowed'
                          }`}
                      >
                        {thumbUrl ? (
                          <div className="w-full h-44 bg-[#F6F1E3] border-b border-[#EADFC4] flex items-center justify-center overflow-hidden">
                            <img
                              src={thumbUrl}
                              alt={`صورة درس ${lesson.title}`}
                              loading="lazy"
                              decoding="async"
                              className="w-full h-full object-contain mx-auto block"
                            />
                          </div>
                        ) : (
                          <div className="h-36 w-full bg-[#35482A] flex flex-col items-center justify-center p-4 text-center">
                            <BookOpen className="w-7 h-7 text-[#F2BE82] mb-1.5" />
                            <span className="font-display text-lg text-[#F6F1E3]">
                              الدرس {lesson.order_index || lesson.level_order}
                            </span>
                          </div>
                        )}

                        <div className="p-4 space-y-2.5 flex-1 w-full">
                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            <span className="text-[13px] font-semibold text-[#5E7040]">
                              الدرس {lesson.order_index || lesson.level_order}
                            </span>
                            <StatusBadge
                              label={progressMeta.label}
                              badgeClass={progressMeta.badgeClass}
                              dotColor={progressMeta.dotColor}
                              icon={
                                !unlocked ? (
                                  <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                                ) : undefined
                              }
                            />
                          </div>

                          <h3 className="text-[17px] font-bold text-[#35482A] line-clamp-2 leading-snug">
                            {lesson.title}
                          </h3>

                          {lesson.description && (
                            <p className="text-[13px] text-[#5E7040] line-clamp-2 leading-relaxed">
                              {lesson.description}
                            </p>
                          )}

                          <div className="flex items-center gap-2 text-[13px] text-[#5E7040] pt-1">
                            {typeInfo.kind === 'audio' ? (
                              <Headphones className="w-4 h-4" />
                            ) : (
                              <Film className="w-4 h-4" />
                            )}
                            <span>{typeInfo.label}</span>
                          </div>

                          {currentUser && unlocked && (
                            <ProgressBar
                              value={progressMeta.percent}
                              label={`نسبة مشاهدة درس ${lesson.title}`}
                              size="sm"
                            />
                          )}
                        </div>
                      </button>

                      <div className="px-4 pb-4 pt-2 border-t border-[#EADFC4]/70">
                        <button
                          type="button"
                          disabled={!unlocked}
                          onClick={() => handleOpenLesson(lesson)}
                          className={`w-full py-2.5 min-h-[44px] rounded-[22px] text-[14px] font-semibold flex items-center justify-center gap-2 transition-opacity ${unlocked
                            ? 'bg-[#35482A] text-[#F6F1E3] hover:opacity-95 cursor-pointer'
                            : 'bg-[#EADFC4]/50 text-[#5E7040] cursor-not-allowed'
                            }`}
                        >
                          {unlocked ? (
                            <>
                              <PlayCircle className="w-4 h-4 text-[#F2BE82]" />
                              <span>{progressMeta.ctaLabel}</span>
                            </>
                          ) : (
                            <>
                              <Lock className="w-4 h-4" />
                              <span>{progressMeta.ctaLabel}</span>
                            </>
                          )}
                        </button>
                      </div>
                    </article>
                  )
                })}
              </div>
            </>
          )}
        </>
      )}
    </div>
  )
}
