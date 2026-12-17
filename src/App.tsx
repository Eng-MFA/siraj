import { useCallback, useEffect, useState } from 'react'
import {
  BookOpen,
  ClipboardCheck,
  Download,
  GraduationCap,
  Layers,
  LogIn,
  LogOut,
  Megaphone,
  Share2,
  Shield,
  ShieldAlert,
  UserCircle2,
} from 'lucide-react'
import { AdminDashboard } from './components/AdminDashboard'
import { AnnouncementsManager } from './components/AnnouncementsManager'
import { AuthModal } from './components/AuthModal'
import { BrandLogo } from './components/BrandLogo'
import { CurriculumManager } from './components/CurriculumManager'
import { ErrorBoundary } from './components/ErrorBoundary'
import { LessonView } from './components/LessonView'
import { NotificationsBell } from './components/NotificationsBell'
import { PlatformAlertBanner } from './components/PlatformAlertBanner'
import { ProfilePage } from './components/ProfilePage'
import { PwaInstallBanner, usePwaInstall } from './components/PwaInstallBanner'
import { ReviewDashboard } from './components/ReviewDashboard'
import { SetupGuideCard } from './components/SetupGuideCard'
import { SharePlatformModal } from './components/SharePlatformModal'
import { StudentDashboard } from './components/StudentDashboard'
import { ToastProvider, useToast } from './components/ToastProvider'
import { isSupabaseConfigured, supabase } from './lib/supabase'
import type {
  AppNotification,
  Chapter,
  Lesson,
  LessonProgress,
  Profile,
  StudentGrade,
  Submission,
} from './types/database'
import { ROLE_META } from './utils/formatters'

type ActiveView =
  | 'lessons'
  | 'student'
  | 'review'
  | 'curriculum'
  | 'announcements'
  | 'admin'
  | 'profile'

function SirajPlatform() {
  const { showToast } = useToast()
  const {
    canShowInstall,
    hasNativePrompt,
    isIos,
    isInstalled,
    triggerInstall,
  } = usePwaInstall()

  const [showIosModal, setShowIosModal] = useState(false)
  const [shareModalOpen, setShareModalOpen] = useState(false)
  const [authModalOpen, setAuthModalOpen] = useState(false)
  const [authModalTab, setAuthModalTab] = useState<'login' | 'register'>('login')

  const [isInitializing, setIsInitializing] = useState(isSupabaseConfigured)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [chapters, setChapters] = useState<Chapter[]>([])
  const [lessons, setLessons] = useState<Lesson[]>([])
  const [subscribedChapterIds, setSubscribedChapterIds] = useState<string[]>([])
  const [isLoadingLessons, setIsLoadingLessons] = useState(true)
  const [mySubmissions, setMySubmissions] = useState<Submission[]>([])
  const [myGrades, setMyGrades] = useState<StudentGrade[]>([])
  const [lessonProgressMap, setLessonProgressMap] = useState<
    Record<string, LessonProgress>
  >({})
  const [isLoadingSubmissions, setIsLoadingSubmissions] = useState(false)
  const [activeView, setActiveView] = useState<ActiveView>('lessons')
  const [announcementRefreshKey, setAnnouncementRefreshKey] = useState(0)
  const [platformAlertRefreshKey, setPlatformAlertRefreshKey] = useState(0)
  const [homeResetKey, setHomeResetKey] = useState(0)

  // Deep-link focus states from notifications
  const [focusedLessonId, setFocusedLessonId] = useState<string | null>(null)
  const [focusedSubmissionId, setFocusedSubmissionId] = useState<string | null>(null)
  const [adminInitialTab, setAdminInitialTab] = useState<
    | 'staff'
    | 'users'
    | 'chapters'
    | 'lessons'
    | 'announcements'
    | 'platform_alerts'
  >('staff')

  const fetchChapters = useCallback(async () => {
    if (!supabase) return
    const { data, error } = await supabase
      .from('chapters')
      .select('*')
      .order('sort_order', { ascending: true })

    if (!error && data) {
      setChapters(data as Chapter[])
    }
  }, [])

  const fetchLessons = useCallback(async () => {
    if (!supabase) return
    setIsLoadingLessons(true)
    const { data, error } = await supabase
      .from('lessons')
      .select('*')
      .order('level_order', { ascending: true })

    if (!error && data) {
      setLessons(data as Lesson[])
    }
    setIsLoadingLessons(false)
  }, [])

  const fetchSubscriptions = useCallback(async (userId: string) => {
    if (!supabase) return
    const { data, error } = await supabase
      .from('chapter_subscriptions')
      .select('chapter_id')
      .eq('user_id', userId)

    if (!error && data) {
      setSubscribedChapterIds(data.map((row) => row.chapter_id as string))
    }
  }, [])

  const fetchMySubmissions = useCallback(async (userId: string) => {
    if (!supabase) return
    setIsLoadingSubmissions(true)
    const [subsRes, gradesRes, progressRes] = await Promise.all([
      supabase
        .from('submissions')
        .select(
          '*, lesson:lessons!lesson_id(id, title, level_order, chapter_id), reviewer:profiles!reviewed_by(id, full_name, role)'
        )
        .eq('student_id', userId)
        .order('created_at', { ascending: false }),
      supabase
        .from('student_grades')
        .select(
          '*, lesson:lessons!lesson_id(id, title, level_order, chapter_id), grader:profiles!graded_by(id, full_name, role)'
        )
        .eq('student_id', userId)
        .order('graded_at', { ascending: false }),
      supabase
        .from('lesson_progress')
        .select('*')
        .eq('user_id', userId),
    ])

    if (!subsRes.error && subsRes.data) {
      setMySubmissions(subsRes.data as unknown as Submission[])
    }
    if (!gradesRes.error && gradesRes.data) {
      setMyGrades(gradesRes.data as unknown as StudentGrade[])
    }
    if (!progressRes.error && progressRes.data) {
      const map: Record<string, LessonProgress> = {}
      for (const row of progressRes.data as LessonProgress[]) {
        map[row.lesson_id] = row
      }
      setLessonProgressMap(map)
    }
    setIsLoadingSubmissions(false)
  }, [])

  const recordDailyActivity = useCallback(async () => {
    if (!supabase) return
    const { data, error } = await supabase.rpc('record_daily_activity')
    if (!error && typeof data === 'number') {
      setProfile((prev) =>
        prev
          ? {
              ...prev,
              current_streak: data,
              last_activity_date: new Date().toISOString().slice(0, 10),
            }
          : prev
      )
    }
  }, [])

  const handleSaveLessonProgress = useCallback(
    async (lessonId: string, progressPercent: number, completed: boolean) => {
      if (!supabase || !profile) return
      const prevRow = lessonProgressMap[lessonId]
      const wasCompleted = Boolean(prevRow?.completed)
      const nextCompleted = wasCompleted || completed
      const nextPercent = Math.max(prevRow?.progress_percent ?? 0, progressPercent)

      const nowIso = new Date().toISOString()
      const { error } = await supabase.from('lesson_progress').upsert(
        {
          user_id: profile.id,
          lesson_id: lessonId,
          progress_percent: nextPercent,
          completed: nextCompleted,
          updated_at: nowIso,
        },
        { onConflict: 'user_id,lesson_id' }
      )

      if (!error) {
        setLessonProgressMap((prev) => ({
          ...prev,
          [lessonId]: {
            id: prev[lessonId]?.id ?? lessonId,
            user_id: profile.id,
            lesson_id: lessonId,
            progress_percent: nextPercent,
            completed: nextCompleted,
            updated_at: nowIso,
          },
        }))

        if (nextCompleted && !wasCompleted) {
          await recordDailyActivity()
          showToast(
            'أحسنت! أتممت ٧٠٪ من الدرس وتم فتح الدرس التالي وتحديث سلسلتك اليومية 🔥',
            'success'
          )
        }
      }
    },
    [lessonProgressMap, profile, recordDailyActivity, showToast]
  )

  const loadUserSession = useCallback(async () => {
    if (!supabase) {
      setIsInitializing(false)
      return
    }

    const {
      data: { session },
    } = await supabase.auth.getSession()

    if (!session?.user) {
      setProfile(null)
      setMySubmissions([])
      setSubscribedChapterIds([])
      setIsInitializing(false)
      return
    }

    const { data: profileData } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', session.user.id)
      .maybeSingle()

    if (profileData) {
      const userProfile = profileData as Profile
      setProfile(userProfile)
      await Promise.all([
        fetchMySubmissions(userProfile.id),
        fetchSubscriptions(userProfile.id),
      ])
    } else {
      setProfile(null)
    }
    setIsInitializing(false)
  }, [fetchMySubmissions, fetchSubscriptions])

  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) {
      return
    }

    void fetchChapters()
    void fetchLessons()
    void loadUserSession()

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (session?.user) {
        void loadUserSession()
      } else {
        setProfile(null)
        setMySubmissions([])
        setSubscribedChapterIds([])
        setActiveView('lessons')
      }
    })

    return () => {
      subscription.unsubscribe()
    }
  }, [fetchChapters, fetchLessons, loadUserSession])

  const openAuth = (tab: 'login' | 'register' = 'login') => {
    setAuthModalTab(tab)
    setAuthModalOpen(true)
  }

  const handleLogout = async () => {
    if (!supabase) return
    await supabase.auth.signOut()
    setProfile(null)
    setMySubmissions([])
    setSubscribedChapterIds([])
    setActiveView('lessons')
    showToast('تم تسجيل الخروج بنجاح', 'info')
  }

  const handleToggleChapterSubscription = async (chapterId: string) => {
    if (!supabase || !profile) return
    const isSubscribed = subscribedChapterIds.includes(chapterId)

    if (isSubscribed) {
      const { error } = await supabase
        .from('chapter_subscriptions')
        .delete()
        .eq('user_id', profile.id)
        .eq('chapter_id', chapterId)

      if (error) {
        showToast('تعذر إلغاء الاشتراك في الباب', 'error')
        return
      }
      setSubscribedChapterIds((prev) => prev.filter((id) => id !== chapterId))
      showToast('تم إلغاء الاشتراك من إشعارات الباب', 'info')
    } else {
      const { error } = await supabase.from('chapter_subscriptions').insert({
        user_id: profile.id,
        chapter_id: chapterId,
      })

      if (error) {
        showToast(`تعذر الاشتراك في الباب: ${error.message}`, 'error')
        return
      }
      setSubscribedChapterIds((prev) => [...prev, chapterId])
      showToast('تم الاشتراك بنجاح! سيصلك إشعار عند نزول أي درس جديد', 'success')
    }
  }

  const handleNavigateFromNotification = (item: AppNotification) => {
    if (item.type === 'new_lesson') {
      setFocusedLessonId(item.related_id)
      setActiveView('lessons')
      return
    }
    if (item.type === 'password_reset' && profile?.role === 'admin') {
      setAdminInitialTab('users')
      setActiveView('admin')
      return
    }
    if (item.type === 'new_submission') {
      if (
        profile?.role === 'supervisor' ||
        profile?.role === 'teacher' ||
        profile?.role === 'admin'
      ) {
        setFocusedSubmissionId(item.related_id)
        setActiveView('review')
      }
      return
    }
    if (item.type === 'submission_reviewed') {
      if (
        profile?.role === 'teacher' ||
        profile?.role === 'supervisor' ||
        profile?.role === 'admin'
      ) {
        setFocusedSubmissionId(item.related_id)
        setActiveView('review')
      } else {
        setActiveView('student')
      }
    }
  }

  const handleInstallClick = () => {
    if (hasNativePrompt) {
      void triggerInstall()
    } else {
      setShowIosModal(true)
    }
  }

  if (!isSupabaseConfigured) {
    return <SetupGuideCard />
  }

  const canReview =
    profile?.role === 'supervisor' ||
    profile?.role === 'teacher' ||
    profile?.role === 'admin'
  const isTeacher = profile?.role === 'teacher'
  const isAdmin = profile?.role === 'admin'

  const effectiveView: ActiveView =
    activeView === 'admin' && !isAdmin
      ? 'lessons'
      : (activeView === 'curriculum' || activeView === 'announcements') &&
          !isTeacher &&
          !isAdmin
        ? 'lessons'
        : activeView === 'review' && !canReview
          ? 'lessons'
          : (activeView === 'student' || activeView === 'profile') && !profile
            ? 'lessons'
            : activeView

  const handleGoHome = () => {
    setActiveView('lessons')
    setHomeResetKey((k) => k + 1)
  }

  return (
    <div className="min-h-screen islamic-watermark flex flex-col pb-20 sm:pb-8">
      {/* Top Sticky Header */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-[#C59B27]/25 shadow-2xs">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 sm:h-18 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={handleGoHome}
            className="text-right focus:outline-none cursor-pointer"
            title="العودة للصفحة الرئيسية"
          >
            <BrandLogo size="sm" showSubtitle />
          </button>

          {/* Desktop Navigation */}
          <nav className="hidden md:flex items-center gap-1 bg-[#FAF8F5] p-1 rounded-2xl border border-slate-200/80">
            <button
              type="button"
              onClick={handleGoHome}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition-colors ${
                effectiveView === 'lessons'
                  ? 'bg-[#0F5132] text-white'
                  : 'text-slate-700 hover:bg-white'
              }`}
            >
              <BookOpen className="w-4 h-4" />
              الأبواب والدروس
            </button>

            {profile && (
              <button
                type="button"
                onClick={() => setActiveView('student')}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition-colors ${
                  effectiveView === 'student'
                    ? 'bg-[#0F5132] text-white'
                    : 'text-slate-700 hover:bg-white'
                }`}
              >
                <GraduationCap className="w-4 h-4" />
                لوحتي
              </button>
            )}

            <button
              type="button"
              onClick={() => setShareModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold text-[#0F5132] bg-amber-50/80 hover:bg-amber-100 border border-[#D4AF37]/45 transition-colors cursor-pointer"
              title="مشاركة منصة سراج مع الآخرين"
            >
              <Share2 className="w-4 h-4 text-[#C59B27]" />
              مشاركة
            </button>

            {canReview && (
              <button
                type="button"
                onClick={() => setActiveView('review')}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition-colors ${
                  effectiveView === 'review'
                    ? 'bg-[#0F5132] text-white'
                    : 'text-slate-700 hover:bg-white'
                }`}
              >
                <ClipboardCheck className="w-4 h-4" />
                التصحيح
              </button>
            )}

            {isTeacher && (
              <>
                <button
                  type="button"
                  onClick={() => setActiveView('curriculum')}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition-colors ${
                    effectiveView === 'curriculum'
                      ? 'bg-[#0F5132] text-white'
                      : 'text-slate-700 hover:bg-white'
                  }`}
                >
                  <Layers className="w-4 h-4" />
                  إدارة الدروس
                </button>
                <button
                  type="button"
                  onClick={() => setActiveView('announcements')}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition-colors ${
                    effectiveView === 'announcements'
                      ? 'bg-[#0F5132] text-white'
                      : 'text-slate-700 hover:bg-white'
                  }`}
                >
                  <Megaphone className="w-4 h-4" />
                  التنويهات
                </button>
              </>
            )}

            {isAdmin && (
              <button
                type="button"
                onClick={() => {
                  setAdminInitialTab('staff')
                  setActiveView('admin')
                }}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition-colors ${
                  effectiveView === 'admin'
                    ? 'bg-[#0F5132] text-white'
                    : 'text-slate-700 hover:bg-white'
                }`}
              >
                <Shield className="w-4 h-4" />
                الإدارة
              </button>
            )}
          </nav>

          {/* Header Actions: Notifications + Install + Auth/User */}
          <div className="flex items-center gap-2">
            {profile && profile.is_active && (
              <NotificationsBell
                userId={profile.id}
                onNavigateFromNotification={handleNavigateFromNotification}
              />
            )}

            {canShowInstall && (
              <button
                type="button"
                onClick={handleInstallClick}
                className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[42px] rounded-xl bg-amber-50 border border-[#C59B27]/50 text-[#8B6914] font-bold text-xs hover:bg-amber-100 transition-colors"
              >
                <Download className="w-4 h-4" />
                <span className="hidden sm:inline">تثبيت التطبيق</span>
              </button>
            )}

            {isInitializing ? (
              <div className="w-28 h-10 rounded-xl bg-slate-100 animate-pulse" />
            ) : profile ? (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setActiveView('profile')}
                  className={`inline-flex items-center gap-2 px-3 py-1.5 min-h-[42px] rounded-xl border transition-colors ${
                    effectiveView === 'profile'
                      ? 'bg-[#0F5132] text-white border-[#0F5132]'
                      : 'bg-[#FAF8F5] border-slate-200 hover:border-[#C59B27]'
                  }`}
                  title="الملف الشخصي وتغيير كلمة المرور"
                >
                  <UserCircle2 className="w-4 h-4 text-[#C59B27] shrink-0" />
                  <span className="hidden sm:inline text-xs font-bold">
                    {profile.full_name}
                  </span>
                  <span
                    className={`hidden sm:inline px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                      ROLE_META[profile.role].badgeClass
                    }`}
                  >
                    {ROLE_META[profile.role].label}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => void handleLogout()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[42px] rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-rose-50 hover:text-rose-700 hover:border-rose-200 text-xs font-bold transition-colors"
                  title="تسجيل الخروج"
                >
                  <LogOut className="w-4 h-4" />
                  <span className="hidden sm:inline">خروج</span>
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => openAuth('login')}
                className="inline-flex items-center gap-2 px-3.5 sm:px-4 py-2 min-h-[44px] rounded-xl bg-[#0F5132] text-white font-bold text-xs sm:text-sm hover:bg-[#145A32] transition-colors shadow-xs"
              >
                <LogIn className="w-4 h-4 text-[#FDE68A]" />
                <span>تسجيل الدخول / إنشاء حساب</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 space-y-6">
        <PwaInstallBanner
          hasNativePrompt={hasNativePrompt}
          isIos={isIos}
          isInstalled={isInstalled}
          onTriggerNative={triggerInstall}
          showIosModal={showIosModal}
          onOpenIosModal={() => setShowIosModal(true)}
          onCloseIosModal={() => setShowIosModal(false)}
        />

        <PlatformAlertBanner refreshTrigger={platformAlertRefreshKey} />

        {profile && (
          <div className="sm:hidden flex items-center justify-between bg-white rounded-2xl border border-slate-200 px-4 py-2.5">
            <span className="text-xs font-bold text-[#1E293B]">
              مرحباً، {profile.full_name}
            </span>
            <span
              className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                ROLE_META[profile.role].badgeClass
              }`}
            >
              {ROLE_META[profile.role].label}
            </span>
          </div>
        )}

        {profile && !profile.is_active ? (
          <div className="bg-white rounded-3xl border border-rose-200 p-8 text-center space-y-4 max-w-lg mx-auto">
            <div className="w-14 h-14 mx-auto rounded-full bg-rose-50 text-rose-600 flex items-center justify-center">
              <ShieldAlert className="w-7 h-7" />
            </div>
            <h2 className="text-lg font-bold text-[#1E293B]">
              تم إيقاف هذا الحساب مؤقتاً
            </h2>
            <p className="text-sm text-slate-600">
              يرجى التواصل مع إدارة منصة سراج أو الشيخ المشرف لإعادة تفعيل الحساب.
            </p>
            <button
              type="button"
              onClick={() => void handleLogout()}
              className="px-5 py-2.5 min-h-[44px] rounded-xl bg-slate-800 text-white text-sm font-bold"
            >
              تسجيل الخروج
            </button>
          </div>
        ) : (
          <>
            {effectiveView === 'lessons' && (
              <LessonView
                chapters={chapters}
                lessons={lessons}
                submissions={mySubmissions}
                lessonProgressMap={lessonProgressMap}
                subscribedChapterIds={subscribedChapterIds}
                currentUser={profile}
                isLoadingLessons={isLoadingLessons}
                announcementRefreshKey={announcementRefreshKey}
                homeResetKey={homeResetKey}
                focusedLessonId={focusedLessonId}
                onClearFocusedLesson={() => setFocusedLessonId(null)}
                onSaveLessonProgress={handleSaveLessonProgress}
                onToggleChapterSubscription={handleToggleChapterSubscription}
                onOpenAuth={openAuth}
                onSubmissionCreated={async () => {
                  await recordDailyActivity()
                  if (profile) await fetchMySubmissions(profile.id)
                  setActiveView('student')
                }}
              />
            )}

            {effectiveView === 'student' && profile && (
              <StudentDashboard
                currentUser={profile}
                lessons={lessons}
                submissions={mySubmissions}
                grades={myGrades}
                isLoading={isLoadingSubmissions}
                announcementRefreshKey={announcementRefreshKey}
                onGoToLessons={handleGoHome}
              />
            )}

            {effectiveView === 'review' && profile && canReview && (
              <ReviewDashboard
                currentUser={profile}
                chapters={chapters}
                lessons={lessons}
                focusedSubmissionId={focusedSubmissionId}
                onClearFocusedSubmission={() => setFocusedSubmissionId(null)}
              />
            )}

            {effectiveView === 'curriculum' &&
              profile &&
              (isTeacher || isAdmin) && (
                <CurriculumManager
                  chapters={chapters}
                  lessons={lessons}
                  onChaptersUpdated={fetchChapters}
                  onLessonsUpdated={fetchLessons}
                />
              )}

            {effectiveView === 'announcements' &&
              profile &&
              (isTeacher || isAdmin) && (
                <AnnouncementsManager
                  currentUser={profile}
                  onChanged={() => setAnnouncementRefreshKey((k) => k + 1)}
                />
              )}

            {effectiveView === 'profile' && profile && (
              <ProfilePage
                profile={profile}
                onProfileUpdated={(updated) => setProfile(updated)}
              />
            )}

            {effectiveView === 'admin' && profile && isAdmin && (
              <AdminDashboard
                currentUser={profile}
                chapters={chapters}
                lessons={lessons}
                initialTab={adminInitialTab}
                onChaptersUpdated={fetchChapters}
                onLessonsUpdated={fetchLessons}
                onAnnouncementChanged={() =>
                  setAnnouncementRefreshKey((k) => k + 1)
                }
                onPlatformAlertChanged={() =>
                  setPlatformAlertRefreshKey((k) => k + 1)
                }
              />
            )}
          </>
        )}
      </main>

      {/* Sticky Mobile Bottom Navigation */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur border-t border-slate-200 px-1 py-1.5 flex items-center justify-around overflow-x-auto">
        <button
          type="button"
          onClick={handleGoHome}
          className={`flex flex-col items-center justify-center gap-0.5 px-2 py-1.5 min-h-[48px] rounded-xl text-[10px] font-bold shrink-0 ${
            effectiveView === 'lessons' ? 'text-[#0F5132]' : 'text-slate-500'
          }`}
        >
          <BookOpen className="w-5 h-5" />
          <span>الأبواب</span>
        </button>

        {profile && (
          <button
            type="button"
            onClick={() => setActiveView('student')}
            className={`flex flex-col items-center justify-center gap-0.5 px-2 py-1.5 min-h-[48px] rounded-xl text-[10px] font-bold shrink-0 ${
              effectiveView === 'student' ? 'text-[#0F5132]' : 'text-slate-500'
            }`}
          >
            <GraduationCap className="w-5 h-5" />
            <span>لوحتي</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => setShareModalOpen(true)}
          className="flex flex-col items-center justify-center gap-0.5 px-2 py-1.5 min-h-[48px] rounded-xl text-[10px] font-bold text-[#0F5132] shrink-0"
        >
          <Share2 className="w-5 h-5 text-[#C59B27]" />
          <span>مشاركة</span>
        </button>

        {canReview && (
          <button
            type="button"
            onClick={() => setActiveView('review')}
            className={`flex flex-col items-center justify-center gap-0.5 px-2 py-1.5 min-h-[48px] rounded-xl text-[10px] font-bold shrink-0 ${
              effectiveView === 'review' ? 'text-[#0F5132]' : 'text-slate-500'
            }`}
          >
            <ClipboardCheck className="w-5 h-5" />
            <span>التصحيح</span>
          </button>
        )}

        {isTeacher && (
          <>
            <button
              type="button"
              onClick={() => setActiveView('curriculum')}
              className={`flex flex-col items-center justify-center gap-0.5 px-2 py-1.5 min-h-[48px] rounded-xl text-[10px] font-bold shrink-0 ${
                effectiveView === 'curriculum'
                  ? 'text-[#0F5132]'
                  : 'text-slate-500'
              }`}
            >
              <Layers className="w-5 h-5" />
              <span>الدروس</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveView('announcements')}
              className={`flex flex-col items-center justify-center gap-0.5 px-2 py-1.5 min-h-[48px] rounded-xl text-[10px] font-bold shrink-0 ${
                effectiveView === 'announcements'
                  ? 'text-[#0F5132]'
                  : 'text-slate-500'
              }`}
            >
              <Megaphone className="w-5 h-5" />
              <span>التنويهات</span>
            </button>
          </>
        )}

        {isAdmin && (
          <button
            type="button"
            onClick={() => setActiveView('admin')}
            className={`flex flex-col items-center justify-center gap-0.5 px-2 py-1.5 min-h-[48px] rounded-xl text-[10px] font-bold shrink-0 ${
              effectiveView === 'admin' ? 'text-[#0F5132]' : 'text-slate-500'
            }`}
          >
            <Shield className="w-5 h-5" />
            <span>الإدارة</span>
          </button>
        )}
      </nav>

      <SharePlatformModal
        isOpen={shareModalOpen}
        onClose={() => setShareModalOpen(false)}
      />

      <AuthModal
        isOpen={authModalOpen}
        initialTab={authModalTab}
        onClose={() => setAuthModalOpen(false)}
        onSuccess={() => void loadUserSession()}
      />
    </div>
  )
}

export default function App() {
  return (
    <ErrorBoundary>
      <ToastProvider>
        <SirajPlatform />
      </ToastProvider>
    </ErrorBoundary>
  )
}
