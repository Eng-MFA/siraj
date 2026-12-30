import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  ArrowLeft,
  Award,
  BookOpen,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Database,
  FileSpreadsheet,
  Flame,
  Headphones,
  Layers,
  Lock,
  Megaphone,
  Mic,
  PlayCircle,
  Shield,
  Sparkles,
  Users,
} from 'lucide-react'
import { supabase } from '../lib/supabase'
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
  formatArabicDate,
  getAssignmentPrerequisiteStatus,
  getGenderedRoleLabel,
  isAssignmentItem,
  isEducationalLesson,
  isLessonUnlockedInChapter,
  STATUS_META,
} from '../utils/formatters'
import { AnnouncementsBanner } from './AnnouncementsBanner'
import { HeroLanternIllustration } from './ui/HeroLanternIllustration'
import {
  EmptyState,
  ProgressBar,
  StatCard,
  StatusBadge,
} from './ui/Primitives'

type NavView =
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

interface HomeDashboardProps {
  currentUser: Profile | null
  chapters: Chapter[]
  lessons: Lesson[]
  submissions: Submission[]
  grades: StudentGrade[]
  lessonProgressMap: Record<string, LessonProgress>
  announcementRefreshKey: number
  onNavigate: (view: NavView) => void
  onOpenLesson: (lessonId: string) => void
  onOpenAssignment: (lessonId: string) => void
  onOpenReviewSubmission: (submissionId?: string) => void
  onOpenAdminTab: (tab: AdminTab) => void
  onOpenCurriculumMode?: (mode: 'chapters' | 'lessons' | 'assignments') => void
  onOpenAuth: (tab?: 'login' | 'register') => void
}

interface StaffOverviewStats {
  totalStudents: number
  totalTeachers: number
  pendingCount: number
  reviewedCount: number
  missingSubmissionsCount: number
  pendingResetAlerts: number
  recentPending: Submission[]
  recentReviewed: Submission[]
}

function getLastOpenedLessonId(userId: string): string | null {
  try {
    return localStorage.getItem(`siraj_last_lesson_${userId}`)
  } catch {
    return null
  }
}

export function HomeDashboard({
  currentUser,
  chapters,
  lessons,
  submissions,
  grades,
  lessonProgressMap,
  announcementRefreshKey,
  onNavigate,
  onOpenLesson,
  onOpenAssignment,
  onOpenReviewSubmission,
  onOpenAdminTab,
  onOpenCurriculumMode,
  onOpenAuth,
}: HomeDashboardProps) {
  const isStaff =
    currentUser?.role === 'teacher' ||
    currentUser?.role === 'supervisor' ||
    currentUser?.role === 'admin'
  const isTeacher = currentUser?.role === 'teacher'
  const isAdmin = currentUser?.role === 'admin'
  const canManageCurriculum =
    isAdmin || (isTeacher && Boolean(currentUser?.can_manage_curriculum))

  const [staffStats, setStaffStats] = useState<StaffOverviewStats | null>(null)
  const [loadingStaffStats, setLoadingStaffStats] = useState(false)

  const educationalLessons = useMemo(
    () => lessons.filter(isEducationalLesson),
    [lessons]
  )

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

  const fetchStaffStats = useCallback(async () => {
    if (!supabase || !currentUser || !isStaff) return
    setLoadingStaffStats(true)
    try {
      const myGender = currentUser.gender ?? 'male'

      const studentsQuery = supabase
        .from('profiles')
        .select('id', { count: 'exact', head: true })
        .eq('role', 'student')
        .eq('is_active', true)
      if (!isAdmin) {
        studentsQuery.eq('gender', myGender)
      }

      const [studentsRes, teachersRes, subsRes, resetRes] = await Promise.all([
        studentsQuery,
        isAdmin
          ? supabase
              .from('profiles')
              .select('id', { count: 'exact', head: true })
              .in('role', ['teacher', 'supervisor'])
          : Promise.resolve({ count: 0 }),
        supabase
          .from('submissions')
          .select(
            'id, student_id, lesson_id, status, created_at, reviewed_at, duration_seconds, score, student:profiles!student_id(id, full_name, phone, gender), lesson:lessons!lesson_id(id, title, level_order, chapter_id)'
          )
          .order('created_at', { ascending: false })
          .limit(200),
        isAdmin
          ? supabase
              .from('notifications')
              .select('id', { count: 'exact', head: true })
              .eq('recipient_id', currentUser.id)
              .eq('type', 'password_reset')
              .eq('is_read', false)
          : Promise.resolve({ count: 0 }),
      ])

      const totalStudents = studentsRes.count ?? 0
      const totalTeachers = teachersRes.count ?? 0
      const allSubRows = (subsRes.data ?? []) as unknown as Submission[]
      const subRows = isAdmin
        ? allSubRows
        : allSubRows.filter((s) => (s.student?.gender ?? 'male') === myGender)
      const pendingRows = subRows.filter(
        (s) => s.status === 'pending' || s.status === 'supervisor_checked'
      )
      const reviewedRows = subRows
        .filter((s) => s.status === 'approved' || s.status === 'needs_revision')
        .sort(
          (a, b) =>
            new Date(b.reviewed_at || b.created_at).getTime() -
            new Date(a.reviewed_at || a.created_at).getTime()
        )

      let missingPairs = 0
      for (const al of assignmentLessons) {
        const submittedIds = new Set(
          subRows.filter((s) => s.lesson_id === al.id).map((s) => s.student_id)
        )
        missingPairs += Math.max(0, totalStudents - submittedIds.size)
      }

      setStaffStats({
        totalStudents,
        totalTeachers,
        pendingCount: pendingRows.length,
        reviewedCount: reviewedRows.length,
        missingSubmissionsCount: missingPairs,
        pendingResetAlerts: resetRes.count ?? 0,
        recentPending: pendingRows.slice(0, 5),
        recentReviewed: reviewedRows.slice(0, 5),
      })
    } finally {
      setLoadingStaffStats(false)
    }
  }, [currentUser, isStaff, isAdmin, assignmentLessons])

  useEffect(() => {
    void fetchStaffStats()
  }, [fetchStaffStats])

  const latestSubByLesson = useMemo(
    () => buildLatestSubmissionMap(submissions),
    [submissions]
  )

  // =========================================================================
  // 1. PUBLIC LANDING PAGE (Faithful to screen_0_Main.html Reference)
  // =========================================================================
  if (!currentUser) {
    return (
      <div className="space-y-7 pt-2 sm:pt-4">
        {/* Animated 3D Paper-Cut Siraj Banner (First thing visitors see on mobile & desktop) */}
        <section className="space-y-5 text-center">
          <div className="-mx-4 sm:mx-0 sm:rounded-[28px] overflow-hidden">
            <HeroLanternIllustration />
          </div>

          <div className="max-w-2xl mx-auto px-2 space-y-2">
            <h1 className="font-display text-[26px] sm:text-[34px] font-bold text-[#5A2A12] leading-[1.45]">
              تعلّم التجويد بوضوح، وصحّح تلاوتك خطوة بخطوة
            </h1>
            <p className="text-[15px] sm:text-[17px] text-[#5E7040] font-medium">
              مع مشايخ منصة سراج
            </p>
          </div>

          {/* Clear Stacked/Inline Pill CTA Buttons */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-3 max-w-md sm:max-w-lg mx-auto px-2">
            <button
              type="button"
              onClick={() => onOpenAuth('register')}
              className="flex-1 inline-flex items-center justify-center gap-2 px-6 py-3 min-h-[48px] rounded-[24px] bg-[#35482A] text-[#F6F1E3] font-semibold text-[15px] hover:opacity-95 transition-opacity cursor-pointer shadow-xs"
            >
              إنشاء حساب جديد مجاناً
            </button>

            <button
              type="button"
              onClick={() => onNavigate('lessons')}
              className="flex-1 inline-flex items-center justify-center gap-2 px-6 py-3 min-h-[48px] rounded-[24px] bg-[#EADFC4] text-[#35482A] font-semibold text-[15px] hover:opacity-90 transition-opacity cursor-pointer"
            >
              استعراض الدروس
            </button>
          </div>
        </section>

        {/* How It Works — 3 Calm Steps */}
        <section className="max-w-3xl mx-auto">
          <div className="grid grid-cols-3 gap-2.5 sm:gap-4">
            {[
              {
                title: 'تعلّم',
                desc: 'شاهد أو استمع للدروس بالترتيب',
                icon: <BookOpen className="w-5 h-5 text-[#5E7040]" />,
              },
              {
                title: 'سجّل',
                desc: 'اقرأ الآيات وسجّل تلاوتك',
                icon: <Mic className="w-5 h-5 text-[#5A2A12]" />,
              },
              {
                title: 'استلم التصحيح',
                desc: 'اسمع ملاحظات الشيخ ودرجتك',
                icon: <ClipboardCheck className="w-5 h-5 text-[#35482A]" />,
              },
            ].map((item) => (
              <div
                key={item.title}
                className="bg-[#FFFDF6] rounded-[18px] border border-[#EADFC4] p-3.5 sm:p-5 text-center space-y-2 flex flex-col items-center justify-center"
              >
                <div className="w-10 h-10 rounded-full bg-[#F6F1E3] flex items-center justify-center">
                  {item.icon}
                </div>
                <h2 className="text-[14px] sm:text-[16px] font-bold text-[#35482A]">
                  {item.title}
                </h2>
                <p className="hidden sm:block text-[13px] text-[#5E7040] leading-relaxed">
                  {item.desc}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* Available Chapters Preview (Arch Card Style) */}
        {chapters.length > 0 && (
          <section className="max-w-3xl mx-auto space-y-3.5 pt-2">
            <div className="flex items-center justify-between gap-3">
              <h2 className="font-display text-[22px] font-bold text-[#5A2A12]">
                الأبواب المتاحة
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('lessons')}
                className="inline-flex items-center gap-1 text-[14px] font-semibold text-[#35482A] hover:underline cursor-pointer"
              >
                عرض كل الأبواب
                <ArrowLeft className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {chapters.slice(0, 4).map((ch) => {
                const count = educationalLessons.filter(
                  (l) => l.chapter_id === ch.id
                ).length
                return (
                  <div
                    key={ch.id}
                    className="bg-[#FFFDF6] rounded-[18px] border border-[#EADFC4] p-3.5 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-14 h-14 siraj-arch bg-[#35482A] border-b-[7px] border-[#5E7040] overflow-hidden shrink-0 flex items-center justify-center">
                        {ch.thumbnail_url ? (
                          <img
                            src={ch.thumbnail_url}
                            alt={`غلاف باب ${ch.title}`}
                            loading="lazy"
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <BookOpen className="w-5 h-5 text-[#F2BE82]" />
                        )}
                      </div>
                      <div className="min-w-0 space-y-0.5">
                        <h3 className="text-[16px] font-bold text-[#35482A] truncate">
                          باب {ch.title}
                        </h3>
                        <p className="text-[13px] text-[#5E7040]">
                          {count} {count === 1 ? 'درس' : 'دروس'}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => onNavigate('lessons')}
                      className="px-4 py-2 min-h-[44px] rounded-[22px] bg-[#EADFC4] text-[#35482A] text-[14px] font-semibold hover:opacity-90 shrink-0 cursor-pointer"
                    >
                      ادخل
                    </button>
                  </div>
                )
              })}
            </div>
          </section>
        )}
      </div>
    )
  }

  // =========================================================================
  // 2. ADMIN HOMEPAGE (Organized & Visually Distinct)
  // =========================================================================
  if (isAdmin) {
    return (
      <div className="space-y-6">
        <AnnouncementsBanner refreshTrigger={announcementRefreshKey} />

        <section className="bg-[#FFFDF6] rounded-[18px] border border-[#EADFC4] p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[#5E7040]">
              <Shield className="w-4 h-4 text-[#5A2A12]" />
              {getGenderedRoleLabel(currentUser.role, currentUser.gender)}
            </span>
            <h1 className="font-display text-2xl sm:text-[28px] font-bold text-[#5A2A12]">
              السلام عليكم، {currentUser.full_name}
            </h1>
            <p className="text-[14px] text-[#5E7040]">
              إدارة المستخدمين والمناهج والتصحيحات وإعدادات المنصة
            </p>
          </div>
          <button
            type="button"
            onClick={() => onOpenAdminTab('platform_alerts')}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 min-h-[46px] rounded-[23px] bg-[#35482A] text-[#F6F1E3] font-semibold text-[14px] hover:opacity-95 shrink-0 cursor-pointer"
          >
            <Sparkles className="w-4 h-4 text-[#F2BE82]" />
            تنبيه المنصة الرسمي
          </button>
        </section>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <StatCard
            label="إجمالي الطلاب"
            value={loadingStaffStats ? '...' : staffStats?.totalStudents ?? 0}
            tone="emerald"
            icon={<Users className="w-4 h-4" />}
            onClick={() => onOpenAdminTab('users')}
          />
          <StatCard
            label="المشايخ والمشرفون"
            value={loadingStaffStats ? '...' : staffStats?.totalTeachers ?? 0}
            tone="gold"
            icon={<Shield className="w-4 h-4" />}
            onClick={() => onOpenAdminTab('staff')}
          />
          <StatCard
            label="بانتظار التصحيح"
            value={loadingStaffStats ? '...' : staffStats?.pendingCount ?? 0}
            tone="rose"
            icon={<Clock className="w-4 h-4" />}
            onClick={() => onNavigate('review')}
          />
          <StatCard
            label="الدروس / الواجبات"
            value={`${educationalLessons.length} / ${assignmentLessons.length}`}
            tone="sky"
            icon={<BookOpen className="w-4 h-4" />}
            onClick={() => onOpenAdminTab('lessons')}
          />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {[
            {
              title: 'المستخدمون والأدوار والصلاحيات',
              desc: 'إنشاء حسابات المشايخ والمشرفين، إدارة الصلاحيات، ومراجعة طلبات كلمات المرور.',
              icon: <Users className="w-5 h-5 text-[#35482A]" />,
              actions: [
                {
                  label:
                    staffStats && staffStats.pendingResetAlerts > 0
                      ? `الأعضاء وكلمات السر (${staffStats.pendingResetAlerts} طلب)`
                      : 'إدارة الأعضاء',
                  onClick: () => onOpenAdminTab('users'),
                },
                {
                  label: 'إنشاء حساب شيخ أو مشرف',
                  onClick: () => onOpenAdminTab('staff'),
                },
              ],
            },
            {
              title: 'الأبواب والدروس والواجبات',
              desc: 'تنظيم المنهج الدراسي وإضافة الأبواب والدروس والواجبات وروابط الصوت والفيديو.',
              icon: <Layers className="w-5 h-5 text-[#5A2A12]" />,
              actions: [
                {
                  label: `الأبواب (${chapters.length})`,
                  onClick: () => onOpenAdminTab('chapters'),
                },
                {
                  label: `الدروس (${educationalLessons.length})`,
                  onClick: () => onOpenAdminTab('lessons'),
                },
                {
                  label: `الواجبات (${assignmentLessons.length})`,
                  onClick: () => onOpenAdminTab('assignments'),
                },
              ],
            },
            {
              title: 'التصحيح والتقارير وسجل الدرجات',
              desc: 'متابعة التلاوات المرسلة وتصدير سجل الدرجات إلى Excel.',
              icon: <FileSpreadsheet className="w-5 h-5 text-[#35482A]" />,
              actions: [
                {
                  label: 'مركز التصحيح',
                  onClick: () => onNavigate('review'),
                },
                {
                  label: 'معاينة الأبواب والدروس',
                  onClick: () => onNavigate('lessons'),
                },
                {
                  label: 'معاينة الواجبات',
                  onClick: () => onNavigate('assignments'),
                },
              ],
            },
            {
              title: 'إعدادات المنصة والبيانات',
              desc: 'التنبيه الرسمي باسم سراج، تنويهات المشايخ، وإدارة التسجيلات المحفوظة.',
              icon: <Database className="w-5 h-5 text-[#5A2A12]" />,
              actions: [
                {
                  label: 'تنبيه المنصة الرسمي',
                  onClick: () => onOpenAdminTab('platform_alerts'),
                },
                {
                  label: 'التنويهات',
                  onClick: () => onOpenAdminTab('announcements'),
                },
                {
                  label: 'التسجيلات والبيانات',
                  onClick: () => onOpenAdminTab('data'),
                },
              ],
            },
          ].map((group) => (
            <section
              key={group.title}
              className="bg-[#FFFDF6] rounded-[18px] border border-[#EADFC4] p-5 space-y-3.5 flex flex-col justify-between"
            >
              <div className="space-y-2">
                <div className="w-10 h-10 rounded-xl bg-[#F6F1E3] border border-[#EADFC4] flex items-center justify-center">
                  {group.icon}
                </div>
                <h2 className="font-display text-lg font-bold text-[#5A2A12]">
                  {group.title}
                </h2>
                <p className="text-[14px] text-[#5E7040] leading-relaxed">
                  {group.desc}
                </p>
              </div>
              <div className="flex flex-wrap gap-2 pt-1">
                {group.actions.map((act) => (
                  <button
                    key={act.label}
                    type="button"
                    onClick={act.onClick}
                    className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[44px] rounded-[22px] bg-[#EADFC4] text-[#35482A] text-[13px] font-semibold hover:opacity-90 transition-opacity cursor-pointer"
                  >
                    {act.label}
                    <ArrowLeft className="w-3.5 h-3.5" />
                  </button>
                ))}
              </div>
            </section>
          ))}
        </div>
      </div>
    )
  }

  // =========================================================================
  // 3. TEACHER / SUPERVISOR DASHBOARD (Faithful to Part 14.2)
  // =========================================================================
  if (isStaff) {
    const pendingCount = staffStats?.pendingCount ?? 0

    return (
      <div className="space-y-5 max-w-4xl mx-auto">
        <AnnouncementsBanner refreshTrigger={announcementRefreshKey} />

        <div className="space-y-1">
          <h1 className="font-display text-[26px] sm:text-[30px] font-bold text-[#5A2A12]">
            السلام عليكم، {currentUser.full_name}
          </h1>
          <p className="text-[14px] text-[#5E7040]">
            {getGenderedRoleLabel(currentUser.role, currentUser.gender)} — جاهز لمراجعة{' '}
            {currentUser.gender === 'female' ? 'تلاوات الطالبات' : 'تلاوات الطلاب'}
          </p>
        </div>

        {/* Main Hero Card: التلاوات المنتظرة */}
        <section className="rounded-[20px] bg-[#35482A] text-[#F6F1E3] p-5 sm:p-7 space-y-4">
          <div className="flex items-start justify-between gap-4 flex-wrap">
            <div className="space-y-1">
              <span className="text-[13px] text-[#EADFC4] font-medium">
                التلاوات المنتظرة
              </span>
              <div className="font-display text-3xl sm:text-4xl font-bold text-[#F6F1E3]">
                {loadingStaffStats
                  ? '...'
                  : pendingCount === 0
                    ? 'لا توجد تلاوات منتظرة'
                    : `${pendingCount} ${pendingCount === 1 ? 'تلاوة بانتظار التصحيح' : 'تلاوات بانتظار التصحيح'}`}
              </div>
            </div>
            <div className="w-12 h-12 rounded-2xl bg-white/10 flex items-center justify-center shrink-0">
              <ClipboardCheck className="w-6 h-6 text-[#F2BE82]" />
            </div>
          </div>

          <button
            type="button"
            onClick={() => onNavigate('review')}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-7 py-3 min-h-[48px] rounded-[24px] bg-[#F2BE82] text-[#35482A] font-bold text-[15px] hover:opacity-95 transition-opacity cursor-pointer"
          >
            ابدأ التصحيح
          </button>
        </section>

        {/* Smaller Supporting Stats */}
        <div className="grid grid-cols-3 gap-2.5 sm:gap-4">
          <StatCard
            label="تم تصحيحها"
            value={loadingStaffStats ? '...' : staffStats?.reviewedCount ?? 0}
            tone="emerald"
            onClick={() => onNavigate('review')}
          />
          <StatCard
            label="بانتظار التصحيح"
            value={loadingStaffStats ? '...' : staffStats?.pendingCount ?? 0}
            tone="gold"
            onClick={() => onNavigate('review')}
          />
          <StatCard
            label="لم يسجلوا"
            value={
              loadingStaffStats
                ? '...'
                : staffStats?.missingSubmissionsCount ?? 0
            }
            tone="rose"
            onClick={() => onNavigate('review')}
          />
        </div>

        {/* Browse Added Chapters & Assignments (Always visible for Staff on Mobile & Desktop) */}
        <section className="space-y-2.5">
          <h2 className="text-[16px] font-bold text-[#5A2A12]">
            الأبواب والواجبات المضافة
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => onNavigate('lessons')}
              className="text-right bg-[#FFFDF6] rounded-[18px] border border-[#EADFC4] hover:border-[#9AA77C] p-4 flex items-center justify-between gap-3 transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-11 h-11 rounded-2xl bg-[#F6F1E3] border border-[#EADFC4] flex items-center justify-center shrink-0">
                  <BookOpen className="w-5 h-5 text-[#35482A]" />
                </div>
                <div className="min-w-0">
                  <p className="text-[15px] font-bold text-[#35482A]">
                    الأبواب والدروس
                  </p>
                  <p className="text-[13px] text-[#5E7040]">
                    {chapters.length} {chapters.length === 1 ? 'باب' : 'أبواب'} •{' '}
                    {educationalLessons.length}{' '}
                    {educationalLessons.length === 1 ? 'درس' : 'دروس'}
                  </p>
                </div>
              </div>
              <ArrowLeft className="w-4 h-4 text-[#5E7040] shrink-0" />
            </button>

            <button
              type="button"
              onClick={() => onNavigate('assignments')}
              className="text-right bg-[#FFFDF6] rounded-[18px] border border-[#EADFC4] hover:border-[#9AA77C] p-4 flex items-center justify-between gap-3 transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-11 h-11 rounded-2xl bg-[#F6F1E3] border border-[#EADFC4] flex items-center justify-center shrink-0">
                  <Mic className="w-5 h-5 text-[#5A2A12]" />
                </div>
                <div className="min-w-0">
                  <p className="text-[15px] font-bold text-[#35482A]">
                    الواجبات والتسميع
                  </p>
                  <p className="text-[13px] text-[#5E7040]">
                    {assignmentLessons.length}{' '}
                    {assignmentLessons.length === 1 ? 'واجب مضاف' : 'واجبات مضافة'}
                  </p>
                </div>
              </div>
              <ArrowLeft className="w-4 h-4 text-[#5E7040] shrink-0" />
            </button>
          </div>
        </section>

        {/* Teacher Quick Shortcuts (Curriculum only if permitted, plus Announcements) */}
        {isTeacher && (
          <div className="flex flex-wrap gap-2.5">
            {canManageCurriculum && (
              <button
                type="button"
                onClick={() =>
                  onOpenCurriculumMode
                    ? onOpenCurriculumMode('chapters')
                    : onNavigate('curriculum')
                }
                className="inline-flex items-center gap-2 px-5 py-2.5 min-h-[46px] rounded-[23px] bg-[#EADFC4] text-[#35482A] font-semibold text-[14px] hover:opacity-90 cursor-pointer"
              >
                <Layers className="w-4 h-4" />
                إدارة المنهج والأبواب
              </button>
            )}
            <button
              type="button"
              onClick={() => onNavigate('announcements')}
              className="inline-flex items-center gap-2 px-5 py-2.5 min-h-[46px] rounded-[23px] bg-[#FFFDF6] border border-[#EADFC4] text-[#35482A] font-semibold text-[14px] hover:border-[#9AA77C] cursor-pointer"
            >
              <Megaphone className="w-4 h-4 text-[#5E7040]" />
              التنويهات
            </button>
          </div>
        )}

        {/* Latest Pending Queue Preview */}
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-[16px] font-bold text-[#5A2A12]">
              أقرب التلاوات في الطابور
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('review')}
              className="text-[14px] font-semibold text-[#5E7040] hover:text-[#35482A] cursor-pointer"
            >
              عرض الكل
            </button>
          </div>

          {!staffStats || staffStats.recentPending.length === 0 ? (
            <EmptyState
              icon={<CheckCircle2 className="w-6 h-6 text-[#35482A]" />}
              title="لا توجد تلاوات تنتظر التصحيح."
              description="بارك الله فيكم، تم الانتهاء من جميع التلاوات المرسلة حالياً."
            />
          ) : (
            <div className="space-y-2.5">
              {staffStats.recentPending.map((sub) => (
                <div
                  key={sub.id}
                  className="bg-[#FFFDF6] rounded-[18px] border border-[#EADFC4] p-4 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0 space-y-0.5">
                    <p className="text-[15px] font-bold text-[#35482A] truncate">
                      {sub.student?.full_name || 'طالب'}
                    </p>
                    <p className="text-[13px] text-[#5E7040] truncate">
                      {sub.lesson?.title || 'واجب تجويد'} •{' '}
                      {formatArabicDate(sub.created_at)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenReviewSubmission(sub.id)}
                    className="px-4 py-2 min-h-[44px] rounded-[22px] bg-[#35482A] text-[#F6F1E3] text-[13px] font-semibold hover:opacity-95 shrink-0 cursor-pointer"
                  >
                    تصحيح
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    )
  }

  // =========================================================================
  // 4. STUDENT DASHBOARD (Faithful to screen_1_Student.html Reference)
  // =========================================================================
  const completedLessonsCount = educationalLessons.filter(
    (l) => lessonProgressMap[l.id]?.completed
  ).length
  const overallLessonPct =
    educationalLessons.length > 0
      ? Math.round((completedLessonsCount / educationalLessons.length) * 100)
      : 0

  const unlockedRequiredAssignment = assignmentLessons.find((a) => {
    const sub = latestSubByLesson.get(a.id)
    if (sub && sub.status !== 'needs_revision') return false
    return getAssignmentPrerequisiteStatus(a, lessons, lessonProgressMap, false)
      .isUnlocked
  })

  const lastOpenedId = getLastOpenedLessonId(currentUser.id)
  const continueLesson =
    (lastOpenedId
      ? educationalLessons.find(
          (l) => l.id === lastOpenedId && !lessonProgressMap[l.id]?.completed
        )
      : null) ??
    educationalLessons.find(
      (l) =>
        !lessonProgressMap[l.id]?.completed &&
        isLessonUnlockedInChapter(
          l,
          educationalLessons,
          lessonProgressMap,
          latestSubByLesson,
          false
        )
    ) ??
    educationalLessons[0] ??
    null

  const latestPendingSubmission = submissions.find(
    (s) => s.status === 'pending' || s.status === 'supervisor_checked'
  )

  const latestReviewedSubmission = submissions.find(
    (s) => s.status === 'approved' || s.status === 'needs_revision'
  )

  // Determine the SINGLE primary action for «خطوتك الآن»
  type NowCardState = {
    title: string
    subtitle: string
    ctaLabel: string
    onClick: () => void
  }

  let nowCard: NowCardState
  if (unlockedRequiredAssignment) {
    const sub = latestSubByLesson.get(unlockedRequiredAssignment.id)
    const ch = chapters.find(
      (c) => c.id === unlockedRequiredAssignment.chapter_id
    )
    nowCard = {
      title: unlockedRequiredAssignment.title,
      subtitle: ch ? `باب ${ch.title}` : 'واجب تلاوة مطلوب',
      ctaLabel:
        sub?.status === 'needs_revision' ? 'إعادة تسجيل الواجب' : 'تسجيل الواجب',
      onClick: () => onOpenAssignment(unlockedRequiredAssignment.id),
    }
  } else if (continueLesson && !lessonProgressMap[continueLesson.id]?.completed) {
    const ch = chapters.find((c) => c.id === continueLesson.chapter_id)
    const pct = lessonProgressMap[continueLesson.id]?.progress_percent ?? 0
    nowCard = {
      title: continueLesson.title,
      subtitle: ch
        ? `باب ${ch.title}${pct > 0 ? ` • ${pct}%` : ''}`
        : pct > 0
          ? `تقدمك ${pct}%`
          : 'الدرس التالي في رحلتك',
      ctaLabel: pct > 0 ? 'متابعة الدرس' : 'ابدأ الدرس',
      onClick: () => onOpenLesson(continueLesson.id),
    }
  } else if (latestPendingSubmission) {
    nowCard = {
      title: latestPendingSubmission.lesson?.title || 'واجبك المرسل',
      subtitle: 'تم إرسال تلاوتك وهي الآن بانتظار تصحيح الشيخ',
      ctaLabel: 'عرض حالة التسليم',
      onClick: () => onNavigate('corrections'),
    }
  } else if (latestReviewedSubmission) {
    nowCard = {
      title: latestReviewedSubmission.lesson?.title || 'آخر واجب تم تصحيحه',
      subtitle: 'تم تصحيح تلاوتك — استمع لملاحظات الشيخ الآن',
      ctaLabel: 'مراجعة التصحيح',
      onClick: () => onNavigate('corrections'),
    }
  } else {
    nowCard = {
      title: 'ابدأ رحلتك في تعلم التجويد',
      subtitle: 'اختر الباب الأول واستمع للدرس التمهيدي',
      ctaLabel: 'استعراض الأبواب',
      onClick: () => onNavigate('lessons'),
    }
  }

  // Upcoming items («بعدها»): limited to 3 calm single-row items
  const upcomingAssignments = assignmentLessons
    .filter((a) => a.id !== unlockedRequiredAssignment?.id)
    .filter((a) => {
      const sub = latestSubByLesson.get(a.id)
      return !sub || sub.status === 'needs_revision'
    })
    .slice(0, 3)

  const streak = currentUser.current_streak ?? 0

  return (
    <div className="space-y-5 max-w-2xl mx-auto">
      <AnnouncementsBanner refreshTrigger={announcementRefreshKey} />

      {/* Welcome Greeting (El Messiri Bold) */}
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="space-y-0.5">
          <h1 className="font-display text-[26px] sm:text-[30px] font-bold text-[#5A2A12] leading-snug">
            السلام عليكم
          </h1>
          <p className="text-[14px] text-[#5E7040]">
            مرحباً {currentUser.full_name}
          </p>
        </div>

        {streak > 0 && (
          <div className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[20px] bg-[#FFFDF6] border border-[#EADFC4] text-[13px] font-semibold text-[#5A2A12]">
            <Flame className="w-4 h-4 text-[#F2BE82] fill-[#F2BE82]" />
            <span>
              {streak === 1 ? 'يوم متواصل' : `${streak} أيام متتالية`}
            </span>
          </div>
        )}
      </div>

      {/* Main Action Card («خطوتك الآن» — Deep Olive with Single Peach CTA) */}
      <section className="rounded-[20px] bg-[#35482A] text-[#F6F1E3] p-5 sm:p-6 space-y-3 shadow-xs">
        <span className="inline-block text-[13px] text-[#EADFC4] font-medium">
          خطوتك الآن
        </span>
        <div className="space-y-1">
          <h2 className="text-[20px] sm:text-[22px] font-bold text-[#F6F1E3] leading-snug">
            {nowCard.title}
          </h2>
          <p className="text-[13px] sm:text-[14px] text-[#EADFC4]/90">
            {nowCard.subtitle}
          </p>
        </div>
        <button
          type="button"
          onClick={nowCard.onClick}
          className="w-full sm:w-auto mt-1 inline-flex items-center justify-center gap-2 px-7 py-3 min-h-[48px] rounded-[24px] bg-[#F2BE82] text-[#35482A] font-bold text-[15px] hover:opacity-95 transition-opacity cursor-pointer"
        >
          {nowCard.ctaLabel}
        </button>
      </section>

      {/* Upcoming («بعدها» — Clean Single-Line Rows) */}
      {upcomingAssignments.length > 0 && (
        <section className="space-y-2.5">
          <h2 className="text-[15px] font-bold text-[#5A2A12]">بعدها</h2>
          <div className="space-y-2.5">
            {upcomingAssignments.map((ass) => {
              const prereq = getAssignmentPrerequisiteStatus(
                ass,
                lessons,
                lessonProgressMap,
                false
              )
              const unlocked = prereq.isUnlocked
              return (
                <button
                  key={ass.id}
                  type="button"
                  onClick={() => {
                    if (unlocked) {
                      onOpenAssignment(ass.id)
                    } else if (prereq.missingLessons[0]) {
                      onOpenLesson(prereq.missingLessons[0].id)
                    } else {
                      onOpenAssignment(ass.id)
                    }
                  }}
                  className="w-full text-right bg-[#FFFDF6] rounded-[18px] border border-[#EADFC4] hover:border-[#9AA77C] px-4 py-3.5 min-h-[54px] flex items-center justify-between gap-3 transition-colors cursor-pointer"
                >
                  <span className="text-[15px] font-semibold text-[#35482A] truncate">
                    {ass.title}
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-[13px] text-[#5E7040] shrink-0">
                    {!unlocked && <Lock className="w-3.5 h-3.5" />}
                    <span>
                      {unlocked ? 'متاح للتسجيل' : 'مغلق: اسمع الدرس أولاً'}
                    </span>
                  </span>
                </button>
              )
            })}
          </div>
        </section>
      )}

      {/* Latest Feedback («آخر تصحيح») */}
      <section className="space-y-2.5">
        <h2 className="text-[15px] font-bold text-[#5A2A12]">آخر تصحيح</h2>
        <div className="bg-[#FFFDF6] rounded-[18px] border border-[#EADFC4] p-4 space-y-3">
          {latestReviewedSubmission ? (
            <>
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-[15px] font-bold text-[#35482A]">
                      {latestReviewedSubmission.lesson?.title || 'واجب تجويد'}
                    </span>
                    {latestReviewedSubmission.score !== null && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#F6F1E3] border border-[#EADFC4] text-[13px] font-bold text-[#35482A] font-mono">
                        <Award className="w-3.5 h-3.5 text-[#5A2A12]" />
                        {latestReviewedSubmission.score}/100
                      </span>
                    )}
                    <StatusBadge
                      label={STATUS_META[latestReviewedSubmission.status].label}
                      badgeClass={
                        STATUS_META[latestReviewedSubmission.status].badgeClass
                      }
                      dotColor={
                        STATUS_META[latestReviewedSubmission.status].dotColor
                      }
                    />
                  </div>
                  {latestReviewedSubmission.teacher_notes && (
                    <p className="text-[13px] text-[#5E7040] line-clamp-2">
                      {latestReviewedSubmission.teacher_notes}
                    </p>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => onNavigate('corrections')}
                  className="inline-flex items-center justify-center gap-1.5 px-5 py-2.5 min-h-[46px] rounded-[23px] bg-[#EADFC4] text-[#35482A] text-[14px] font-semibold hover:opacity-90 shrink-0 cursor-pointer"
                >
                  {latestReviewedSubmission.teacher_audio_url && (
                    <Headphones className="w-4 h-4" />
                  )}
                  <span>
                    {latestReviewedSubmission.teacher_audio_url
                      ? 'استمع'
                      : 'عرض التصحيح'}
                  </span>
                </button>
              </div>
            </>
          ) : (
            <div className="flex items-center justify-between gap-3">
              <div className="space-y-0.5">
                <p className="text-[14px] font-semibold text-[#35482A]">
                  درجتك ورد الشيخ
                </p>
                <p className="text-[13px] text-[#5E7040]">
                  سيظهر هنا آخر تصحيح وملاحظة صوتية فور مراجعة الشيخ
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('assignments')}
                className="px-4 py-2 min-h-[44px] rounded-[22px] bg-[#EADFC4] text-[#35482A] text-[13px] font-semibold shrink-0 cursor-pointer"
              >
                الواجبات
              </button>
            </div>
          )}
        </div>
      </section>

      {/* Calm Simple Student Progress Strip */}
      {educationalLessons.length > 0 && (
        <section className="bg-[#FFFDF6] rounded-[18px] border border-[#EADFC4] p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2 text-[13px] font-semibold">
            <span className="text-[#35482A] inline-flex items-center gap-1.5">
              <PlayCircle className="w-4 h-4 text-[#5E7040]" />
              تقدمك في الدروس ({completedLessonsCount} من{' '}
              {educationalLessons.length})
            </span>
            <span className="text-[#5E7040] font-mono">{overallLessonPct}%</span>
          </div>
          <ProgressBar
            value={overallLessonPct}
            label="نسبة التقدم الكلي في الدروس"
            size="sm"
          />
          {grades.length > 0 && (
            <div className="flex items-center justify-between pt-1 text-[13px] text-[#5E7040]">
              <span>الدرجات المرصودة: {grades.length}</span>
              <button
                type="button"
                onClick={() => onNavigate('corrections')}
                className="font-semibold text-[#35482A] hover:underline cursor-pointer"
              >
                سجل الدرجات
              </button>
            </div>
          )}
        </section>
      )}
    </div>
  )
}
