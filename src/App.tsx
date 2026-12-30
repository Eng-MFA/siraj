import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from 'react'
import {
  BookOpen,
  ClipboardCheck,
  Download,
  Home,
  Layers,
  LogIn,
  LogOut,
  Megaphone,
  Mic,
  Share2,
  Shield,
  ShieldAlert,
  UserCircle2,
} from 'lucide-react'
import { AssignmentsView } from './components/AssignmentsView'
import { AuthModal } from './components/AuthModal'
import { BrandLogo } from './components/BrandLogo'
import { CorrectionsView } from './components/CorrectionsView'
import { ErrorBoundary } from './components/ErrorBoundary'
import { HomeDashboard } from './components/HomeDashboard'
import { LessonView } from './components/LessonView'
import { NotificationsBell } from './components/NotificationsBell'
import { PlatformAlertBanner } from './components/PlatformAlertBanner'
import { ProfilePage } from './components/ProfilePage'
import { PwaInstallBanner, usePwaInstall } from './components/PwaInstallBanner'
import { SetupGuideCard } from './components/SetupGuideCard'
import { SharePlatformModal } from './components/SharePlatformModal'
import { ToastProvider, useToast } from './components/ToastProvider'
import { ConfirmDialog } from './components/ui/ConfirmDialog'
import { OfflineBanner } from './components/ui/OfflineBanner'
import { PageLoadingSkeleton } from './components/ui/Primitives'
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
import {
  buildLatestSubmissionMap,
  getAssignmentPrerequisiteStatus,
  getGenderedRoleLabel,
  isAssignmentItem,
} from './utils/formatters'

// Lazy-load heavier staff/management bundles for faster initial load (Phase 10)
const AdminDashboard = lazy(() =>
  import('./components/AdminDashboard').then((m) => ({
    default: m.AdminDashboard,
  }))
)
const ReviewDashboard = lazy(() =>
  import('./components/ReviewDashboard').then((m) => ({
    default: m.ReviewDashboard,
  }))
)
const CurriculumManager = lazy(() =>
  import('./components/CurriculumManager').then((m) => ({
    default: m.CurriculumManager,
  }))
)
const AnnouncementsManager = lazy(() =>
  import('./components/AnnouncementsManager').then((m) => ({
    default: m.AnnouncementsManager,
  }))
)

type ActiveView =
  | 'home'
  | 'lessons'
  | 'assignments'
  | 'corrections'
  | 'review'
  | 'curriculum'
  | 'announcements'
  | 'admin'
  | 'profile'

type AdminTab =
  | 'staff'
  | 'users'
  | 'chapters'
  | 'lessons'
  | 'assignments'
  | 'data'
  | 'announcements'
  | 'platform_alerts'

const VALID_VIEWS: ReadonlySet<string> = new Set([
  'home',
  'lessons',
  'assignments',
  'corrections',
  'review',
  'curriculum',
  'announcements',
  'admin',
  'profile',
])

function readInitialViewFromHash(): ActiveView {
  if (typeof window === 'undefined') return 'home'
  const raw = window.location.hash.replace(/^#\/?/, '').trim()
  if (raw === 'student') return 'corrections' // Backward-compatible redirect
  return VALID_VIEWS.has(raw) ? (raw as ActiveView) : 'home'
}

function SirajPlatform() {
  const { showToast } = useToast()
  const {
    canShowInstall,
    hasNativePrompt,
    isIos,
    isDesktop,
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
  const [activeView, setActiveView] = useState<ActiveView>(
    readInitialViewFromHash
  )
  const [announcementRefreshKey, setAnnouncementRefreshKey] = useState(0)
  const [platformAlertRefreshKey, setPlatformAlertRefreshKey] = useState(0)
  const [lessonsResetKey, setLessonsResetKey] = useState(0)

  // Deep-link focus states
  const [focusedLessonId, setFocusedLessonId] = useState<string | null>(null)
  const [focusedAssignmentLessonId, setFocusedAssignmentLessonId] = useState<
    string | null
  >(null)
  const [focusedSubmissionId, setFocusedSubmissionId] = useState<string | null>(
    null
  )
  const [adminInitialTab, setAdminInitialTab] = useState<AdminTab>('staff')
  const [curriculumInitialMode, setCurriculumInitialMode] = useState<
    'chapters' | 'lessons' | 'assignments'
  >('chapters')

  // Unsaved audio recording guard across global navigation
  const [isRecordingDirty, setIsRecordingDirty] = useState(false)
  const [pendingNavAction, setPendingNavAction] = useState<(() => void) | null>(
    null
  )

  const syncHash = useCallback((view: ActiveView, push = true) => {
    try {
      const target = view === 'home' ? '#home' : `#${view}`
      if (window.location.hash !== target) {
        if (push) {
          window.history.pushState({ sirajView: view }, '', target)
        } else {
          window.history.replaceState({ sirajView: view }, '', target)
        }
      }
    } catch {
      // Ignore history restrictions
    }
  }, [])

  const runGuardedNav = useCallback(
    (action: () => void) => {
      if (isRecordingDirty) {
        setPendingNavAction(() => action)
        return
      }
      action()
    },
    [isRecordingDirty]
  )

  const navigateTo = useCallback(
    (view: ActiveView) => {
      runGuardedNav(() => {
        setActiveView(view)
        syncHash(view)
        window.scrollTo({ top: 0, behavior: 'smooth' })
      })
    },
    [runGuardedNav, syncHash]
  )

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
            'أحسنت! أتممت ٧٠٪ من الدرس وتم فتح الدرس التالي وتحديث سلسلتك اليومية.',
            'success'
          )
        }
      }
    },
    [lessonProgressMap, profile, recordDailyActivity, showToast]
  )

  const handleLessonOpened = useCallback(
    (lessonId: string) => {
      if (!profile) return
      try {
        localStorage.setItem(`siraj_last_lesson_${profile.id}`, lessonId)
      } catch {
        // Ignore storage error
      }
    },
    [profile]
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
      setMyGrades([])
      setLessonProgressMap({})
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
        setMyGrades([])
        setLessonProgressMap({})
        setSubscribedChapterIds([])
        setActiveView('home')
      }
    })

    const onHashOrPop = () => {
      const nextView = readInitialViewFromHash()
      setActiveView(nextView)
    }
    window.addEventListener('hashchange', onHashOrPop)
    window.addEventListener('popstate', onHashOrPop)

    return () => {
      subscription.unsubscribe()
      window.removeEventListener('hashchange', onHashOrPop)
      window.removeEventListener('popstate', onHashOrPop)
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
    setMyGrades([])
    setLessonProgressMap({})
    setSubscribedChapterIds([])
    setActiveView('home')
    syncHash('home', false)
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
      const target = lessons.find((l) => l.id === item.related_id)
      if (target && isAssignmentItem(target)) {
        setFocusedAssignmentLessonId(target.id)
        navigateTo('assignments')
      } else {
        setFocusedLessonId(item.related_id)
        navigateTo('lessons')
      }
      return
    }
    if (item.type === 'password_reset' && profile?.role === 'admin') {
      setAdminInitialTab('users')
      navigateTo('admin')
      return
    }
    if (item.type === 'new_submission') {
      if (
        profile?.role === 'supervisor' ||
        profile?.role === 'teacher' ||
        profile?.role === 'admin'
      ) {
        setFocusedSubmissionId(item.related_id)
        navigateTo('review')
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
        navigateTo('review')
      } else {
        navigateTo('corrections')
      }
    }
  }

  const handleOpenLessonById = useCallback(
    (lessonId: string) => {
      runGuardedNav(() => {
        if (lessonId) {
          setFocusedLessonId(lessonId)
        } else {
          setLessonsResetKey((k) => k + 1)
        }
        setActiveView('lessons')
        syncHash('lessons')
        window.scrollTo({ top: 0, behavior: 'smooth' })
      })
    },
    [runGuardedNav, syncHash]
  )

  const handleOpenAssignmentByLessonId = useCallback(
    (lessonId?: string) => {
      runGuardedNav(() => {
        setFocusedAssignmentLessonId(lessonId || null)
        setActiveView('assignments')
        syncHash('assignments')
        window.scrollTo({ top: 0, behavior: 'smooth' })
      })
    },
    [runGuardedNav, syncHash]
  )

  const handleOpenReviewSubmission = useCallback(
    (submissionId?: string) => {
      runGuardedNav(() => {
        if (submissionId) setFocusedSubmissionId(submissionId)
        setActiveView('review')
        syncHash('review')
        window.scrollTo({ top: 0, behavior: 'smooth' })
      })
    },
    [runGuardedNav, syncHash]
  )

  const handleOpenAdminTab = useCallback(
    (tab: AdminTab) => {
      runGuardedNav(() => {
        setAdminInitialTab(tab)
        setActiveView('admin')
        syncHash('admin')
        window.scrollTo({ top: 0, behavior: 'smooth' })
      })
    },
    [runGuardedNav, syncHash]
  )

  const handleOpenCurriculumMode = useCallback(
    (mode: 'chapters' | 'lessons' | 'assignments') => {
      runGuardedNav(() => {
        setCurriculumInitialMode(mode)
        setActiveView('curriculum')
        syncHash('curriculum')
        window.scrollTo({ top: 0, behavior: 'smooth' })
      })
    },
    [runGuardedNav, syncHash]
  )

  const handleInstallClick = async () => {
    const result = await triggerInstall()
    if (result === 'unavailable') {
      setShowIosModal(true)
    }
  }

  const latestSubByLesson = useMemo(
    () => buildLatestSubmissionMap(mySubmissions),
    [mySubmissions]
  )

  const requiredAssignmentsCount = useMemo(() => {
    if (!profile || profile.role !== 'student') return 0
    return lessons
      .filter(isAssignmentItem)
      .filter((ass) => {
        const prereq = getAssignmentPrerequisiteStatus(
          ass,
          lessons,
          lessonProgressMap,
          false
        )
        if (!prereq.isUnlocked) return false
        const sub = latestSubByLesson.get(ass.id)
        return !sub || sub.status === 'needs_revision'
      }).length
  }, [profile, lessons, lessonProgressMap, latestSubByLesson])

  const educationalLessonsCount = useMemo(
    () => lessons.filter((l) => !isAssignmentItem(l)).length,
    [lessons]
  )
  const assignmentsCount = useMemo(
    () => lessons.filter(isAssignmentItem).length,
    [lessons]
  )

  if (!isSupabaseConfigured) {
    return <SetupGuideCard />
  }

  const canReview =
    profile?.role === 'supervisor' ||
    profile?.role === 'teacher' ||
    profile?.role === 'admin'
  const isTeacher = profile?.role === 'teacher'
  const isAdmin = profile?.role === 'admin'
  const canManageCurriculum =
    isAdmin || (isTeacher && Boolean(profile?.can_manage_curriculum))

  const effectiveView: ActiveView =
    activeView === 'admin' && !isAdmin
      ? 'home'
      : activeView === 'curriculum' && !canManageCurriculum
        ? 'home'
        : activeView === 'announcements' && !isTeacher && !isAdmin
          ? 'home'
          : activeView === 'review' && !canReview
            ? 'home'
            : (activeView === 'corrections' || activeView === 'profile') &&
              !profile
              ? 'home'
              : activeView

  const isGuestLanding = !profile && effectiveView === 'home'

  const sidebarNavClass = (active: boolean) =>
    `w-full flex items-center justify-between gap-2.5 px-4 py-3 min-h-[46px] rounded-[20px] text-[15px] font-semibold transition-colors cursor-pointer ${active
      ? 'bg-[#35482A] text-[#F6F1E3]'
      : 'text-[#35482A] hover:bg-[#EADFC4]/60'
    }`

  const mobileNavClass = (active: boolean) =>
    `relative flex flex-col items-center justify-center gap-0.5 py-2 px-1 min-h-[48px] rounded-[18px] text-[11px] sm:text-[13px] font-semibold transition-colors cursor-pointer min-w-0 ${active
      ? 'bg-[#35482A] text-[#F6F1E3]'
      : 'text-[#35482A] hover:bg-[#EADFC4]/45'
    }`

  return (
    <div className="min-h-screen siraj-canvas flex flex-col lg:flex-row safe-app-pb">
      {/* Keyboard Skip Link */}
      <a href="#main-content" className="skip-link">
        تخطي إلى المحتوى الرئيسي
      </a>

      {/* Desktop Sidebar (Role-organized, hidden on guest landing for clean full-width hero) */}
      {!isGuestLanding && (
        <aside
          aria-label="القائمة الجانبية"
          className="hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 sticky top-0 h-dvh siraj-glass border-l border-[#EADFC4] p-4 justify-between z-20"
        >
          <div className="space-y-6 overflow-y-auto">
            <button
              type="button"
              onClick={() => navigateTo('home')}
              className="text-right cursor-pointer px-1 pt-1"
              title="العودة إلى الرئيسية"
            >
              <BrandLogo size="sm" showSubtitle />
            </button>

            <nav aria-label="التنقل الرئيسي" className="space-y-1.5">
              <button
                type="button"
                onClick={() => navigateTo('home')}
                aria-current={effectiveView === 'home' ? 'page' : undefined}
                className={sidebarNavClass(effectiveView === 'home')}
              >
                <span className="inline-flex items-center gap-2.5">
                  <Home className="w-5 h-5 shrink-0" />
                  <span>الرئيسية</span>
                </span>
              </button>

              {profile && isAdmin ? (
                <>
                  <button
                    type="button"
                    onClick={() => handleOpenAdminTab('staff')}
                    aria-current={effectiveView === 'admin' ? 'page' : undefined}
                    className={sidebarNavClass(effectiveView === 'admin')}
                  >
                    <span className="inline-flex items-center gap-2.5">
                      <Shield className="w-5 h-5 shrink-0" />
                      <span>الإدارة</span>
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => navigateTo('review')}
                    aria-current={effectiveView === 'review' ? 'page' : undefined}
                    className={sidebarNavClass(effectiveView === 'review')}
                  >
                    <span className="inline-flex items-center gap-2.5">
                      <ClipboardCheck className="w-5 h-5 shrink-0" />
                      <span>التصحيح</span>
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => navigateTo('curriculum')}
                    aria-current={effectiveView === 'curriculum' ? 'page' : undefined}
                    className={sidebarNavClass(effectiveView === 'curriculum')}
                  >
                    <span className="inline-flex items-center gap-2.5">
                      <Layers className="w-5 h-5 shrink-0" />
                      <span>المنهج</span>
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      runGuardedNav(() => {
                        setLessonsResetKey((k) => k + 1)
                        setActiveView('lessons')
                        syncHash('lessons')
                      })
                    }}
                    aria-current={effectiveView === 'lessons' ? 'page' : undefined}
                    className={sidebarNavClass(effectiveView === 'lessons')}
                  >
                    <span className="inline-flex items-center gap-2.5">
                      <BookOpen className="w-5 h-5 shrink-0" />
                      <span>الأبواب والدروس</span>
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => navigateTo('assignments')}
                    aria-current={effectiveView === 'assignments' ? 'page' : undefined}
                    className={sidebarNavClass(effectiveView === 'assignments')}
                  >
                    <span className="inline-flex items-center gap-2.5">
                      <Mic className="w-5 h-5 shrink-0" />
                      <span>الواجبات</span>
                    </span>
                  </button>
                </>
              ) : profile && isTeacher ? (
                <>
                  <button
                    type="button"
                    onClick={() => navigateTo('review')}
                    aria-current={effectiveView === 'review' ? 'page' : undefined}
                    className={sidebarNavClass(effectiveView === 'review')}
                  >
                    <span className="inline-flex items-center gap-2.5">
                      <ClipboardCheck className="w-5 h-5 shrink-0" />
                      <span>التصحيح</span>
                    </span>
                  </button>
                  {canManageCurriculum && (
                    <button
                      type="button"
                      onClick={() => navigateTo('curriculum')}
                      aria-current={effectiveView === 'curriculum' ? 'page' : undefined}
                      className={sidebarNavClass(effectiveView === 'curriculum')}
                    >
                      <span className="inline-flex items-center gap-2.5">
                        <Layers className="w-5 h-5 shrink-0" />
                        <span>إضافة المنهج</span>
                      </span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      runGuardedNav(() => {
                        setLessonsResetKey((k) => k + 1)
                        setActiveView('lessons')
                        syncHash('lessons')
                      })
                    }}
                    aria-current={effectiveView === 'lessons' ? 'page' : undefined}
                    className={sidebarNavClass(effectiveView === 'lessons')}
                  >
                    <span className="inline-flex items-center gap-2.5">
                      <BookOpen className="w-5 h-5 shrink-0" />
                      <span>الأبواب والدروس</span>
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => navigateTo('assignments')}
                    aria-current={effectiveView === 'assignments' ? 'page' : undefined}
                    className={sidebarNavClass(effectiveView === 'assignments')}
                  >
                    <span className="inline-flex items-center gap-2.5">
                      <Mic className="w-5 h-5 shrink-0" />
                      <span>الواجبات</span>
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => navigateTo('announcements')}
                    aria-current={effectiveView === 'announcements' ? 'page' : undefined}
                    className={sidebarNavClass(effectiveView === 'announcements')}
                  >
                    <span className="inline-flex items-center gap-2.5">
                      <Megaphone className="w-5 h-5 shrink-0" />
                      <span>التنويهات</span>
                    </span>
                  </button>
                </>
              ) : profile && canReview ? (
                <>
                  <button
                    type="button"
                    onClick={() => navigateTo('review')}
                    aria-current={effectiveView === 'review' ? 'page' : undefined}
                    className={sidebarNavClass(effectiveView === 'review')}
                  >
                    <span className="inline-flex items-center gap-2.5">
                      <ClipboardCheck className="w-5 h-5 shrink-0" />
                      <span>التصحيح</span>
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      runGuardedNav(() => {
                        setLessonsResetKey((k) => k + 1)
                        setActiveView('lessons')
                        syncHash('lessons')
                      })
                    }}
                    aria-current={effectiveView === 'lessons' ? 'page' : undefined}
                    className={sidebarNavClass(effectiveView === 'lessons')}
                  >
                    <span className="inline-flex items-center gap-2.5">
                      <BookOpen className="w-5 h-5 shrink-0" />
                      <span>الأبواب والدروس</span>
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => navigateTo('assignments')}
                    aria-current={effectiveView === 'assignments' ? 'page' : undefined}
                    className={sidebarNavClass(effectiveView === 'assignments')}
                  >
                    <span className="inline-flex items-center gap-2.5">
                      <Mic className="w-5 h-5 shrink-0" />
                      <span>الواجبات</span>
                    </span>
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      runGuardedNav(() => {
                        setLessonsResetKey((k) => k + 1)
                        setActiveView('lessons')
                        syncHash('lessons')
                      })
                    }}
                    aria-current={effectiveView === 'lessons' ? 'page' : undefined}
                    className={sidebarNavClass(effectiveView === 'lessons')}
                  >
                    <span className="inline-flex items-center gap-2.5">
                      <BookOpen className="w-5 h-5 shrink-0" />
                      <span>الدروس</span>
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => navigateTo('assignments')}
                    aria-current={
                      effectiveView === 'assignments' ||
                        effectiveView === 'corrections'
                        ? 'page'
                        : undefined
                    }
                    className={sidebarNavClass(
                      effectiveView === 'assignments' ||
                      effectiveView === 'corrections'
                    )}
                  >
                    <span className="inline-flex items-center gap-2.5">
                      <Mic className="w-5 h-5 shrink-0" />
                      <span>الواجبات</span>
                    </span>
                    {requiredAssignmentsCount > 0 && (
                      <span
                        className={`px-2 py-0.5 rounded-full text-[13px] font-bold ${effectiveView === 'assignments' ||
                          effectiveView === 'corrections'
                          ? 'bg-[#F2BE82] text-[#35482A]'
                          : 'bg-[#EADFC4] text-[#5A2A12]'
                          }`}
                      >
                        {requiredAssignmentsCount}
                      </span>
                    )}
                  </button>
                </>
              )}

              {profile && (
                <button
                  type="button"
                  onClick={() => navigateTo('profile')}
                  aria-current={effectiveView === 'profile' ? 'page' : undefined}
                  className={sidebarNavClass(effectiveView === 'profile')}
                >
                  <span className="inline-flex items-center gap-2.5">
                    <UserCircle2 className="w-5 h-5 shrink-0" />
                    <span>حسابي</span>
                  </span>
                </button>
              )}
            </nav>
          </div>

          {/* Sidebar Footer: User summary + quick actions */}
          <div className="pt-4 border-t border-[#EADFC4] space-y-2.5">
            {profile && (
              <div className="px-3 py-2.5 rounded-[16px] bg-[#F6F1E3] border border-[#EADFC4]">
                <p className="text-[14px] font-bold text-[#35482A] truncate">
                  {profile.full_name}
                </p>
                <p className="text-[13px] text-[#5E7040]">
                  {getGenderedRoleLabel(profile.role, profile.gender)}
                </p>
              </div>
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShareModalOpen(true)}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 min-h-[44px] rounded-[22px] bg-[#EADFC4] text-[#35482A] text-[13px] font-semibold hover:opacity-90 cursor-pointer"
              >
                <Share2 className="w-4 h-4" />
                مشاركة
              </button>

              {profile ? (
                <button
                  type="button"
                  onClick={() => runGuardedNav(() => void handleLogout())}
                  aria-label="تسجيل الخروج"
                  title="تسجيل الخروج"
                  className="inline-flex items-center justify-center px-3 py-2 min-w-[44px] min-h-[44px] rounded-[22px] border border-[#EADFC4] bg-[#FFFDF6] text-[#5A2A12] hover:bg-[#5A2A12] hover:text-[#F6F1E3] transition-colors cursor-pointer"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => openAuth('login')}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 min-h-[44px] rounded-[22px] bg-[#35482A] text-[#F6F1E3] text-[13px] font-semibold cursor-pointer"
                >
                  <LogIn className="w-4 h-4" />
                  دخول
                </button>
              )}
            </div>
          </div>
        </aside>
      )}

      {/* Main Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Clean Minimal Top Header */}
        <header
          className={`sticky top-0 z-30 safe-header siraj-glass border-b border-[#EADFC4]/80 ${!isGuestLanding ? 'lg:border-b lg:border-[#EADFC4]/60' : ''
            }`}
        >
          <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-2.5">
            <button
              type="button"
              onClick={() => navigateTo('home')}
              className={`text-right cursor-pointer shrink-0 ${!isGuestLanding ? 'lg:hidden' : ''
                }`}
              title="العودة إلى الرئيسية"
            >
              <BrandLogo size="sm" />
            </button>

            {/* Desktop breadcrumb/title cue when sidebar is visible */}
            {!isGuestLanding && (
              <div className="hidden lg:flex items-center gap-2 text-[14px] font-semibold text-[#5E7040]">
                <span>منصة سراج لتعليم القرآن الكريم وأحكام التجويد</span>
              </div>
            )}

            {/* Header Utility Actions */}
            <div className="flex items-center gap-2">
              {!isGuestLanding && (
                <button
                  type="button"
                  onClick={() => setShareModalOpen(true)}
                  aria-label="مشاركة منصة سراج"
                  title="مشاركة منصة سراج مع الآخرين"
                  className="lg:hidden inline-flex items-center justify-center px-2.5 min-w-[44px] min-h-[44px] rounded-[22px] bg-[#EADFC4] text-[#35482A] hover:opacity-90 transition-opacity cursor-pointer shrink-0"
                >
                  <Share2 className="w-4 h-4" />
                </button>
              )}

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
                  aria-label="تثبيت تطبيق سراج"
                  className="inline-flex items-center justify-center gap-1.5 px-3 min-w-[44px] min-h-[44px] rounded-[22px] bg-[#EADFC4] text-[#35482A] font-semibold text-[13px] hover:opacity-90 transition-opacity cursor-pointer shrink-0"
                >
                  <Download className="w-4 h-4" />
                  <span className="hidden sm:inline">تثبيت التطبيق</span>
                </button>
              )}

              {isInitializing ? (
                <div className="w-20 h-10 rounded-[22px] bg-[#EADFC4]/60 animate-pulse" />
              ) : profile ? (
                <button
                  type="button"
                  onClick={() => runGuardedNav(() => void handleLogout())}
                  aria-label="تسجيل الخروج"
                  title="تسجيل الخروج"
                  className="lg:hidden inline-flex items-center justify-center px-3 min-w-[44px] min-h-[44px] rounded-[22px] bg-[#EADFC4] text-[#35482A] text-[13px] font-semibold cursor-pointer shrink-0"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => openAuth('login')}
                  className="inline-flex items-center gap-1.5 px-5 py-2 min-h-[46px] rounded-[23px] bg-[#EADFC4] text-[#35482A] font-semibold text-[15px] hover:opacity-90 transition-opacity cursor-pointer shrink-0"
                >
                  <span>دخول</span>
                </button>
              )}
            </div>
          </div>
        </header>

        {/* Main Content */}
        <main
          id="main-content"
          className={`flex-1 w-full mx-auto space-y-5 ${isGuestLanding
            ? 'max-w-5xl px-4 sm:px-6 pb-8'
            : 'max-w-5xl px-4 sm:px-6 py-5 sm:py-7'
            }`}
        >
          <OfflineBanner />
          <PwaInstallBanner
            hasNativePrompt={hasNativePrompt}
            isIos={isIos}
            isDesktop={isDesktop}
            isInstalled={isInstalled}
            onTriggerNative={triggerInstall}
            showIosModal={showIosModal}
            onOpenIosModal={() => setShowIosModal(true)}
            onCloseIosModal={() => setShowIosModal(false)}
          />

          <PlatformAlertBanner refreshTrigger={platformAlertRefreshKey} />

          {profile && !profile.is_active ? (
            <div
              role="alert"
              className="bg-white rounded-3xl border border-rose-200 p-8 text-center space-y-4 max-w-lg mx-auto"
            >
              <div className="w-14 h-14 mx-auto rounded-full bg-rose-50 text-[#C62828] flex items-center justify-center">
                <ShieldAlert className="w-7 h-7" />
              </div>
              <h1 className="text-xl font-extrabold text-[#202B24]">
                تم إيقاف هذا الحساب مؤقتاً
              </h1>
              <p className="text-sm text-[#526058]">
                يرجى التواصل مع إدارة منصة سراج أو الشيخ المشرف لإعادة تفعيل الحساب.
              </p>
              <button
                type="button"
                onClick={() => void handleLogout()}
                className="px-5 py-2.5 min-h-[44px] rounded-xl bg-[#202B24] text-white text-sm font-bold cursor-pointer"
              >
                تسجيل الخروج
              </button>
            </div>
          ) : (
            <Suspense fallback={<PageLoadingSkeleton />}>
              {effectiveView === 'home' && (
                <HomeDashboard
                  currentUser={profile}
                  chapters={chapters}
                  lessons={lessons}
                  submissions={mySubmissions}
                  grades={myGrades}
                  lessonProgressMap={lessonProgressMap}
                  announcementRefreshKey={announcementRefreshKey}
                  onNavigate={navigateTo}
                  onOpenLesson={handleOpenLessonById}
                  onOpenAssignment={handleOpenAssignmentByLessonId}
                  onOpenReviewSubmission={handleOpenReviewSubmission}
                  onOpenAdminTab={handleOpenAdminTab}
                  onOpenCurriculumMode={handleOpenCurriculumMode}
                  onOpenAuth={openAuth}
                />
              )}

              {canReview &&
                (effectiveView === 'lessons' ||
                  effectiveView === 'assignments') && (
                  <div
                    role="tablist"
                    aria-label="استعراض الأبواب والواجبات المضافة"
                    className="grid grid-cols-2 gap-2 bg-[#FFFDF6] p-1.5 rounded-[20px] border border-[#EADFC4]"
                  >
                    <button
                      type="button"
                      role="tab"
                      aria-selected={effectiveView === 'lessons'}
                      onClick={() => {
                        runGuardedNav(() => {
                          setLessonsResetKey((k) => k + 1)
                          setActiveView('lessons')
                          syncHash('lessons')
                        })
                      }}
                      className={`inline-flex items-center justify-center gap-2 px-3 py-2.5 min-h-[44px] rounded-[16px] text-[13px] sm:text-[14px] font-bold transition-colors cursor-pointer ${
                        effectiveView === 'lessons'
                          ? 'bg-[#35482A] text-[#F6F1E3]'
                          : 'text-[#35482A] hover:bg-[#F6F1E3]'
                      }`}
                    >
                      <BookOpen className="w-4 h-4 shrink-0" />
                      <span className="truncate">
                        الأبواب والدروس ({chapters.length} / {educationalLessonsCount})
                      </span>
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={effectiveView === 'assignments'}
                      onClick={() => navigateTo('assignments')}
                      className={`inline-flex items-center justify-center gap-2 px-3 py-2.5 min-h-[44px] rounded-[16px] text-[13px] sm:text-[14px] font-bold transition-colors cursor-pointer ${
                        effectiveView === 'assignments'
                          ? 'bg-[#35482A] text-[#F6F1E3]'
                          : 'text-[#35482A] hover:bg-[#F6F1E3]'
                      }`}
                    >
                      <Mic className="w-4 h-4 shrink-0" />
                      <span className="truncate">
                        الواجبات ({assignmentsCount})
                      </span>
                    </button>
                  </div>
                )}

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
                  homeResetKey={lessonsResetKey}
                  focusedLessonId={focusedLessonId}
                  onClearFocusedLesson={() => setFocusedLessonId(null)}
                  onLessonOpened={handleLessonOpened}
                  onSaveLessonProgress={handleSaveLessonProgress}
                  onToggleChapterSubscription={handleToggleChapterSubscription}
                  onOpenAuth={openAuth}
                  onOpenAssignmentForLesson={handleOpenAssignmentByLessonId}
                  onOpenCorrectionForLesson={() => navigateTo('corrections')}
                />
              )}

              {effectiveView === 'assignments' && (
                <AssignmentsView
                  chapters={chapters}
                  lessons={lessons}
                  submissions={mySubmissions}
                  grades={myGrades}
                  lessonProgressMap={lessonProgressMap}
                  currentUser={profile}
                  focusedAssignmentLessonId={focusedAssignmentLessonId}
                  onClearFocusedAssignment={() =>
                    setFocusedAssignmentLessonId(null)
                  }
                  onOpenLesson={handleOpenLessonById}
                  onOpenCorrection={() => navigateTo('corrections')}
                  onOpenAuth={openAuth}
                  onRecordingDirtyChange={setIsRecordingDirty}
                  onSubmissionCreated={async () => {
                    await recordDailyActivity()
                    if (profile) await fetchMySubmissions(profile.id)
                  }}
                />
              )}

              {effectiveView === 'corrections' && profile && (
                <CorrectionsView
                  currentUser={profile}
                  submissions={mySubmissions}
                  grades={myGrades}
                  isLoading={isLoadingSubmissions}
                  onGoToAssignments={handleOpenAssignmentByLessonId}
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
                canManageCurriculum && (
                  <CurriculumManager
                    key={curriculumInitialMode}
                    chapters={chapters}
                    lessons={lessons}
                    initialMode={curriculumInitialMode}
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
            </Suspense>
          )}
        </main>

        {/* Sticky Mobile Bottom Navigation (Strictly 4 items max — faithful to reference HTML) */}
        <nav
          aria-label="شريط التنقل السفلي"
          className="lg:hidden fixed bottom-0 inset-x-0 z-30 safe-bottom-nav siraj-glass border-t border-[#EADFC4] px-2 pt-2 grid grid-flow-col auto-cols-fr gap-1.5 shadow-[0_-2px_12px_rgba(53,72,42,0.06)]"
        >
          <button
            type="button"
            onClick={() => navigateTo('home')}
            aria-current={effectiveView === 'home' ? 'page' : undefined}
            className={mobileNavClass(effectiveView === 'home')}
          >
            <Home className="w-4 h-4" />
            <span>الرئيسية</span>
          </button>

          {profile && isAdmin ? (
            <>
              <button
                type="button"
                onClick={() => handleOpenAdminTab('staff')}
                aria-current={effectiveView === 'admin' ? 'page' : undefined}
                className={mobileNavClass(effectiveView === 'admin')}
              >
                <Shield className="w-4 h-4" />
                <span>الإدارة</span>
              </button>
              <button
                type="button"
                onClick={() => navigateTo('review')}
                aria-current={effectiveView === 'review' ? 'page' : undefined}
                className={mobileNavClass(effectiveView === 'review')}
              >
                <ClipboardCheck className="w-4 h-4" />
                <span>التصحيح</span>
              </button>
              <button
                type="button"
                onClick={() => navigateTo('profile')}
                aria-current={effectiveView === 'profile' ? 'page' : undefined}
                className={mobileNavClass(effectiveView === 'profile')}
              >
                <UserCircle2 className="w-4 h-4" />
                <span>حسابي</span>
              </button>
            </>
          ) : profile && isTeacher ? (
            <>
              <button
                type="button"
                onClick={() => navigateTo('review')}
                aria-current={effectiveView === 'review' ? 'page' : undefined}
                className={mobileNavClass(effectiveView === 'review')}
              >
                <ClipboardCheck className="w-4 h-4 shrink-0" />
                <span className="truncate">التصحيح</span>
              </button>
              {canManageCurriculum && (
                <button
                  type="button"
                  onClick={() => navigateTo('curriculum')}
                  aria-current={effectiveView === 'curriculum' ? 'page' : undefined}
                  className={mobileNavClass(effectiveView === 'curriculum')}
                >
                  <Layers className="w-4 h-4 shrink-0" />
                  <span className="truncate">المنهج</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  runGuardedNav(() => {
                    setLessonsResetKey((k) => k + 1)
                    setActiveView('lessons')
                    syncHash('lessons')
                  })
                }}
                aria-current={
                  effectiveView === 'lessons' ||
                  effectiveView === 'assignments'
                    ? 'page'
                    : undefined
                }
                className={mobileNavClass(
                  effectiveView === 'lessons' ||
                  effectiveView === 'assignments'
                )}
              >
                <BookOpen className="w-4 h-4 shrink-0" />
                <span className="truncate">الأبواب</span>
              </button>
              <button
                type="button"
                onClick={() => navigateTo('profile')}
                aria-current={effectiveView === 'profile' ? 'page' : undefined}
                className={mobileNavClass(effectiveView === 'profile')}
              >
                <UserCircle2 className="w-4 h-4 shrink-0" />
                <span className="truncate">حسابي</span>
              </button>
            </>
          ) : profile && canReview ? (
            <>
              <button
                type="button"
                onClick={() => navigateTo('review')}
                aria-current={effectiveView === 'review' ? 'page' : undefined}
                className={mobileNavClass(effectiveView === 'review')}
              >
                <ClipboardCheck className="w-4 h-4" />
                <span>التصحيح</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  runGuardedNav(() => {
                    setLessonsResetKey((k) => k + 1)
                    setActiveView('lessons')
                    syncHash('lessons')
                  })
                }}
                aria-current={
                  effectiveView === 'lessons' ||
                  effectiveView === 'assignments'
                    ? 'page'
                    : undefined
                }
                className={mobileNavClass(
                  effectiveView === 'lessons' ||
                  effectiveView === 'assignments'
                )}
              >
                <BookOpen className="w-4 h-4" />
                <span>الأبواب</span>
              </button>
              <button
                type="button"
                onClick={() => navigateTo('profile')}
                aria-current={effectiveView === 'profile' ? 'page' : undefined}
                className={mobileNavClass(effectiveView === 'profile')}
              >
                <UserCircle2 className="w-4 h-4" />
                <span>حسابي</span>
              </button>
            </>
          ) : profile ? (
            <>
              <button
                type="button"
                onClick={() => navigateTo('lessons')}
                aria-current={effectiveView === 'lessons' ? 'page' : undefined}
                className={mobileNavClass(effectiveView === 'lessons')}
              >
                <BookOpen className="w-4 h-4" />
                <span>الدروس</span>
              </button>
              <button
                type="button"
                onClick={() => navigateTo('assignments')}
                aria-current={
                  effectiveView === 'assignments' ||
                    effectiveView === 'corrections'
                    ? 'page'
                    : undefined
                }
                className={mobileNavClass(
                  effectiveView === 'assignments' ||
                  effectiveView === 'corrections'
                )}
              >
                <Mic className="w-4 h-4" />
                <span>الواجبات</span>
                {requiredAssignmentsCount > 0 && (
                  <span className="absolute top-1 left-2 min-w-[18px] h-[18px] px-1 rounded-full bg-[#F2BE82] text-[#35482A] text-[12px] font-bold flex items-center justify-center">
                    {requiredAssignmentsCount}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => navigateTo('profile')}
                aria-current={effectiveView === 'profile' ? 'page' : undefined}
                className={mobileNavClass(effectiveView === 'profile')}
              >
                <UserCircle2 className="w-4 h-4" />
                <span>حسابي</span>
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => navigateTo('lessons')}
                aria-current={effectiveView === 'lessons' ? 'page' : undefined}
                className={mobileNavClass(effectiveView === 'lessons')}
              >
                <BookOpen className="w-4 h-4" />
                <span>الدروس</span>
              </button>
              <button
                type="button"
                onClick={() => openAuth('login')}
                className={mobileNavClass(false)}
              >
                <LogIn className="w-4 h-4" />
                <span>دخول</span>
              </button>
            </>
          )}
        </nav>
      </div>

      {/* Unsaved Recording Navigation Guard */}
      <ConfirmDialog
        isOpen={Boolean(pendingNavAction)}
        title="لديك تسجيل صوتي غير محفوظ"
        description="إذا انتقلت إلى صفحة أخرى الآن، فستفقد التسجيل الصوتي الحالي قبل إرساله. هل ترغب في المغادرة؟"
        confirmLabel="نعم، مغادرة وتجاهل"
        cancelLabel="البقاء وإكمال التسجيل"
        variant="warning"
        onConfirm={() => {
          const fn = pendingNavAction
          setPendingNavAction(null)
          setIsRecordingDirty(false)
          fn?.()
        }}
        onCancel={() => setPendingNavAction(null)}
      />

      <SharePlatformModal
        isOpen={shareModalOpen}
        onClose={() => setShareModalOpen(false)}
      />

      {authModalOpen && (
        <AuthModal
          key={authModalTab}
          isOpen={authModalOpen}
          initialTab={authModalTab}
          onClose={() => setAuthModalOpen(false)}
          onSuccess={() => void loadUserSession()}
        />
      )}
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
