import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  Bell,
  BellRing,
  BookOpen,
  CheckCircle2,
  ExternalLink,
  FileText,
  FolderOpen,
  Layers,
  Lock,
  LogIn,
  Palette,
  Paperclip,
  PlayCircle,
  Sparkles,
} from 'lucide-react'
import { supabase, uploadAudioBlob } from '../lib/supabase'
import type {
  Chapter,
  Lesson,
  LessonProgress,
  Profile,
  Submission,
} from '../types/database'
import { STATUS_META } from '../utils/formatters'
import { renderTajweedQuranText } from '../utils/tajweedHighlighter'
import { getYouTubeThumbnailUrl } from '../utils/youtube'
import { AnnouncementsBanner } from './AnnouncementsBanner'
import { DualMediaPlayer } from './DualMediaPlayer'
import { useToast } from './ToastProvider'
import { VoiceRecorder } from './VoiceRecorder'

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
  onSaveLessonProgress: (
    lessonId: string,
    progressPercent: number,
    completed: boolean
  ) => Promise<void>
  onToggleChapterSubscription: (chapterId: string) => Promise<void>
  onOpenAuth: (tab?: 'login' | 'register') => void
  onSubmissionCreated: () => Promise<void>
}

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
  onSaveLessonProgress,
  onToggleChapterSubscription,
  onOpenAuth,
  onSubmissionCreated,
}: LessonViewProps) {
  const { showToast } = useToast()
  const [selectedChapterId, setSelectedChapterId] = useState<string | null>(null)
  const [selectedLessonId, setSelectedLessonId] = useState<string | null>(null)
  const [colorCodedTajweed, setColorCodedTajweed] = useState(true)
  const [togglingSubId, setTogglingSubId] = useState<string | null>(null)

  // Clicking the Siraj logo resets back to the home Chapters view
  useEffect(() => {
    if (homeResetKey > 0) {
      setSelectedChapterId(null)
      setSelectedLessonId(null)
    }
  }, [homeResetKey])

  const isStaff =
    currentUser?.role === 'teacher' ||
    currentUser?.role === 'supervisor' ||
    currentUser?.role === 'admin'

  const latestSubmissionByLesson = useMemo(() => {
    const map = new Map<string, Submission>()
    for (const sub of submissions) {
      const existing = map.get(sub.lesson_id)
      if (
        !existing ||
        new Date(sub.created_at).getTime() >
          new Date(existing.created_at).getTime()
      ) {
        map.set(sub.lesson_id, sub)
      }
    }
    return map
  }, [submissions])

  const checkLessonUnlockedInList = useCallback(
    (list: Lesson[], indexInList: number): boolean => {
      if (isStaff || indexInList <= 0) return true
      for (let i = 0; i < indexInList; i++) {
        const prevLesson = list[i]
        if (!prevLesson) continue
        const prevDone =
          Boolean(lessonProgressMap[prevLesson.id]?.completed) ||
          latestSubmissionByLesson.get(prevLesson.id)?.status === 'approved'
        if (!prevDone) return false
      }
      return true
    },
    [isStaff, lessonProgressMap, latestSubmissionByLesson]
  )

  useEffect(() => {
    if (!focusedLessonId || lessons.length === 0) return
    const target = lessons.find((l) => l.id === focusedLessonId)
    if (target) {
      const chId = target.chapter_id ?? '__all__'
      const siblings = (
        chId === '__all__'
          ? lessons
          : lessons.filter((l) => l.chapter_id === chId)
      )
        .slice()
        .sort(
          (a, b) =>
            (a.order_index || a.level_order) - (b.order_index || b.level_order)
        )
      const targetIdx = siblings.findIndex((l) => l.id === target.id)
      const unlocked = checkLessonUnlockedInList(siblings, targetIdx)

      setSelectedChapterId(chId)
      if (unlocked) {
        setSelectedLessonId(target.id)
      } else {
        setSelectedLessonId(null)
        showToast(
          'يرجى إكمال الدروس السابقة بنسبة ٧٠٪ أولاً لفتح هذا الدرس بالترتيب',
          'warning'
        )
      }
      onClearFocusedLesson?.()
    }
  }, [
    focusedLessonId,
    lessons,
    checkLessonUnlockedInList,
    onClearFocusedLesson,
    showToast,
  ])

  const activeChapter = useMemo(() => {
    if (!selectedChapterId || selectedChapterId === '__all__') return null
    return chapters.find((c) => c.id === selectedChapterId) ?? null
  }, [chapters, selectedChapterId])

  const chapterLessons = useMemo(() => {
    if (!selectedChapterId) return []
    const list =
      selectedChapterId === '__all__'
        ? lessons
        : lessons.filter((l) => l.chapter_id === selectedChapterId)
    return list
      .slice()
      .sort(
        (a, b) =>
          (a.order_index || a.level_order) - (b.order_index || b.level_order)
      )
  }, [lessons, selectedChapterId])

  const activeLesson = useMemo(() => {
    if (!selectedLessonId) return null
    return lessons.find((l) => l.id === selectedLessonId) ?? null
  }, [lessons, selectedLessonId])

  // Strict sequential unlock: Lesson 0 is open; Lesson i opens only after EVERY previous lesson (0..i-1) is completed (70%+)
  const isLessonUnlocked = (indexInChapter: number): boolean =>
    checkLessonUnlockedInList(chapterLessons, indexInChapter)

  const activeLessonIndex = activeLesson
    ? chapterLessons.findIndex((l) => l.id === activeLesson.id)
    : -1
  const nextLessonInChapter =
    activeLessonIndex >= 0 && activeLessonIndex + 1 < chapterLessons.length
      ? chapterLessons[activeLessonIndex + 1]
      : null
  const isNextLessonUnlocked =
    nextLessonInChapter !== null && isLessonUnlocked(activeLessonIndex + 1)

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

  const handleUploadRecitation = async (blob: Blob, durationSeconds: number) => {
    if (!supabase || !currentUser || !activeLesson) {
      showToast('يرجى تسجيل الدخول أولاً لإرسال التلاوة', 'warning')
      onOpenAuth('login')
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
        showToast(`تعذر حفظ الواجب: ${error.message}`, 'error')
        return
      }

      showToast(
        'تم إرسال تلاوتك بنجاح! وصل إشعار للشيخ والمشرف للمراجعة.',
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

  const uncategorizedCount = lessons.filter((l) => !l.chapter_id).length

  return (
    <div className="space-y-6">
      {currentUser && (
        <AnnouncementsBanner refreshTrigger={announcementRefreshKey} />
      )}

      {/* LEVEL 1: CHAPTERS LIST (الأبواب الدراسية) */}
      {!selectedChapterId && !activeLesson && (
        <div className="space-y-5">
          <div className="bg-white rounded-3xl border border-slate-200/90 shadow-xs p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-2xl bg-emerald-50 text-[#0F5132] flex items-center justify-center shrink-0">
                <Layers className="w-6 h-6" />
              </div>
              <div>
                <h1 className="text-lg sm:text-xl font-extrabold text-[#1E293B]">
                  الأبواب الدراسية لمنهج سراج
                </h1>
                <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
                  اختر الباب لعرض دروسه، واشترك ليصلك إشعار فوري عند نزول أي درس جديد
                </p>
              </div>
            </div>
            <span className="text-xs font-bold text-[#0F5132] bg-emerald-50 px-3 py-1.5 rounded-full border border-emerald-200 self-start sm:self-center">
              {chapters.length} {chapters.length === 1 ? 'باب متاح' : 'أبواب متاحة'}
            </span>
          </div>

          {isLoadingLessons ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-72 rounded-3xl bg-white border border-slate-200 animate-pulse" />
              ))}
            </div>
          ) : chapters.length === 0 && lessons.length === 0 ? (
            <div className="bg-white rounded-3xl border border-slate-200 p-10 text-center text-sm text-slate-500">
              لم تتم إضافة أبواب أو دروس بعد.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {chapters.map((chapter) => {
                const count = lessons.filter(
                  (l) => l.chapter_id === chapter.id
                ).length
                const isSubscribed = subscribedChapterIds.includes(chapter.id)
                const isToggling = togglingSubId === chapter.id

                return (
                  <div
                    key={chapter.id}
                    className="bg-white rounded-3xl border border-slate-200/90 hover:border-[#C59B27] shadow-xs overflow-hidden flex flex-col justify-between transition-all group"
                  >
                    {/* Clickable Chapter Cover & Info */}
                    <button
                      type="button"
                      onClick={() => setSelectedChapterId(chapter.id)}
                      className="text-right flex-1 flex flex-col focus:outline-none"
                    >
                      <div className="relative h-44 w-full bg-gradient-to-bl from-[#0F5132] via-[#145A32] to-[#0b3d25] overflow-hidden flex items-center justify-center">
                        {chapter.thumbnail_url ? (
                          <img
                            src={chapter.thumbnail_url}
                            alt={chapter.title}
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                          />
                        ) : (
                          <div className="text-center space-y-2 p-4">
                            <div className="w-16 h-16 mx-auto rounded-2xl bg-white/10 border border-[#D4AF37]/40 flex items-center justify-center">
                              <BookOpen className="w-8 h-8 text-[#FDE68A]" />
                            </div>
                            <span className="inline-block text-xs font-bold text-[#FDE68A]/90 tracking-wide">
                              الباب {chapter.sort_order}
                            </span>
                          </div>
                        )}
                        <span className="absolute top-3 left-3 px-3 py-1 rounded-full bg-black/50 backdrop-blur-xs text-white text-xs font-bold">
                          {count} {count === 1 ? 'درس' : 'دروس'}
                        </span>
                      </div>

                      <div className="p-5 space-y-2 flex-1">
                        <h2 className="text-lg font-extrabold text-[#1E293B] group-hover:text-[#0F5132] transition-colors">
                          باب {chapter.title}
                        </h2>
                        <p className="text-xs sm:text-sm text-slate-600 leading-relaxed line-clamp-2">
                          {chapter.description || 'تصفح دروس هذا الباب وسجّل تلاوتك.'}
                        </p>
                      </div>
                    </button>

                    {/* Footer Actions under the Chapter: Enter + Subscribe */}
                    <div className="px-5 pb-5 pt-2 flex flex-col gap-2.5 border-t border-slate-100">
                      <button
                        type="button"
                        onClick={() => setSelectedChapterId(chapter.id)}
                        className="w-full py-2.5 min-h-[44px] rounded-xl bg-[#0F5132] text-white font-bold text-sm hover:bg-[#145A32] transition-colors flex items-center justify-center gap-2"
                      >
                        <FolderOpen className="w-4 h-4 text-[#FDE68A]" />
                        دخول الباب وعرض الدروس
                      </button>

                      <button
                        type="button"
                        disabled={isToggling}
                        onClick={() => void handleSubscribeClick(chapter.id)}
                        className={`w-full py-2.5 min-h-[44px] rounded-xl border text-xs sm:text-sm font-bold transition-colors flex items-center justify-center gap-2 ${
                          isSubscribed
                            ? 'bg-amber-50 border-[#C59B27] text-[#8B6914] hover:bg-amber-100'
                            : 'bg-[#FAF8F5] border-slate-300 text-slate-700 hover:border-[#0F5132] hover:text-[#0F5132]'
                        }`}
                      >
                        {isSubscribed ? (
                          <>
                            <BellRing className="w-4 h-4 text-[#C59B27]" />
                            مشترك في إشعارات الباب ✓
                          </>
                        ) : (
                          <>
                            <Bell className="w-4 h-4" />
                            اشتراك في الباب (إشعار عند أي درس جديد)
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                )
              })}

              {uncategorizedCount > 0 && (
                <div className="bg-white rounded-3xl border border-slate-200 p-5 flex flex-col justify-between space-y-4">
                  <div className="space-y-2">
                    <h2 className="text-lg font-extrabold text-[#1E293B]">
                      دروس عامة
                    </h2>
                    <p className="text-xs text-slate-600">
                      {uncategorizedCount} دروس غير مصنفة ضمن باب محدد
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedChapterId('__all__')}
                    className="w-full py-2.5 min-h-[44px] rounded-xl bg-[#0F5132] text-white font-bold text-sm"
                  >
                    عرض الدروس
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* LEVEL 2: SQUARE LESSON GRID INSIDE CHAPTER */}
      {selectedChapterId && !activeLesson && (
        <div className="space-y-5">
          <div className="bg-white rounded-3xl border border-slate-200 shadow-xs p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setSelectedChapterId(null)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[44px] rounded-xl bg-[#FAF8F5] border border-slate-200 text-slate-700 hover:border-[#0F5132] hover:text-[#0F5132] text-xs font-bold transition-colors shrink-0"
              >
                <ArrowRight className="w-4 h-4" />
                الأبواب
              </button>
              <div>
                <h1 className="text-lg sm:text-xl font-extrabold text-[#1E293B]">
                  {activeChapter ? `باب ${activeChapter.title}` : 'جميع الدروس'}
                </h1>
                {activeChapter?.description && (
                  <p className="text-xs text-slate-500 mt-0.5">
                    {activeChapter.description}
                  </p>
                )}
              </div>
            </div>

            {activeChapter && (
              <button
                type="button"
                disabled={togglingSubId === activeChapter.id}
                onClick={() => void handleSubscribeClick(activeChapter.id)}
                className={`inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] rounded-xl border text-xs sm:text-sm font-bold transition-colors shrink-0 ${
                  subscribedChapterIds.includes(activeChapter.id)
                    ? 'bg-amber-50 border-[#C59B27] text-[#8B6914]'
                    : 'bg-[#0F5132] border-[#0F5132] text-white hover:bg-[#145A32]'
                }`}
              >
                {subscribedChapterIds.includes(activeChapter.id) ? (
                  <>
                    <BellRing className="w-4 h-4" />
                    مشترك في إشعارات الباب ✓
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

          {chapterLessons.length === 0 ? (
            <div className="bg-white rounded-3xl border border-slate-200 p-10 text-center text-sm text-slate-500">
              لا توجد دروس مضافة في هذا الباب حتى الآن.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {chapterLessons.map((lesson, idx) => {
                const thumbUrl =
                  lesson.thumbnail_url || getYouTubeThumbnailUrl(lesson.video_url)
                const sub = latestSubmissionByLesson.get(lesson.id)
                const statusMeta = sub ? STATUS_META[sub.status] : null
                const progressRow = lessonProgressMap[lesson.id]
                const unlocked = isLessonUnlocked(idx)

                return (
                  <button
                    key={lesson.id}
                    type="button"
                    disabled={!unlocked}
                    onClick={() => {
                      if (unlocked) setSelectedLessonId(lesson.id)
                    }}
                    className={`group bg-white rounded-3xl border shadow-xs overflow-hidden text-right flex flex-col transition-all ${
                      unlocked
                        ? 'border-slate-200/90 hover:border-[#0F5132] hover:shadow-md cursor-pointer'
                        : 'border-slate-200 opacity-65 cursor-not-allowed'
                    }`}
                  >
                    {/* Square/Card Thumbnail */}
                    <div className="relative aspect-square sm:aspect-[4/3] w-full bg-gradient-to-bl from-[#0F5132] to-[#145A32] overflow-hidden">
                      {thumbUrl ? (
                        <img
                          src={thumbUrl}
                          alt={lesson.title}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        />
                      ) : (
                        <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center">
                          <div className="w-16 h-16 rounded-2xl bg-white/10 border border-[#D4AF37]/40 flex items-center justify-center mb-3">
                            <BookOpen className="w-8 h-8 text-[#FDE68A]" />
                          </div>
                          <span className="font-quran text-xl text-[#FDE68A]">
                            الدرس {lesson.order_index || lesson.level_order}
                          </span>
                        </div>
                      )}

                      {/* Overlay Play / Lock / Level Badge */}
                      <div className="absolute inset-0 bg-gradient-to-t from-black/65 via-transparent to-transparent" />
                      <span className="absolute top-3 right-3 px-2.5 py-1 rounded-xl bg-[#0F5132]/90 text-[#FDE68A] text-xs font-extrabold border border-[#D4AF37]/40">
                        الدرس {lesson.order_index || lesson.level_order}
                      </span>

                      {!unlocked ? (
                        <span className="absolute top-3 left-3 inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-slate-900/80 text-white border border-white/20">
                          <Lock className="w-3 h-3 text-[#D4AF37]" />
                          مغلق
                        </span>
                      ) : statusMeta ? (
                        <span
                          className={`absolute top-3 left-3 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold border shadow-xs ${statusMeta.badgeClass}`}
                        >
                          <span className={`w-1.5 h-1.5 rounded-full ${statusMeta.dotColor}`} />
                          {statusMeta.label}
                        </span>
                      ) : progressRow?.completed ? (
                        <span className="absolute top-3 left-3 inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-50 text-[#0F5132] border border-emerald-200">
                          <CheckCircle2 className="w-3 h-3" />
                          مكتمل ٧٠٪+
                        </span>
                      ) : (
                        !lesson.has_assignment && (
                          <span className="absolute top-3 left-3 px-2.5 py-1 rounded-full text-[11px] font-bold bg-white/90 text-slate-700 border border-slate-200">
                            شرح ومطالعة
                          </span>
                        )
                      )}

                      <div className="absolute bottom-3 left-3 w-10 h-10 rounded-full bg-white/90 text-[#0F5132] flex items-center justify-center shadow group-hover:scale-110 transition-transform">
                        {unlocked ? (
                          <PlayCircle className="w-6 h-6" />
                        ) : (
                          <Lock className="w-5 h-5 text-slate-500" />
                        )}
                      </div>
                    </div>

                    <div className="p-4 sm:p-5 space-y-1.5 flex-1 flex flex-col justify-between">
                      <div>
                        <h3 className="font-bold text-sm sm:text-base text-[#1E293B] group-hover:text-[#0F5132] line-clamp-2 leading-snug">
                          {lesson.title}
                        </h3>
                        {lesson.description && (
                          <p className="text-xs text-slate-500 line-clamp-2 mt-1.5 leading-relaxed">
                            {lesson.description}
                          </p>
                        )}
                      </div>

                      <div className="pt-3 mt-2 border-t border-slate-100 flex items-center justify-between text-xs font-bold">
                        {unlocked ? (
                          <span className="text-[#0F5132]">
                            {lesson.has_assignment
                              ? 'افتح الدرس والتسجيل'
                              : 'افتح الدرس'}
                          </span>
                        ) : (
                          <span className="text-slate-400">
                            أكمل الدرس السابق (٧٠٪) للفتح
                          </span>
                        )}
                        {(sub?.status === 'approved' || progressRow?.completed) && (
                          <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                        )}
                      </div>
                    </div>
                  </button>
                )
              })}
            </div>
          )}
        </div>
      )}

      {/* LEVEL 3: FULL LESSON DETAIL VIEW */}
      {activeLesson && (
        <div className="space-y-6">
          <div className="flex items-center justify-between flex-wrap gap-3 bg-white rounded-2xl border border-slate-200 px-4 py-3">
            <button
              type="button"
              onClick={() => {
                setSelectedLessonId(null)
                if (!selectedChapterId && activeLesson.chapter_id) {
                  setSelectedChapterId(activeLesson.chapter_id)
                }
              }}
              className="inline-flex items-center gap-2 px-3.5 py-2 min-h-[42px] rounded-xl bg-[#FAF8F5] border border-slate-200 text-slate-700 hover:border-[#0F5132] hover:text-[#0F5132] text-xs font-bold transition-colors"
            >
              <ArrowRight className="w-4 h-4" />
              العودة لدروس {activeChapter ? `باب ${activeChapter.title}` : 'الباب'}
            </button>

            <span className="text-xs font-bold text-slate-500">
              المستوى {activeLesson.level_order}
            </span>
          </div>

          {/* 1. Video / Audio Dual Player Card */}
          <div className="bg-white rounded-3xl border border-slate-200/90 shadow-xs p-5 sm:p-6 space-y-5">
            <div className="flex items-start justify-between flex-wrap gap-3">
              <div className="space-y-2">
                <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 text-[#0F5132] text-xs font-bold border border-emerald-200">
                  <Sparkles className="w-3.5 h-3.5 text-[#C59B27]" />
                  الدرس {activeLesson.order_index || activeLesson.level_order}
                </div>
                <h1 className="text-xl sm:text-2xl font-extrabold text-[#1E293B] leading-snug">
                  {activeLesson.title}
                </h1>
                {activeLesson.description && (
                  <p className="text-sm text-slate-600 leading-relaxed">
                    {activeLesson.description}
                  </p>
                )}
              </div>

              {nextLessonInChapter && isNextLessonUnlocked && (
                <button
                  type="button"
                  onClick={() => setSelectedLessonId(nextLessonInChapter.id)}
                  className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] rounded-xl bg-[#0F5132] text-white font-bold text-xs sm:text-sm hover:bg-[#145A32] transition-colors shadow-xs shrink-0"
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

            {/* 2. Summary & Attachments DIRECTLY underneath the Video / Audio */}
            {activeLesson.tajweed_rules_summary && (
              <div className="pt-4 border-t border-slate-100 space-y-3">
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#C59B27]" />
                  <h3 className="font-bold text-base text-[#0F5132]">
                    ملخص أحكام التجويد في هذا الدرس
                  </h3>
                </div>
                <div className="text-sm text-slate-700 leading-loose whitespace-pre-line bg-[#FAF8F5] rounded-2xl p-4 border border-slate-200/70">
                  {activeLesson.tajweed_rules_summary}
                </div>
              </div>
            )}

            {activeLesson.attachments && activeLesson.attachments.length > 0 && (
              <div className="pt-4 border-t border-slate-100 space-y-3">
                <div className="flex items-center gap-2 text-sm font-bold text-[#0F5132]">
                  <Paperclip className="w-4 h-4 text-[#C59B27]" />
                  <span>
                    ملحقات ومصادر الدرس ({activeLesson.attachments.length})
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {activeLesson.attachments.map((att) => {
                    const isSafeHttpUrl =
                      /^https?:\/\//i.test(att.url.trim())
                    return (
                    <a
                      key={att.id}
                      href={isSafeHttpUrl ? att.url.trim() : '#'}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center justify-between gap-3 p-3.5 rounded-2xl bg-[#FAF8F5] border border-slate-200 hover:border-[#0F5132] transition-colors group"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        {att.type === 'pdf' ? (
                          <div className="w-10 h-10 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
                            <FileText className="w-5 h-5" />
                          </div>
                        ) : att.type === 'image' ? (
                          <img
                            src={att.url}
                            alt={att.title}
                            className="w-10 h-10 rounded-xl object-cover border border-slate-200 shrink-0"
                          />
                        ) : (
                          <div className="w-10 h-10 rounded-xl bg-sky-50 text-sky-600 flex items-center justify-center shrink-0">
                            <ExternalLink className="w-5 h-5" />
                          </div>
                        )}
                        <div className="min-w-0">
                          <p className="font-bold text-xs sm:text-sm text-[#1E293B] truncate group-hover:text-[#0F5132]">
                            {att.title}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            {att.type === 'pdf'
                              ? 'ملف PDF — اضغط للفتح والتحميل'
                              : att.type === 'image'
                                ? 'صورة توضيحية — اضغط للمعاينة'
                                : 'رابط إضافي — اضغط للفتح'}
                          </p>
                        </div>
                      </div>
                      <ExternalLink className="w-4 h-4 text-slate-400 group-hover:text-[#0F5132] shrink-0" />
                    </a>
                    )
                  })}
                </div>
              </div>
            )}
          </div>

          {/* 3. Assignment Box (Quran Verses + Voice Recorder) — COMPLETELY HIDDEN when has_assignment = false */}
          {activeLesson.has_assignment && (
            <div className="bg-white rounded-3xl border-2 border-[#C59B27]/45 shadow-sm p-5 sm:p-8 space-y-5">
              {activeLesson.quran_text && (
                <>
                  <div className="flex items-center justify-between flex-wrap gap-3 border-b border-slate-100 pb-4">
                    <div>
                      <h3 className="font-bold text-lg text-[#0F5132]">
                        مقطع التلاوة المطلوب للواجب
                      </h3>
                      <p className="text-xs text-slate-500 mt-0.5">
                        اقرأ الآيات الكريمة التالية مراعياً أحكام الدرس
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => setColorCodedTajweed((v) => !v)}
                      className={`inline-flex items-center gap-2 px-3.5 py-2 min-h-[40px] rounded-xl text-xs font-bold border transition-colors ${
                        colorCodedTajweed
                          ? 'bg-emerald-50 text-[#0F5132] border-emerald-300'
                          : 'bg-slate-50 text-slate-600 border-slate-200'
                      }`}
                    >
                      <Palette className="w-4 h-4 text-[#C59B27]" />
                      {colorCodedTajweed
                        ? 'إخفاء ألوان التجويد'
                        : 'إظهار ألوان التجويد'}
                    </button>
                  </div>

                  {colorCodedTajweed && (
                    <div className="flex flex-wrap items-center gap-3 text-[11px] bg-[#FAF8F5] px-4 py-2.5 rounded-xl border border-slate-200/70">
                      <span className="font-bold text-slate-600">
                        دليل الألوان:
                      </span>
                      <span className="inline-flex items-center gap-1.5 text-emerald-700 font-semibold">
                        <span className="w-2.5 h-2.5 rounded-full bg-emerald-600" />
                        غنة مشددة (نّ / مّ)
                      </span>
                      <span className="inline-flex items-center gap-1.5 text-amber-700 font-semibold">
                        <span className="w-2.5 h-2.5 rounded-full bg-amber-600" />
                        حروف المد
                      </span>
                      <span className="inline-flex items-center gap-1.5 text-sky-700 font-semibold">
                        <span className="w-2.5 h-2.5 rounded-full bg-sky-600" />
                        قلقلة (قطب جد)
                      </span>
                    </div>
                  )}

                  <div className="bg-[#FAF8F5] rounded-2xl border border-[#C59B27]/25 p-5 sm:p-8 font-quran text-2xl sm:text-3xl leading-[2.5] text-[#1E293B] text-justify">
                    {renderTajweedQuranText(
                      activeLesson.quran_text,
                      colorCodedTajweed
                    )}
                  </div>
                </>
              )}

              <div className="pt-2 space-y-3">
                <h4 className="font-bold text-base text-[#1E293B]">
                  سجّل تلاوتك وأرسلها للتصحيح
                </h4>

                {currentUser ? (
                  <VoiceRecorder
                    onSubmit={handleUploadRecitation}
                    submitLabel="إرسال الواجب"
                  />
                ) : (
                  <div className="rounded-2xl bg-[#FAF8F5] border border-[#C59B27]/40 p-5 flex flex-col sm:flex-row items-center justify-between gap-4">
                    <div className="space-y-1 text-center sm:text-right">
                      <p className="font-bold text-sm text-[#1E293B]">
                        سجّل دخولك لتتمكن من إرسال تلاوتك للشيخ
                      </p>
                      <p className="text-xs text-slate-500">
                        التسجيل مجاني ويتم برقم الموبايل فقط في ثوانٍ معدودة
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onOpenAuth('register')}
                      className="inline-flex items-center justify-center gap-2 px-5 py-2.5 min-h-[44px] rounded-xl bg-[#0F5132] text-white font-bold text-sm hover:bg-[#145A32] transition-colors shrink-0"
                    >
                      <LogIn className="w-4 h-4" />
                      تسجيل الدخول / إنشاء حساب
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
