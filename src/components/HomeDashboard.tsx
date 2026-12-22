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
  Layers,
  LogIn,
  Megaphone,
  Mic,
  PlayCircle,
  Shield,
  Sparkles,
  UserPlus,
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
  getAssignmentStatusMeta,
  getLessonProgressMeta,
  isAssignmentItem,
  isEducationalLesson,
  isLessonUnlockedInChapter,
  ROLE_META,
  STATUS_META,
} from '../utils/formatters'
import { AnnouncementsBanner } from './AnnouncementsBanner'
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

  const [staffStats, setStaffStats] = useState<StaffOverviewStats | null>(null)
  const [loadingStaffStats, setLoadingStaffStats] = useState(false)

  const educationalLessons = useMemo(
    () => lessons.filter(isEducationalLesson),
    [lessons]
  )

  const assignmentLessons = useMemo(
    () => lessons.filter(isAssignmentItem),
    [lessons]
  )

  const fetchStaffStats = useCallback(async () => {
    if (!supabase || !currentUser || !isStaff) return
    setLoadingStaffStats(true)
    try {
      const [studentsRes, teachersRes, subsRes, resetRes] = await Promise.all([
        supabase
          .from('profiles')
          .select('id', { count: 'exact', head: true })
          .eq('role', 'student')
          .eq('is_active', true),
        isAdmin
          ? supabase
              .from('profiles')
              .select('id', { count: 'exact', head: true })
              .in('role', ['teacher', 'supervisor'])
          : Promise.resolve({ count: 0 }),
        supabase
          .from('submissions')
          .select(
            'id, student_id, lesson_id, status, created_at, reviewed_at, duration_seconds, score, student:profiles!student_id(id, full_name, phone), lesson:lessons!lesson_id(id, title, level_order, chapter_id)'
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
      const subRows = (subsRes.data ?? []) as unknown as Submission[]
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

      // Estimate total missing required student-assignment pairs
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

  // 1. GUEST HOMEPAGE
  if (!currentUser) {
    return (
      <div className="space-y-8">
        <section className="bg-gradient-to-l from-[#0F5132] via-[#145B36] to-[#1D7548] text-white rounded-3xl p-6 sm:p-10 shadow-md border-2 border-[#C6A334]/45 space-y-6">
          <div className="max-w-2xl space-y-4">
            <span className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full bg-white/10 border border-[#C6A334]/50 text-[#FDE68A] text-xs sm:text-sm font-bold">
              <Sparkles className="w-4 h-4" />
              منصة تعليم القرآن الكريم وأحكام التجويد
            </span>
            <h1 className="text-2xl sm:text-4xl font-extrabold leading-snug">
              تعلّم التجويد بوضوح، وصحّح تلاوتك خطوةً بخطوة مع مشايخ منصة سراج
            </h1>
            <p className="text-sm sm:text-base text-emerald-50/95 leading-relaxed">
              رحلة تعليمية منظّمة وبسيطة: شاهد الدروس المصوّرة أو استمع للصوت فقط
              لتوفير الباقة، ثم سجّل واجبك الصوتي واستلم ملاحظات الشيخ وتصحيحه
              مباشرةً على تلاوتك.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              onClick={() => onOpenAuth('register')}
              className="inline-flex items-center justify-center gap-2 px-6 py-3 min-h-[48px] rounded-xl bg-[#C6A334] text-[#202B24] font-extrabold text-sm sm:text-base hover:bg-[#d5b242] transition-colors shadow-xs cursor-pointer"
            >
              <UserPlus className="w-5 h-5" />
              إنشاء حساب جديد مجاناً
            </button>

            <button
              type="button"
              onClick={() => onOpenAuth('login')}
              className="inline-flex items-center justify-center gap-2 px-6 py-3 min-h-[48px] rounded-xl bg-white/15 border border-white/30 text-white font-bold text-sm sm:text-base hover:bg-white/25 transition-colors cursor-pointer"
            >
              <LogIn className="w-5 h-5 text-[#FDE68A]" />
              تسجيل الدخول
            </button>

            <button
              type="button"
              onClick={() => onNavigate('lessons')}
              className="inline-flex items-center justify-center gap-2 px-5 py-3 min-h-[48px] rounded-xl bg-white text-[#145B36] font-bold text-sm sm:text-base hover:bg-[#F8F7F3] transition-colors cursor-pointer"
            >
              <BookOpen className="w-5 h-5" />
              استعراض الدروس
            </button>
          </div>
        </section>

        {/* How Siraj Works — 3 Simple Steps */}
        <section className="space-y-4">
          <h2 className="text-xl sm:text-2xl font-extrabold text-[#202B24]">
            كيف تعمل منصة سراج؟
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {[
              {
                step: '١',
                title: 'تعلّم من الدروس المنظّمة',
                desc: 'افتح الباب الدراسي، شاهد الفيديو أو استمع للصوت، واقرأ الملخص والمرفقات بالترتيب.',
                icon: <BookOpen className="w-6 h-6 text-[#145B36]" />,
              },
              {
                step: '٢',
                title: 'سجّل وأرسل الواجب',
                desc: 'انتقل لقسم «الواجبات»، اقرأ الآيات المطلوبة، وسجّل تلاوتك واستمع إليها قبل الإرسال.',
                icon: <Mic className="w-6 h-6 text-[#C6A334]" />,
              },
              {
                step: '٣',
                title: 'استلم تصحيح الشيخ ودرجتك',
                desc: 'تابع قسم «تصحيحاتي» للاستماع لرد الشيخ وملاحظاته الدقيقة على كل ثانية مع حفظ درجتك.',
                icon: <ClipboardCheck className="w-6 h-6 text-[#145B36]" />,
              },
            ].map((item) => (
              <div
                key={item.step}
                className="bg-white rounded-3xl border border-[#E5E2D9] p-6 space-y-3 shadow-2xs"
              >
                <div className="flex items-center justify-between">
                  <div className="w-12 h-12 rounded-2xl bg-[#F8F7F3] border border-[#E5E2D9] flex items-center justify-center">
                    {item.icon}
                  </div>
                  <span className="text-2xl font-extrabold text-[#C6A334]/70">
                    {item.step}
                  </span>
                </div>
                <h3 className="text-lg font-extrabold text-[#202B24]">
                  {item.title}
                </h3>
                <p className="text-sm text-[#526058] leading-relaxed">
                  {item.desc}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* Preview of Available Chapters */}
        {chapters.length > 0 && (
          <section className="space-y-4">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-xl sm:text-2xl font-extrabold text-[#202B24]">
                الأبواب المتاحة
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('lessons')}
                className="inline-flex items-center gap-1 text-sm font-bold text-[#145B36] hover:underline cursor-pointer"
              >
                عرض كل الدروس
                <ArrowLeft className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {chapters.slice(0, 3).map((ch) => {
                const count = educationalLessons.filter(
                  (l) => l.chapter_id === ch.id
                ).length
                return (
                  <button
                    key={ch.id}
                    type="button"
                    onClick={() => onNavigate('lessons')}
                    className="text-right bg-white rounded-3xl border border-[#E5E2D9] hover:border-[#C6A334] overflow-hidden flex flex-col transition-all shadow-2xs cursor-pointer"
                  >
                    {ch.thumbnail_url && (
                      <div className="w-full bg-[#F8F7F3] border-b border-[#EFECE4] overflow-hidden">
                        <img
                          src={ch.thumbnail_url}
                          alt={`غلاف باب ${ch.title}`}
                          loading="lazy"
                          decoding="async"
                          className="w-full h-auto max-h-[320px] sm:h-44 sm:max-h-none object-contain mx-auto block"
                        />
                      </div>
                    )}
                    <div className="p-5 space-y-2 w-full">
                      <span className="inline-block px-2.5 py-1 rounded-lg bg-emerald-50 text-[#145B36] text-xs font-bold border border-emerald-200">
                        {count} {count === 1 ? 'درس' : 'دروس'}
                      </span>
                      <h3 className="text-lg font-extrabold text-[#202B24]">
                        باب {ch.title}
                      </h3>
                      <p className="text-sm text-[#526058] line-clamp-2 leading-relaxed">
                        {ch.description || 'تصفح دروس هذا الباب على منصة سراج.'}
                      </p>
                    </div>
                  </button>
                )
              })}
            </div>
          </section>
        )}
      </div>
    )
  }

  // 2. ADMIN HOMEPAGE
  if (isAdmin) {
    return (
      <div className="space-y-6">
        <AnnouncementsBanner refreshTrigger={announcementRefreshKey} />

        <section className="bg-white rounded-3xl border border-[#E5E2D9] shadow-2xs p-5 sm:p-7 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <span className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-bold text-[#145B36]">
              <Shield className="w-4 h-4 text-[#C6A334]" />
              {ROLE_META[currentUser.role].label}
            </span>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-[#202B24]">
              مرحباً، {currentUser.full_name}
            </h1>
            <p className="text-sm sm:text-base text-[#526058]">
              لوحة المتابعة السريعة لإدارة المستخدمين والمناهج والتصحيحات وإعدادات
              المنصة
            </p>
          </div>
          <button
            type="button"
            onClick={() => onOpenAdminTab('platform_alerts')}
            className="inline-flex items-center justify-center gap-2 px-5 py-3 min-h-[46px] rounded-xl bg-[#145B36] text-white font-bold text-sm hover:bg-[#1D7548] shrink-0 cursor-pointer"
          >
            <Sparkles className="w-4 h-4 text-[#FDE68A]" />
            تنبيه المنصة الرسمي
          </button>
        </section>

        {/* Key Metrics */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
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
            label="الدروس والواجبات"
            value={`${educationalLessons.length} / ${assignmentLessons.length}`}
            helper="إجمالي الدروس / الواجبات المستقلة"
            tone="sky"
            icon={<BookOpen className="w-4 h-4" />}
            onClick={() => onOpenAdminTab('lessons')}
          />
        </div>

        {/* 4 Organized Admin Groups */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {[
            {
              title: 'إدارة المستخدمين والطلاب والمشايخ',
              desc: 'إنشاء حسابات المشايخ والمشرفين، إدارة الصلاحيات، ومراجعة طلبات استعادة كلمات المرور.',
              icon: <Users className="w-6 h-6 text-[#145B36]" />,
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
              title: 'إدارة الأبواب والدروس والواجبات',
              desc: 'إضافة وتعديل الأبواب الدراسية، الدروس، روابط الفيديو والصوت، المرفقات، وتفعيل الواجبات.',
              icon: <Layers className="w-6 h-6 text-[#C6A334]" />,
              actions: [
                {
                  label: `إدارة الأبواب (${chapters.length})`,
                  onClick: () => onOpenAdminTab('chapters'),
                },
                {
                  label: `إدارة الدروس (${educationalLessons.length})`,
                  onClick: () => onOpenAdminTab('lessons'),
                },
                {
                  label: `إدارة الواجبات (${assignmentLessons.length})`,
                  onClick: () => onOpenAdminTab('assignments'),
                },
              ],
            },
            {
              title: 'التصحيح وسجل الدرجات والتقارير',
              desc: 'مراجعة تسجيلات الطلاب، متابعة التزام المشاهدة، وتصدير درجات الطلاب إلى Excel.',
              icon: <FileSpreadsheet className="w-6 h-6 text-[#145B36]" />,
              actions: [
                {
                  label: 'فتح لوحة التصحيح',
                  onClick: () => onNavigate('review'),
                },
                {
                  label: 'معاينة الدروس كطالب',
                  onClick: () => onNavigate('lessons'),
                },
              ],
            },
            {
              title: 'إعدادات المنصة والتنبيهات والبيانات',
              desc: 'إدارة التنبيه الرسمي باسم منصة سراج، تنويهات المشايخ، وصيانة وحذف التسجيلات الصوتية القديمة.',
              icon: <Database className="w-6 h-6 text-[#C6A334]" />,
              actions: [
                {
                  label: 'تنبيه المنصة الرسمي',
                  onClick: () => onOpenAdminTab('platform_alerts'),
                },
                {
                  label: 'الإعلانات والتنويهات',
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
              className="bg-white rounded-3xl border border-[#E5E2D9] p-6 space-y-4 shadow-2xs flex flex-col justify-between"
            >
              <div className="space-y-2.5">
                <div className="w-12 h-12 rounded-2xl bg-[#F8F7F3] border border-[#E5E2D9] flex items-center justify-center">
                  {group.icon}
                </div>
                <h2 className="text-lg font-extrabold text-[#202B24]">
                  {group.title}
                </h2>
                <p className="text-sm text-[#526058] leading-relaxed">
                  {group.desc}
                </p>
              </div>
              <div className="flex flex-wrap gap-2 pt-2">
                {group.actions.map((act) => (
                  <button
                    key={act.label}
                    type="button"
                    onClick={act.onClick}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 min-h-[44px] rounded-xl bg-[#F8F7F3] border border-[#CFCBC0] hover:border-[#145B36] hover:bg-emerald-50 text-[#202B24] text-sm font-bold transition-colors cursor-pointer"
                  >
                    {act.label}
                    <ArrowLeft className="w-3.5 h-3.5 text-[#145B36]" />
                  </button>
                ))}
              </div>
            </section>
          ))}
        </div>
      </div>
    )
  }

  // 3. TEACHER / SUPERVISOR HOMEPAGE
  if (isStaff) {
    return (
      <div className="space-y-6">
        <AnnouncementsBanner refreshTrigger={announcementRefreshKey} />

        <section className="bg-white rounded-3xl border border-[#E5E2D9] shadow-2xs p-5 sm:p-7 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <span className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-bold text-[#145B36]">
              <Sparkles className="w-4 h-4 text-[#C6A334]" />
              {ROLE_META[currentUser.role].label}
            </span>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-[#202B24]">
              أهلاً بكم، {currentUser.full_name}
            </h1>
            <p className="text-sm sm:text-base text-[#526058]">
              ملخص سريع للتلاوات بانتظار التصحيح وأحدث أنشطة الطلاب
            </p>
          </div>
          <div className="flex flex-wrap gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('review')}
              className="inline-flex items-center gap-2 px-5 py-3 min-h-[46px] rounded-xl bg-[#145B36] text-white font-bold text-sm hover:bg-[#1D7548] cursor-pointer"
            >
              <ClipboardCheck className="w-4 h-4 text-[#FDE68A]" />
              بدء تصحيح الواجبات
            </button>
            {isTeacher && (
              <>
                <button
                  type="button"
                  onClick={() =>
                    onOpenCurriculumMode
                      ? onOpenCurriculumMode('lessons')
                      : onNavigate('curriculum')
                  }
                  className="inline-flex items-center gap-2 px-4 py-3 min-h-[46px] rounded-xl bg-[#F8F7F3] border border-[#CFCBC0] text-[#202B24] font-bold text-sm hover:border-[#145B36] cursor-pointer"
                >
                  <Layers className="w-4 h-4 text-[#C6A334]" />
                  إدارة الدروس
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onOpenCurriculumMode
                      ? onOpenCurriculumMode('assignments')
                      : onNavigate('curriculum')
                  }
                  className="inline-flex items-center gap-2 px-4 py-3 min-h-[46px] rounded-xl bg-amber-50 border border-[#C6A334]/60 text-[#8B6914] font-bold text-sm hover:bg-amber-100 cursor-pointer"
                >
                  <Mic className="w-4 h-4" />
                  إدارة الواجبات
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('announcements')}
                  className="inline-flex items-center gap-2 px-4 py-3 min-h-[46px] rounded-xl bg-[#F8F7F3] border border-[#CFCBC0] text-[#202B24] font-bold text-sm hover:border-[#145B36] cursor-pointer"
                >
                  <Megaphone className="w-4 h-4 text-[#C6A334]" />
                  التنويهات
                </button>
              </>
            )}
          </div>
        </section>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          <StatCard
            label="إجمالي الطلاب"
            value={loadingStaffStats ? '...' : staffStats?.totalStudents ?? 0}
            tone="sky"
            icon={<Users className="w-4 h-4" />}
          />
          <StatCard
            label="واجبات بانتظار التصحيح"
            value={loadingStaffStats ? '...' : staffStats?.pendingCount ?? 0}
            tone="gold"
            icon={<Clock className="w-4 h-4" />}
            onClick={() => onNavigate('review')}
          />
          <StatCard
            label="واجبات تم تصحيحها"
            value={loadingStaffStats ? '...' : staffStats?.reviewedCount ?? 0}
            tone="emerald"
            icon={<CheckCircle2 className="w-4 h-4" />}
            onClick={() => onNavigate('review')}
          />
          <StatCard
            label="واجبات لم تُسلّم"
            value={
              loadingStaffStats
                ? '...'
                : staffStats?.missingSubmissionsCount ?? 0
            }
            helper="إجمالي غير المسلّم في دروس الواجب"
            tone="rose"
            icon={<Mic className="w-4 h-4" />}
            onClick={() => onNavigate('review')}
          />
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Pending Queue Preview */}
          <section className="bg-white rounded-3xl border border-[#E5E2D9] p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between gap-2 border-b border-[#EFECE4] pb-3">
              <h2 className="text-lg font-extrabold text-[#202B24]">
                أحدث التلاوات بانتظار التصحيح
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('review')}
                className="text-sm font-bold text-[#145B36] hover:underline cursor-pointer"
              >
                عرض الكل
              </button>
            </div>

            {!staffStats || staffStats.recentPending.length === 0 ? (
              <EmptyState
                icon={<CheckCircle2 className="w-6 h-6 text-[#16804A]" />}
                title="لا توجد تلاوات بانتظار التصحيح حالياً."
                description="أحسنت! تم التعامل مع جميع التسليمات الجديدة."
              />
            ) : (
              <div className="space-y-2.5">
                {staffStats.recentPending.map((sub) => (
                  <div
                    key={sub.id}
                    className="p-4 rounded-2xl bg-[#F8F7F3] border border-[#E5E2D9] flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="font-bold text-sm sm:text-base text-[#202B24] truncate">
                        {sub.student?.full_name || 'طالب'}
                      </p>
                      <p className="text-xs sm:text-sm text-[#526058] truncate">
                        {sub.lesson?.title || 'واجب تجويد'} •{' '}
                        {formatArabicDate(sub.created_at)}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onOpenReviewSubmission(sub.id)}
                      className="px-4 py-2 min-h-[42px] rounded-xl bg-[#145B36] text-white text-xs sm:text-sm font-bold hover:bg-[#1D7548] shrink-0 cursor-pointer"
                    >
                      تصحيح الآن
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Recently Reviewed */}
          <section className="bg-white rounded-3xl border border-[#E5E2D9] p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between gap-2 border-b border-[#EFECE4] pb-3">
              <h2 className="text-lg font-extrabold text-[#202B24]">
                آخر التصحيحات المنجزة
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('review')}
                className="text-sm font-bold text-[#145B36] hover:underline cursor-pointer"
              >
                سجل الدرجات
              </button>
            </div>

            {!staffStats || staffStats.recentReviewed.length === 0 ? (
              <EmptyState
                icon={<ClipboardCheck className="w-6 h-6" />}
                title="لم تُسجّل تصحيحات مؤخراً."
              />
            ) : (
              <div className="space-y-2.5">
                {staffStats.recentReviewed.map((sub) => {
                  const meta = STATUS_META[sub.status]
                  return (
                    <div
                      key={sub.id}
                      className="p-4 rounded-2xl bg-[#F8F7F3] border border-[#E5E2D9] flex items-center justify-between gap-3 flex-wrap"
                    >
                      <div className="min-w-0">
                        <p className="font-bold text-sm sm:text-base text-[#202B24] truncate">
                          {sub.student?.full_name || 'طالب'}
                        </p>
                        <p className="text-xs sm:text-sm text-[#526058] truncate">
                          {sub.lesson?.title || 'واجب'}
                          {sub.score !== null && ` • ${sub.score}/100`}
                        </p>
                      </div>
                      <StatusBadge
                        label={meta.label}
                        badgeClass={meta.badgeClass}
                        dotColor={meta.dotColor}
                      />
                    </div>
                  )
                })}
              </div>
            )}
          </section>
        </div>
      </div>
    )
  }

  // 4. STUDENT HOMEPAGE
  const completedLessonsCount = educationalLessons.filter(
    (l) => lessonProgressMap[l.id]?.completed
  ).length
  const overallLessonPct =
    educationalLessons.length > 0
      ? Math.round((completedLessonsCount / educationalLessons.length) * 100)
      : 0

  const pendingAssignments = assignmentLessons.filter((l) => {
    const sub = latestSubByLesson.get(l.id)
    return !sub || sub.status === 'needs_revision'
  })
  const underReviewCount = assignmentLessons.filter((l) => {
    const sub = latestSubByLesson.get(l.id)
    return sub && (sub.status === 'pending' || sub.status === 'supervisor_checked')
  }).length
  const correctedAssignmentsCount = assignmentLessons.filter(
    (l) => latestSubByLesson.get(l.id)?.status === 'approved'
  ).length

  // Determine "Continue Learning" lesson (ONLY educational lessons)
  const lastOpenedId = getLastOpenedLessonId(currentUser.id)
  const continueLesson =
    (lastOpenedId
      ? educationalLessons.find((l) => l.id === lastOpenedId)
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
  const continueMeta = continueLesson
    ? getLessonProgressMeta(lessonProgressMap[continueLesson.id], true)
    : null
  const continueChapter = continueLesson
    ? chapters.find((c) => c.id === continueLesson.chapter_id)
    : null

  // Top pending assignments (unlocked first, then locked with clear next lesson)
  const urgentAssignments = pendingAssignments
    .slice()
    .sort((a, b) => {
      const aUnlocked = getAssignmentPrerequisiteStatus(
        a,
        lessons,
        lessonProgressMap,
        false
      ).isUnlocked
      const bUnlocked = getAssignmentPrerequisiteStatus(
        b,
        lessons,
        lessonProgressMap,
        false
      ).isUnlocked
      if (aUnlocked !== bUnlocked) return aUnlocked ? -1 : 1
      const aNeeds = latestSubByLesson.get(a.id)?.status === 'needs_revision' ? 0 : 1
      const bNeeds = latestSubByLesson.get(b.id)?.status === 'needs_revision' ? 0 : 1
      return aNeeds - bNeeds
    })
    .slice(0, 3)

  // Real Recent Activity feed
  const recentActivities: Array<{
    id: string
    date: string
    title: string
    kind: 'lesson' | 'submitted' | 'reviewed'
    onClick: () => void
  }> = []

  for (const row of Object.values(lessonProgressMap)) {
    if (row.completed) {
      const l = educationalLessons.find((item) => item.id === row.lesson_id)
      if (l) {
        recentActivities.push({
          id: `lp-${row.lesson_id}`,
          date: row.updated_at,
          title: `أكملت مشاهدة درس «${l.title}»`,
          kind: 'lesson',
          onClick: () => onOpenLesson(l.id),
        })
      }
    }
  }

  for (const sub of submissions.slice(0, 8)) {
    const title = sub.lesson?.title || 'واجب تلاوة'
    if (sub.reviewed_at && (sub.status === 'approved' || sub.status === 'needs_revision')) {
      recentActivities.push({
        id: `rev-${sub.id}`,
        date: sub.reviewed_at,
        title: `وصل تصحيح الشيخ لواجب «${title}» (${STATUS_META[sub.status].label})`,
        kind: 'reviewed',
        onClick: () => onNavigate('corrections'),
      })
    } else {
      recentActivities.push({
        id: `sub-${sub.id}`,
        date: sub.created_at,
        title: `تم تسليم واجب «${title}»`,
        kind: 'submitted',
        onClick: () => onOpenAssignment(sub.lesson_id),
      })
    }
  }

  const sortedActivities = recentActivities
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
    .slice(0, 5)

  const streak = currentUser.current_streak ?? 0

  return (
    <div className="space-y-6">
      <AnnouncementsBanner refreshTrigger={announcementRefreshKey} />

      {/* 1. Welcome Area */}
      <section className="bg-gradient-to-l from-[#0F5132] to-[#145B36] text-white rounded-3xl p-5 sm:p-7 shadow-sm border border-[#C6A334]/45 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1.5">
          <h1 className="text-2xl sm:text-3xl font-extrabold">
            السلام عليكم، {currentUser.full_name}
          </h1>
          <p className="text-sm sm:text-base text-emerald-100/95">
            يسّر الله لك تعلّم كتابه — إليك ملخص رحلتك اليومية في منصة سراج
          </p>
        </div>

        <div className="inline-flex items-center gap-3 px-4 py-3 rounded-2xl bg-white/10 border border-[#C6A334]/50 shrink-0 self-start sm:self-center">
          <Flame className="w-6 h-6 text-[#FDE68A]" />
          <div>
            <p className="text-xs text-emerald-100">سلسلة الإنجاز اليومي</p>
            <p className="text-base font-extrabold text-[#FDE68A]">
              {streak === 0
                ? 'ابدأ يومك الأول'
                : streak === 1
                  ? 'يوم واحد متواصل'
                  : `${streak} أيام متتالية`}
            </p>
          </div>
        </div>
      </section>

      {/* 2. Continue Learning + Required Assignments */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <section className="lg:col-span-6 bg-white rounded-3xl border border-[#E5E2D9] p-5 sm:p-6 shadow-2xs flex flex-col justify-between gap-4">
          <div className="space-y-3">
            <div className="flex items-center gap-2 text-sm font-bold text-[#145B36]">
              <PlayCircle className="w-5 h-5 text-[#C6A334]" />
              <h2>متابعة التعلم</h2>
            </div>

            {continueLesson && continueMeta ? (
              <>
                <div className="flex items-center gap-2 flex-wrap">
                  {continueChapter && (
                    <span className="px-2.5 py-1 rounded-lg bg-[#F8F7F3] border border-[#E5E2D9] text-xs font-bold text-[#526058]">
                      باب {continueChapter.title}
                    </span>
                  )}
                  <StatusBadge
                    label={continueMeta.label}
                    badgeClass={continueMeta.badgeClass}
                    dotColor={continueMeta.dotColor}
                  />
                </div>
                <h3 className="text-xl font-extrabold text-[#202B24] leading-snug">
                  {continueLesson.title}
                </h3>
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs sm:text-sm font-bold text-[#526058]">
                    <span>نسبة المشاهدة في هذا الدرس</span>
                    <span className="font-mono text-[#145B36]">
                      {continueMeta.percent}%
                    </span>
                  </div>
                  <ProgressBar
                    value={continueMeta.percent}
                    label={`تقدم درس ${continueLesson.title}`}
                  />
                </div>
              </>
            ) : (
              <p className="text-sm text-[#526058]">
                لا توجد دروس متاحة حالياً.
              </p>
            )}
          </div>

          <div className="flex flex-wrap gap-2.5 pt-2">
            {continueLesson && continueMeta && (
              <button
                type="button"
                onClick={() => onOpenLesson(continueLesson.id)}
                className="inline-flex items-center justify-center gap-2 px-5 py-3 min-h-[46px] rounded-xl bg-[#145B36] text-white font-bold text-sm hover:bg-[#1D7548] transition-colors cursor-pointer"
              >
                <PlayCircle className="w-4 h-4 text-[#FDE68A]" />
                {continueMeta.ctaLabel}
              </button>
            )}
            <button
              type="button"
              onClick={() => onNavigate('lessons')}
              className="inline-flex items-center justify-center gap-2 px-4 py-3 min-h-[46px] rounded-xl bg-[#F8F7F3] border border-[#CFCBC0] text-[#202B24] font-bold text-sm hover:border-[#145B36] cursor-pointer"
            >
              كل الدروس
            </button>
          </div>
        </section>

        {/* My Important Pending Assignments */}
        <section className="lg:col-span-6 bg-white rounded-3xl border border-[#E5E2D9] p-5 sm:p-6 shadow-2xs space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-bold text-[#145B36]">
              <Mic className="w-5 h-5 text-[#C6A334]" />
              <h2>واجباتي المطلوبة</h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('assignments')}
              className="text-sm font-bold text-[#145B36] hover:underline cursor-pointer"
            >
              كل الواجبات
            </button>
          </div>

          {urgentAssignments.length === 0 ? (
            <EmptyState
              icon={<CheckCircle2 className="w-6 h-6 text-[#16804A]" />}
              title="أحسنت! ليس لديك واجبات مطلوبة حالياً."
              description="تابع تعلم الدروس التالية لفتح المزيد من الواجبات والتطبيقات العملية."
            />
          ) : (
            <div className="space-y-2.5">
              {urgentAssignments.map((lesson) => {
                const sub = latestSubByLesson.get(lesson.id)
                const prereq = getAssignmentPrerequisiteStatus(
                  lesson,
                  lessons,
                  lessonProgressMap,
                  false
                )
                const meta = getAssignmentStatusMeta(
                  sub,
                  prereq.isUnlocked,
                  prereq.missingLessons.length
                )
                return (
                  <div
                    key={lesson.id}
                    className="p-3.5 rounded-2xl bg-[#F8F7F3] border border-[#E5E2D9] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="space-y-1 min-w-0">
                      <p className="font-bold text-sm sm:text-base text-[#202B24] truncate">
                        {lesson.title}
                      </p>
                      <StatusBadge
                        label={meta.label}
                        badgeClass={meta.badgeClass}
                        dotColor={meta.dotColor}
                      />
                    </div>
                    {prereq.isUnlocked ? (
                      <button
                        type="button"
                        onClick={() => onOpenAssignment(lesson.id)}
                        className="inline-flex items-center justify-center gap-1.5 px-4 py-2 min-h-[42px] rounded-xl bg-[#145B36] text-white text-xs sm:text-sm font-bold hover:bg-[#1D7548] shrink-0 cursor-pointer"
                      >
                        <Mic className="w-4 h-4 text-[#FDE68A]" />
                        {sub?.status === 'needs_revision'
                          ? 'إعادة التسليم'
                          : 'تسجيل الواجب'}
                      </button>
                    ) : prereq.missingLessons[0] ? (
                      <button
                        type="button"
                        onClick={() => onOpenLesson(prereq.missingLessons[0].id)}
                        className="inline-flex items-center justify-center gap-1.5 px-4 py-2 min-h-[42px] rounded-xl bg-amber-50 border border-[#C6A334] text-[#8B6914] text-xs sm:text-sm font-bold hover:bg-amber-100 shrink-0 cursor-pointer"
                      >
                        <BookOpen className="w-4 h-4" />
                        سماع الدرس لفتحه
                      </button>
                    ) : null}
                  </div>
                )
              })}
            </div>
          )}
        </section>
      </div>

      {/* 3. My Progress Summary (4 clean cards) */}
      <section className="space-y-3">
        <h2 className="text-lg font-extrabold text-[#202B24]">تقدمي التعليمي</h2>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          <StatCard
            label="الدروس المكتملة"
            value={`${completedLessonsCount} / ${educationalLessons.length}`}
            helper={`نسبة التقدم الكلي ${overallLessonPct}%`}
            tone="emerald"
            icon={<BookOpen className="w-4 h-4" />}
            onClick={() => onNavigate('lessons')}
          />
          <StatCard
            label="واجبات مطلوبة"
            value={pendingAssignments.length}
            tone="rose"
            icon={<Mic className="w-4 h-4" />}
            onClick={() => onNavigate('assignments')}
          />
          <StatCard
            label="قيد التصحيح"
            value={underReviewCount}
            tone="gold"
            icon={<Clock className="w-4 h-4" />}
            onClick={() => onNavigate('corrections')}
          />
          <StatCard
            label="تم تصحيحها"
            value={correctedAssignmentsCount}
            helper={`مجموع النقاط: ${currentUser.points}`}
            tone="sky"
            icon={<Award className="w-4 h-4" />}
            onClick={() => onNavigate('corrections')}
          />
        </div>
      </section>

      {/* 4. Recent Activity */}
      <section className="bg-white rounded-3xl border border-[#E5E2D9] p-5 sm:p-6 shadow-2xs space-y-4">
        <h2 className="text-lg font-extrabold text-[#202B24]">آخر النشاطات</h2>
        {sortedActivities.length === 0 ? (
          <p className="text-sm text-[#526058]">
            ستظهر هنا آخر الدروس التي أكملتها والواجبات التي سلّمتها وتصحيحات الشيخ.
          </p>
        ) : (
          <ul className="divide-y divide-[#EFECE4]">
            {sortedActivities.map((act) => (
              <li key={act.id}>
                <button
                  type="button"
                  onClick={act.onClick}
                  className="w-full py-3.5 px-2 flex items-center justify-between gap-3 text-right hover:bg-[#F8F7F3] rounded-xl transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                        act.kind === 'reviewed'
                          ? 'bg-emerald-50 text-[#145B36]'
                          : act.kind === 'submitted'
                            ? 'bg-amber-50 text-[#B4690E]'
                            : 'bg-sky-50 text-sky-800'
                      }`}
                    >
                      {act.kind === 'reviewed' ? (
                        <ClipboardCheck className="w-4 h-4" />
                      ) : act.kind === 'submitted' ? (
                        <Mic className="w-4 h-4" />
                      ) : (
                        <CheckCircle2 className="w-4 h-4" />
                      )}
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-[#202B24] truncate">
                        {act.title}
                      </p>
                      <p className="text-xs text-[#526058]">
                        {formatArabicDate(act.date)}
                      </p>
                    </div>
                  </div>
                  <ArrowLeft className="w-4 h-4 text-[#526058] shrink-0" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {grades.length > 0 && (
        <div className="text-left">
          <button
            type="button"
            onClick={() => onNavigate('corrections')}
            className="inline-flex items-center gap-1.5 text-sm font-bold text-[#145B36] hover:underline cursor-pointer"
          >
            الانتقال إلى سجل الدرجات الدائم ({grades.length})
            <ArrowLeft className="w-4 h-4" />
          </button>
        </div>
      )}
    </div>
  )
}
