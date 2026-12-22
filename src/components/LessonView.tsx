import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  Bell,
  BellRing,
  BookOpen,
  ClipboardCheck,
  ExternalLink,
  FileText,
  Film,
  FolderOpen,
  Headphones,
  Layers,
  Lock,
  Mic,
  Paperclip,
  PlayCircle,
  Search,
  Sparkles,
  X,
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
import { EmptyState, PageHeader, ProgressBar, StatusBadge } from './ui/Primitives'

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
  const [searchQuery, setSearchQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState<LessonFilterStatus>('all')
  const [togglingSubId, setTogglingSubId] = useState<string | null>(null)

  useEffect(() => {
    if (homeResetKey > 0) {
      setSelectedChapterId(null)
      setSelectedLessonId(null)
      setSearchQuery('')
      setStatusFilter('all')
    }
  }, [homeResetKey])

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

  const baseLessonPool = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    const list =
      selectedChapterId === null
        ? q
          ? educationalLessons
          : []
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
    if (!selectedChapterId && lesson.chapter_id) {
      setSelectedChapterId(lesson.chapter_id)
    }
    setSelectedLessonId(lesson.id)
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
  const isShowingLessonGrid =
    !activeLesson &&
    (selectedChapterId !== null || searchQuery.trim().length > 0)

  return (
    <div className="space-y-6">
      {currentUser && (
        <AnnouncementsBanner refreshTrigger={announcementRefreshKey} />
      )}

      {/* SECTION HEADER + SEARCH (shown on Chapters & Lesson Grid views) */}
      {!activeLesson && (
        <div className="space-y-4">
          <PageHeader
            title={
              selectedChapterId === null
                ? 'الدروس التعليمية'
                : activeChapter
                  ? `باب ${activeChapter.title}`
                  : 'جميع الدروس'
            }
            subtitle={
              selectedChapterId === null
                ? 'اختر الباب لبدء تعلم أحكام التجويد ومشاهدة الشروحات والملخصات بالترتيب'
                : activeChapter?.description ||
                  'تصفح دروس هذا الباب وتابع تقدمك في المشاهدة والاستماع'
            }
            icon={<BookOpen className="w-6 h-6" />}
            badge={
              <span className="text-xs sm:text-sm font-bold text-[#145B36] bg-emerald-50 px-3 py-1 rounded-full border border-emerald-200">
                {selectedChapterId === null
                  ? `${chapters.length} ${chapters.length === 1 ? 'باب' : 'أبواب'}`
                  : `${baseLessonPool.length} ${baseLessonPool.length === 1 ? 'درس' : 'دروس'}`}
              </span>
            }
            actions={
              <>
                {selectedChapterId !== null && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedChapterId(null)
                      setStatusFilter('all')
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 min-h-[44px] rounded-xl bg-[#F8F7F3] border border-[#DFDBD0] text-[#202B24] hover:border-[#145B36] hover:text-[#145B36] text-sm font-bold transition-colors cursor-pointer"
                  >
                    <ArrowRight className="w-4 h-4" />
                    كل الأبواب
                  </button>
                )}

                {activeChapter && (
                  <button
                    type="button"
                    disabled={togglingSubId === activeChapter.id}
                    onClick={() => void handleSubscribeClick(activeChapter.id)}
                    className={`inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] rounded-xl border text-sm font-bold transition-colors cursor-pointer ${
                      subscribedChapterIds.includes(activeChapter.id)
                        ? 'bg-amber-50 border-[#C6A334] text-[#8B6914]'
                        : 'bg-[#145B36] border-[#145B36] text-white hover:bg-[#1D7548]'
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
              </>
            }
          />

          {/* Search & Filter Toolbar */}
          {educationalLessons.length > 0 && (
            <div className="bg-white rounded-2xl border border-[#E5E2D9] p-3.5 sm:p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div className="relative flex-1 md:max-w-md">
                <Search className="w-4 h-4 text-[#526058] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="ابحث عن درس بالعنوان أو الموضوع..."
                  aria-label="ابحث في الدروس"
                  className="w-full pr-10 pl-10 py-2.5 min-h-[44px] rounded-xl border border-[#CFCBC0] bg-[#F8F7F3]/60 focus:bg-white focus:border-[#145B36] outline-none text-sm text-[#202B24]"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="مسح البحث"
                    className="absolute left-2 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-[#526058] hover:bg-slate-200 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>

              {isShowingLessonGrid && (
                <div
                  role="group"
                  aria-label="تصفية الدروس حسب حالة المشاهدة"
                  className="flex flex-wrap items-center gap-1.5"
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
                      className={`px-3.5 py-2 min-h-[40px] rounded-xl text-xs sm:text-sm font-bold border transition-colors cursor-pointer ${
                        statusFilter === item.key
                          ? 'bg-[#145B36] text-white border-[#145B36]'
                          : 'bg-[#F8F7F3] text-[#202B24] border-[#E5E2D9] hover:border-[#C6A334]'
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* LEVEL 1: CHAPTERS GRID */}
      {!activeLesson && !isShowingLessonGrid && (
        <>
          {isLoadingLessons ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {[1, 2, 3].map((i) => (
                <div
                  key={i}
                  className="h-80 rounded-3xl bg-white border border-[#E5E2D9] animate-pulse"
                />
              ))}
            </div>
          ) : chapters.length === 0 && educationalLessons.length === 0 ? (
            <EmptyState
              icon={<Layers className="w-7 h-7" />}
              title="لا توجد دروس متاحة حالياً."
              description="سيتم نشر الأبواب والدروس التعليمية هنا فور إضافتها من قِبل المشايخ والإدارة."
            />
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {chapters.map((chapter) => {
                const chapterLessonList = educationalLessons.filter(
                  (l) => l.chapter_id === chapter.id
                )
                const completedCount = chapterLessonList.filter(
                  (l) => lessonProgressMap[l.id]?.completed
                ).length
                const chapterPct =
                  chapterLessonList.length > 0
                    ? Math.round((completedCount / chapterLessonList.length) * 100)
                    : 0
                const isSubscribed = subscribedChapterIds.includes(chapter.id)
                const isToggling = togglingSubId === chapter.id

                return (
                  <article
                    key={chapter.id}
                    className="bg-white rounded-3xl border border-[#E5E2D9] hover:border-[#C6A334] shadow-2xs overflow-hidden flex flex-col justify-between transition-all group"
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedChapterId(chapter.id)}
                      className="text-right flex-1 flex flex-col cursor-pointer"
                    >
                      {chapter.thumbnail_url ? (
                        <div className="w-full bg-[#F8F7F3] border-b border-[#EFECE4] flex items-center justify-center overflow-hidden">
                          <img
                            src={chapter.thumbnail_url}
                            alt={`غلاف باب ${chapter.title}`}
                            loading="lazy"
                            decoding="async"
                            className="w-full h-auto max-h-[380px] sm:h-52 sm:max-h-none object-contain mx-auto block"
                          />
                        </div>
                      ) : (
                        <div className="h-40 sm:h-52 w-full bg-gradient-to-bl from-[#0F5132] via-[#145B36] to-[#0b3d25] overflow-hidden flex items-center justify-center">
                          <div className="text-center space-y-2 p-4">
                            <div className="w-16 h-16 mx-auto rounded-2xl bg-white/10 border border-[#C6A334]/50 flex items-center justify-center">
                              <BookOpen className="w-8 h-8 text-[#FDE68A]" />
                            </div>
                            <span className="inline-block text-sm font-bold text-[#FDE68A]">
                              الباب {chapter.sort_order}
                            </span>
                          </div>
                        </div>
                      )}

                      <div className="p-4 sm:p-5 space-y-3 flex-1 w-full">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <span className="px-2.5 py-0.5 rounded-lg bg-[#F8F7F3] border border-[#E5E2D9] text-[#526058] text-xs font-bold">
                            الباب {chapter.sort_order}
                          </span>
                          <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-[#145B36] text-xs font-bold">
                            {chapterLessonList.length}{' '}
                            {chapterLessonList.length === 1 ? 'درس' : 'دروس'}
                          </span>
                        </div>
                        <h2 className="text-lg font-extrabold text-[#202B24] group-hover:text-[#145B36] transition-colors">
                          باب {chapter.title}
                        </h2>
                        <p className="text-sm text-[#526058] leading-relaxed line-clamp-2">
                          {chapter.description ||
                            'تصفح الدروس التعليمية في هذا الباب وتابع تقدمك خطوة بخطوة.'}
                        </p>

                        {currentUser && chapterLessonList.length > 0 && (
                          <div className="space-y-1.5 pt-1">
                            <div className="flex items-center justify-between text-xs font-bold text-[#526058]">
                              <span>
                                أتممت {completedCount} من {chapterLessonList.length}
                              </span>
                              <span className="text-[#145B36]">{chapterPct}%</span>
                            </div>
                            <ProgressBar
                              value={chapterPct}
                              label={`نسبة إكمال باب ${chapter.title}`}
                              size="sm"
                            />
                          </div>
                        )}
                      </div>
                    </button>

                    <div className="px-5 pb-5 pt-3 flex flex-col gap-2.5 border-t border-[#EFECE4]">
                      <button
                        type="button"
                        onClick={() => setSelectedChapterId(chapter.id)}
                        className="w-full py-2.5 min-h-[46px] rounded-xl bg-[#145B36] text-white font-bold text-sm hover:bg-[#1D7548] transition-colors flex items-center justify-center gap-2 cursor-pointer"
                      >
                        <FolderOpen className="w-4 h-4 text-[#FDE68A]" />
                        دخول الباب وعرض الدروس
                      </button>

                      <button
                        type="button"
                        disabled={isToggling}
                        onClick={() => void handleSubscribeClick(chapter.id)}
                        className={`w-full py-2.5 min-h-[44px] rounded-xl border text-xs sm:text-sm font-bold transition-colors flex items-center justify-center gap-2 cursor-pointer ${
                          isSubscribed
                            ? 'bg-amber-50 border-[#C6A334] text-[#8B6914] hover:bg-amber-100'
                            : 'bg-[#F8F7F3] border-[#CFCBC0] text-[#202B24] hover:border-[#145B36] hover:text-[#145B36]'
                        }`}
                      >
                        {isSubscribed ? (
                          <>
                            <BellRing className="w-4 h-4 text-[#C6A334]" />
                            مشترك في إشعارات الباب
                          </>
                        ) : (
                          <>
                            <Bell className="w-4 h-4" />
                            اشتراك في تنبيهات الدروس الجديدة
                          </>
                        )}
                      </button>
                    </div>
                  </article>
                )
              })}

              {uncategorizedCount > 0 && (
                <article className="bg-white rounded-3xl border border-[#E5E2D9] p-6 flex flex-col justify-between space-y-4">
                  <div className="space-y-2">
                    <h2 className="text-lg font-extrabold text-[#202B24]">
                      دروس عامة
                    </h2>
                    <p className="text-sm text-[#526058]">
                      {uncategorizedCount} دروس تعليمية غير مصنفة ضمن باب محدد
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedChapterId('__all__')}
                    className="w-full py-2.5 min-h-[46px] rounded-xl bg-[#145B36] text-white font-bold text-sm hover:bg-[#1D7548] cursor-pointer"
                  >
                    عرض الدروس
                  </button>
                </article>
              )}
            </div>
          )}
        </>
      )}

      {/* LEVEL 2: LESSON CARDS GRID */}
      {isShowingLessonGrid && (
        <>
          {baseLessonPool.length === 0 ? (
            <EmptyState
              icon={<Search className="w-7 h-7" />}
              title={
                searchQuery || statusFilter !== 'all'
                  ? 'لم نجد نتائج مطابقة لبحثك.'
                  : 'لا توجد دروس متاحة في هذا الباب حالياً.'
              }
              description={
                searchQuery || statusFilter !== 'all'
                  ? 'جرّب تغيير كلمة البحث أو إزالة الفلاتر لعرض جميع الدروس.'
                  : 'سيتم عرض الدروس هنا فور إضافتها من قِبل الشيخ.'
              }
              action={
                (searchQuery || statusFilter !== 'all') && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('')
                      setStatusFilter('all')
                    }}
                    className="px-5 py-2.5 min-h-[44px] rounded-xl bg-[#145B36] text-white text-sm font-bold hover:bg-[#1D7548] cursor-pointer"
                  >
                    إزالة الفلاتر
                  </button>
                )
              }
            />
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {baseLessonPool.map((lesson) => {
                const thumbUrl =
                  lesson.thumbnail_url || getYouTubeThumbnailUrl(lesson.video_url)
                const unlocked = checkUnlocked(lesson)
                const progressRow = lessonProgressMap[lesson.id]
                const progressMeta = getLessonProgressMeta(progressRow, unlocked)
                const typeInfo = getLessonTypeInfo(lesson)

                return (
                  <article
                    key={lesson.id}
                    className={`group bg-white rounded-3xl border shadow-2xs overflow-hidden flex flex-col justify-between transition-all ${
                      unlocked
                        ? 'border-[#E5E2D9] hover:border-[#145B36] hover:shadow-md'
                        : 'border-[#E5E2D9] opacity-75'
                    }`}
                  >
                    <button
                      type="button"
                      disabled={!unlocked}
                      onClick={() => handleOpenLesson(lesson)}
                      className={`text-right flex-1 flex flex-col w-full ${
                        unlocked ? 'cursor-pointer' : 'cursor-not-allowed'
                      }`}
                    >
                      {/* Thumbnail — displayed completely without cropping on all phones */}
                      {thumbUrl ? (
                        <div className="w-full bg-[#F8F7F3] border-b border-[#EFECE4] flex items-center justify-center overflow-hidden">
                          <img
                            src={thumbUrl}
                            alt={`صورة درس ${lesson.title}`}
                            loading="lazy"
                            decoding="async"
                            className="w-full h-auto max-h-[380px] sm:h-52 sm:max-h-none object-contain mx-auto block"
                          />
                        </div>
                      ) : (
                        <div className="h-40 sm:h-52 w-full bg-gradient-to-bl from-[#0F5132] to-[#1D7548] overflow-hidden flex flex-col items-center justify-center p-5 text-center">
                          <div className="w-14 h-14 rounded-2xl bg-white/10 border border-[#C6A334]/50 flex items-center justify-center mb-2">
                            <BookOpen className="w-7 h-7 text-[#FDE68A]" />
                          </div>
                          <span className="font-quran text-xl text-[#FDE68A]">
                            الدرس {lesson.order_index || lesson.level_order}
                          </span>
                        </div>
                      )}

                      {/* Content */}
                      <div className="p-4 sm:p-5 space-y-3 flex-1 w-full">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <span className="px-2.5 py-1 rounded-lg bg-emerald-50 text-[#145B36] text-xs font-extrabold border border-emerald-200">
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

                        <h3 className="font-bold text-base sm:text-lg text-[#202B24] group-hover:text-[#145B36] line-clamp-2 leading-snug">
                          {lesson.title}
                        </h3>

                        {lesson.description && (
                          <p className="text-sm text-[#526058] line-clamp-2 leading-relaxed">
                            {lesson.description}
                          </p>
                        )}

                        {/* Lesson type & metadata chips */}
                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#F8F7F3] border border-[#E5E2D9] text-xs font-semibold text-[#526058]">
                            {typeInfo.kind === 'audio' ? (
                              <Headphones className="w-3.5 h-3.5 text-[#145B36]" />
                            ) : (
                              <Film className="w-3.5 h-3.5 text-[#145B36]" />
                            )}
                            {typeInfo.label}
                          </span>

                          {getVisibleAttachments(lesson).length > 0 && (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#F8F7F3] border border-[#E5E2D9] text-xs font-semibold text-[#526058]">
                              <Paperclip className="w-3.5 h-3.5 text-[#C6A334]" />
                              {getVisibleAttachments(lesson).length} مرفقات
                            </span>
                          )}

                          {assignmentItems.some((a) =>
                            getRequiredLessonIds(a).includes(lesson.id)
                          ) && (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-50 border border-[#C6A334]/50 text-xs font-bold text-[#8B6914]">
                              <Mic className="w-3.5 h-3.5" />
                              مطلوب لفتح واجب
                            </span>
                          )}
                        </div>

                        {currentUser && unlocked && (
                          <div className="space-y-1.5 pt-1">
                            <div className="flex items-center justify-between text-xs font-bold text-[#526058]">
                              <span>نسبة المشاهدة</span>
                              <span className="font-mono text-[#145B36]">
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
                      </div>
                    </button>

                    {/* Clear Primary Action */}
                    <div className="px-5 pb-4 pt-3 border-t border-[#EFECE4]">
                      <button
                        type="button"
                        disabled={!unlocked}
                        onClick={() => handleOpenLesson(lesson)}
                        className={`w-full py-2.5 min-h-[44px] rounded-xl text-sm font-bold flex items-center justify-center gap-2 transition-colors ${
                          unlocked
                            ? 'bg-[#145B36] text-white hover:bg-[#1D7548] cursor-pointer'
                            : 'bg-slate-100 text-slate-600 cursor-not-allowed'
                        }`}
                      >
                        {unlocked ? (
                          <>
                            <PlayCircle className="w-4 h-4 text-[#FDE68A]" />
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
          )}
        </>
      )}

      {/* LEVEL 3: PURE LEARNING LESSON DETAIL VIEW */}
      {activeLesson && (
        <div className="space-y-6">
          <div className="flex items-center justify-between flex-wrap gap-3 bg-white rounded-2xl border border-[#E5E2D9] px-4 py-3">
            <button
              type="button"
              onClick={() => {
                setSelectedLessonId(null)
                if (!selectedChapterId && activeLesson.chapter_id) {
                  setSelectedChapterId(activeLesson.chapter_id)
                }
              }}
              className="inline-flex items-center gap-2 px-4 py-2 min-h-[44px] rounded-xl bg-[#F8F7F3] border border-[#DFDBD0] text-[#202B24] hover:border-[#145B36] hover:text-[#145B36] text-sm font-bold transition-colors cursor-pointer"
            >
              <ArrowRight className="w-4 h-4" />
              العودة لدروس {activeChapter ? `باب ${activeChapter.title}` : 'الباب'}
            </button>

            <span className="text-sm font-bold text-[#526058]">
              الدرس {activeLesson.order_index || activeLesson.level_order}
            </span>
          </div>

          <article className="bg-white rounded-3xl border border-[#E5E2D9] shadow-2xs p-5 sm:p-7 space-y-6">
            <div className="flex items-start justify-between flex-wrap gap-4">
              <div className="space-y-2.5 max-w-3xl">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 text-[#145B36] text-xs sm:text-sm font-bold border border-emerald-200">
                    <Sparkles className="w-3.5 h-3.5 text-[#C6A334]" />
                    الدرس {activeLesson.order_index || activeLesson.level_order}
                  </span>
                  <StatusBadge
                    label={
                      getLessonProgressMeta(
                        lessonProgressMap[activeLesson.id],
                        true
                      ).label
                    }
                    badgeClass={
                      getLessonProgressMeta(
                        lessonProgressMap[activeLesson.id],
                        true
                      ).badgeClass
                    }
                    dotColor={
                      getLessonProgressMeta(
                        lessonProgressMap[activeLesson.id],
                        true
                      ).dotColor
                    }
                  />
                </div>
                <h1 className="text-2xl sm:text-3xl font-extrabold text-[#202B24] leading-snug">
                  {activeLesson.title}
                </h1>
                {activeLesson.description && (
                  <p className="text-base text-[#526058] leading-relaxed">
                    {activeLesson.description}
                  </p>
                )}
              </div>

              {nextLessonInChapter && isNextLessonUnlocked && (
                <button
                  type="button"
                  onClick={() => handleOpenLesson(nextLessonInChapter)}
                  className="inline-flex items-center gap-2 px-5 py-2.5 min-h-[46px] rounded-xl bg-[#145B36] text-white font-bold text-sm hover:bg-[#1D7548] transition-colors shadow-xs shrink-0 cursor-pointer"
                >
                  <span>الدرس التالي</span>
                  <ArrowLeft className="w-4 h-4 text-[#FDE68A]" />
                </button>
              )}
            </div>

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
              onProgressChange={(pct, done) => {
                if (currentUser) {
                  void onSaveLessonProgress(activeLesson.id, pct, done)
                }
              }}
            />

            {/* Tajweed Rules Summary */}
            {activeLesson.tajweed_rules_summary && (
              <section className="pt-5 border-t border-[#EFECE4] space-y-3">
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#C6A334]" />
                  <h2 className="font-bold text-lg text-[#145B36]">
                    ملخص أحكام التجويد في هذا الدرس
                  </h2>
                </div>
                <div className="text-base text-[#202B24] leading-loose whitespace-pre-line bg-[#F8F7F3] rounded-2xl p-5 border border-[#E5E2D9]">
                  {activeLesson.tajweed_rules_summary}
                </div>
              </section>
            )}

            {/* Learning Resources / Attachments */}
            {getVisibleAttachments(activeLesson).length > 0 && (
              <section className="pt-5 border-t border-[#EFECE4] space-y-3">
                <div className="flex items-center gap-2 text-base font-bold text-[#145B36]">
                  <Paperclip className="w-5 h-5 text-[#C6A334]" />
                  <h2>
                    مصادر وملحقات الدرس ({getVisibleAttachments(activeLesson).length})
                  </h2>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {getVisibleAttachments(activeLesson).map((att) => {
                    const isSafeHttpUrl = /^https?:\/\//i.test(att.url.trim())
                    return (
                      <a
                        key={att.id}
                        href={isSafeHttpUrl ? att.url.trim() : '#'}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center justify-between gap-3 p-4 min-h-[68px] rounded-2xl bg-[#F8F7F3] border border-[#E5E2D9] hover:border-[#145B36] transition-colors group"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          {att.type === 'pdf' ? (
                            <div className="w-11 h-11 rounded-xl bg-rose-50 text-[#C62828] flex items-center justify-center shrink-0">
                              <FileText className="w-5 h-5" />
                            </div>
                          ) : att.type === 'image' ? (
                            <img
                              src={att.url}
                              alt={att.title}
                              loading="lazy"
                              className="w-14 h-14 rounded-xl object-contain bg-white p-0.5 border border-[#E5E2D9] shrink-0"
                            />
                          ) : (
                            <div className="w-11 h-11 rounded-xl bg-sky-50 text-sky-700 flex items-center justify-center shrink-0">
                              <ExternalLink className="w-5 h-5" />
                            </div>
                          )}
                          <div className="min-w-0">
                            <p className="font-bold text-sm sm:text-base text-[#202B24] truncate group-hover:text-[#145B36]">
                              {att.title}
                            </p>
                            <p className="text-xs sm:text-sm text-[#526058]">
                              {att.type === 'pdf'
                                ? 'ملف PDF — اضغط للفتح والتحميل'
                                : att.type === 'image'
                                  ? 'صورة توضيحية — اضغط للمعاينة'
                                  : 'رابط إضافي — اضغط للفتح'}
                            </p>
                          </div>
                        </div>
                        <ExternalLink className="w-4 h-4 text-[#526058] group-hover:text-[#145B36] shrink-0" />
                      </a>
                    )
                  })}
                </div>
              </section>
            )}
          </article>

          {/* Assignments unlocked by listening to this lesson */}
          {(() => {
            const linkedAssignments = assignmentItems.filter((a) =>
              getRequiredLessonIds(a).includes(activeLesson.id)
            )
            if (linkedAssignments.length === 0) return null

            return (
              <section
                aria-label="الواجبات المرتبطة بهذا الدرس"
                className="bg-amber-50/60 rounded-3xl border-2 border-[#C6A334]/55 p-5 sm:p-6 space-y-4"
              >
                <div className="space-y-1">
                  <span className="inline-flex items-center gap-1.5 text-sm font-extrabold text-[#145B36]">
                    <Mic className="w-4 h-4 text-[#C6A334]" />
                    الواجبات المرتبطة بسماع هذا الدرس ({linkedAssignments.length})
                  </span>
                  <p className="text-xs sm:text-sm text-[#526058]">
                    يُفتح كل واجب في خانة «الواجبات» تلقائياً بعد إتمام سماع جميع الدروس المرتبطة به بنسبة ٧٠٪+.
                  </p>
                </div>

                <div className="space-y-3">
                  {linkedAssignments.map((ass) => {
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
                        className="bg-white rounded-2xl border border-[#E5E2D9] p-4 flex flex-col md:flex-row md:items-center justify-between gap-3"
                      >
                        <div className="space-y-1.5 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-bold text-sm sm:text-base text-[#202B24]">
                              {ass.title}
                            </span>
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
                          {!prereq.isUnlocked && prereq.missingLessons.length > 0 && (
                            <p className="text-xs text-[#526058]">
                              متبقٍ للسماع:{' '}
                              {prereq.missingLessons.map((m) => m.title).join('، ')}
                            </p>
                          )}
                        </div>

                        <div className="flex flex-wrap gap-2 shrink-0">
                          {sub &&
                            (sub.status === 'approved' ||
                              sub.status === 'needs_revision') && (
                              <button
                                type="button"
                                onClick={() => onOpenCorrectionForLesson(sub.id)}
                                className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[42px] rounded-xl bg-white border border-[#145B36] text-[#145B36] text-xs sm:text-sm font-bold hover:bg-emerald-50 cursor-pointer"
                              >
                                <ClipboardCheck className="w-4 h-4" />
                                عرض التصحيح
                              </button>
                            )}
                          <button
                            type="button"
                            onClick={() => onOpenAssignmentForLesson(ass.id)}
                            className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[42px] rounded-xl bg-[#145B36] text-white text-xs sm:text-sm font-bold hover:bg-[#1D7548] cursor-pointer"
                          >
                            <Mic className="w-4 h-4 text-[#FDE68A]" />
                            {prereq.isUnlocked ? 'فتح الواجب' : 'عرض الواجب'}
                            <ArrowLeft className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    )
                  })}
                </div>
              </section>
            )
          })()}
        </div>
      )}
    </div>
  )
}
