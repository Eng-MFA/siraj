import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from 'react'
import {
  AlertCircle,
  BookOpen,
  Check,
  Copy,
  Database,
  KeyRound,
  Layers,
  Loader2,
  Megaphone,
  Mic,
  Search,
  Shield,
  Sparkles,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react'
import {
  createEphemeralSupabaseClient,
  removeRecitationFiles,
  supabase,
} from '../lib/supabase'
import type {
  AppNotification,
  Chapter,
  Lesson,
  Profile,
  Submission,
  UserGender,
  UserRole,
} from '../types/database'
import {
  formatArabicDate,
  formatDuration,
  GENDER_META,
  getGenderedRoleLabel,
  isAssignmentItem,
  isEducationalLesson,
  STATUS_META,
} from '../utils/formatters'
import { phoneToSirajEmail, validateArabPhone } from '../utils/phoneAuth'
import { AnnouncementsManager } from './AnnouncementsManager'
import { CurriculumManager } from './CurriculumManager'
import { PlatformAlertsManager } from './PlatformAlertsManager'
import { useToast } from './ToastProvider'
import { ConfirmDialog } from './ui/ConfirmDialog'

interface AdminDashboardProps {
  currentUser: Profile
  chapters: Chapter[]
  lessons: Lesson[]
  initialTab?:
    | 'staff'
    | 'users'
    | 'chapters'
    | 'lessons'
    | 'assignments'
    | 'data'
    | 'announcements'
    | 'platform_alerts'
  onChaptersUpdated: () => Promise<void>
  onLessonsUpdated: () => Promise<void>
  onAnnouncementChanged: () => void
  onPlatformAlertChanged?: () => void
}

interface CreatedStaffCredentials {
  fullName: string
  phone: string
  password: string
  roleLabel: string
}

export function AdminDashboard({
  currentUser,
  chapters,
  lessons,
  initialTab = 'staff',
  onChaptersUpdated,
  onLessonsUpdated,
  onAnnouncementChanged,
  onPlatformAlertChanged,
}: AdminDashboardProps) {
  const { showToast } = useToast()
  const [tab, setTab] = useState<
    | 'staff'
    | 'users'
    | 'chapters'
    | 'lessons'
    | 'assignments'
    | 'data'
    | 'announcements'
    | 'platform_alerts'
  >(initialTab)

  useEffect(() => {
    setTab(initialTab)
  }, [initialTab])

  // Staff creation form
  const [staffName, setStaffName] = useState('')
  const [staffPhone, setStaffPhone] = useState('')
  const [staffPassword, setStaffPassword] = useState('')
  const [staffGender, setStaffGender] = useState<UserGender>('male')
  const [staffRole, setStaffRole] = useState<'teacher' | 'supervisor'>('teacher')
  const [staffCanManageCurriculum, setStaffCanManageCurriculum] = useState(false)
  const [assignedTeacherId, setAssignedTeacherId] = useState('')
  const [isCreatingStaff, setIsCreatingStaff] = useState(false)
  const [createdCreds, setCreatedCreds] =
    useState<CreatedStaffCredentials | null>(null)
  const [copiedCreds, setCopiedCreds] = useState(false)

  // Users management & password reset alerts
  const [users, setUsers] = useState<Profile[]>([])
  const [resetAlerts, setResetAlerts] = useState<AppNotification[]>([])
  const [isLoadingUsers, setIsLoadingUsers] = useState(true)
  const [userSearch, setUserSearch] = useState('')
  const [userRoleTab, setUserRoleTab] = useState<
    | 'male_student'
    | 'female_student'
    | 'male_teacher'
    | 'female_teacher'
    | 'supervisor'
    | 'admin'
  >('male_student')

  // Password reset & user deletion modal state
  const [resetTargetUser, setResetTargetUser] = useState<Profile | null>(null)
  const [newPasswordInput, setNewPasswordInput] = useState('')
  const [isResettingPassword, setIsResettingPassword] = useState(false)
  const [deleteTargetUser, setDeleteTargetUser] = useState<Profile | null>(null)
  const [isDeletingUser, setIsDeletingUser] = useState(false)
  const [lastResetResult, setLastResetResult] = useState<{
    fullName: string
    phone: string
    password: string
  } | null>(null)

  // Submissions / Data management state
  const [allSubmissions, setAllSubmissions] = useState<Submission[]>([])
  const [isLoadingData, setIsLoadingData] = useState(false)
  const [dataSearch, setDataSearch] = useState('')
  const [deletingSubId, setDeletingSubId] = useState<string | null>(null)
  const [deleteTargetSub, setDeleteTargetSub] = useState<Submission | null>(null)
  const [isCleaningOldAudio, setIsCleaningOldAudio] = useState(false)

  const cleanupTriggeredRef = useRef(false)

  useEffect(() => {
    if (cleanupTriggeredRef.current || !supabase) return
    cleanupTriggeredRef.current = true
    void supabase.rpc('cleanup_expired_audio').then(({ data }) => {
      if (Array.isArray(data) && data.length > 0) {
        void removeRecitationFiles(data as string[])
      }
    })
  }, [])

  const fetchUsersAndAlerts = useCallback(async () => {
    if (!supabase) return
    setIsLoadingUsers(true)
    const [usersRes, alertsRes] = await Promise.all([
      supabase
        .from('profiles')
        .select('*')
        .order('created_at', { ascending: false }),
      supabase
        .from('notifications')
        .select('*')
        .eq('recipient_id', currentUser.id)
        .eq('type', 'password_reset')
        .eq('is_read', false)
        .order('created_at', { ascending: false }),
    ])

    if (!usersRes.error && usersRes.data) {
      setUsers(usersRes.data as Profile[])
    }
    if (!alertsRes.error && alertsRes.data) {
      setResetAlerts(alertsRes.data as AppNotification[])
    }
    setIsLoadingUsers(false)
  }, [currentUser.id])

  useEffect(() => {
    void fetchUsersAndAlerts()
  }, [fetchUsersAndAlerts])

  const fetchAllSubmissions = useCallback(async () => {
    if (!supabase) return
    setIsLoadingData(true)
    const { data, error } = await supabase
      .from('submissions')
      .select(
        '*, student:profiles!student_id(id, full_name, phone, points), lesson:lessons!lesson_id(id, title, level_order, chapter_id)'
      )
      .order('created_at', { ascending: false })

    if (!error && data) {
      setAllSubmissions(data as unknown as Submission[])
    }
    setIsLoadingData(false)
  }, [])

  useEffect(() => {
    if (tab === 'data') {
      void fetchAllSubmissions()
    }
  }, [tab, fetchAllSubmissions])

  const filteredSubmissions = useMemo(() => {
    const q = dataSearch.trim().toLowerCase()
    if (!q) return allSubmissions
    return allSubmissions.filter(
      (s) =>
        (s.student?.full_name ?? '').toLowerCase().includes(q) ||
        (s.student?.phone ?? '').toLowerCase().includes(q) ||
        (s.lesson?.title ?? '').toLowerCase().includes(q)
    )
  }, [allSubmissions, dataSearch])

  const teachers = useMemo(
    () => users.filter((u) => u.role === 'teacher' || u.role === 'admin'),
    [users]
  )

  const roleCounts = useMemo(
    () => ({
      male_student: users.filter(
        (u) => u.role === 'student' && (u.gender ?? 'male') === 'male'
      ).length,
      female_student: users.filter(
        (u) => u.role === 'student' && u.gender === 'female'
      ).length,
      male_teacher: users.filter(
        (u) => u.role === 'teacher' && (u.gender ?? 'male') === 'male'
      ).length,
      female_teacher: users.filter(
        (u) => u.role === 'teacher' && u.gender === 'female'
      ).length,
      supervisor: users.filter((u) => u.role === 'supervisor').length,
      admin: users.filter((u) => u.role === 'admin').length,
    }),
    [users]
  )

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase()
    return users.filter((u) => {
      const g = u.gender ?? 'male'
      if (userRoleTab === 'male_student' && !(u.role === 'student' && g === 'male')) {
        return false
      }
      if (userRoleTab === 'female_student' && !(u.role === 'student' && g === 'female')) {
        return false
      }
      if (userRoleTab === 'male_teacher' && !(u.role === 'teacher' && g === 'male')) {
        return false
      }
      if (userRoleTab === 'female_teacher' && !(u.role === 'teacher' && g === 'female')) {
        return false
      }
      if (userRoleTab === 'supervisor' && u.role !== 'supervisor') return false
      if (userRoleTab === 'admin' && u.role !== 'admin') return false
      if (!q) return true
      return (
        u.full_name.toLowerCase().includes(q) ||
        u.phone.toLowerCase().includes(q)
      )
    })
  }, [users, userSearch, userRoleTab])

  const isStudentTab =
    userRoleTab === 'male_student' || userRoleTab === 'female_student'
  const isTeacherTab =
    userRoleTab === 'male_teacher' || userRoleTab === 'female_teacher'

  const userRoleTabLabels: Record<typeof userRoleTab, string> = {
    male_student: 'الطلاب',
    female_student: 'الطالبات',
    male_teacher: 'المشايخ',
    female_teacher: 'المعلمات',
    supervisor: 'المشرفون / المشرفات',
    admin: 'مديرو المنصة',
  }

  const handleCreateStaff = async (e: FormEvent) => {
    e.preventDefault()

    const phoneCheck = validateArabPhone(staffPhone)
    if (!phoneCheck.valid) {
      showToast(phoneCheck.error ?? 'رقم الموبايل غير صحيح', 'warning')
      return
    }
    if (staffName.trim().length < 3) {
      showToast('يرجى إدخال الاسم بالكامل', 'warning')
      return
    }
    if (staffPassword.length < 6) {
      showToast('كلمة المرور يجب أن لا تقل عن 6 أحرف أو أرقام', 'warning')
      return
    }

    setIsCreatingStaff(true)
    try {
      const secondaryClient = createEphemeralSupabaseClient()
      const internalEmail = phoneToSirajEmail(phoneCheck.normalized)

      const { data, error } = await secondaryClient.auth.signUp({
        email: internalEmail,
        password: staffPassword,
        options: {
          data: {
            full_name: staffName.trim(),
            phone: phoneCheck.normalized,
            gender: staffGender,
          },
        },
      })

      if (error) {
        showToast(`تعذر إنشاء الحساب: ${error.message}`, 'error')
        return
      }

      if (data.user?.id && supabase) {
        const { error: roleErr } = await supabase
          .from('profiles')
          .update({
            role: staffRole,
            gender: staffGender,
            can_manage_curriculum:
              staffRole === 'teacher' ? staffCanManageCurriculum : false,
            full_name: staffName.trim(),
            assigned_teacher_id:
              staffRole === 'supervisor' && assignedTeacherId
                ? assignedTeacherId
                : null,
          })
          .eq('id', data.user.id)

        if (roleErr) {
          showToast(`تم إنشاء الحساب ولكن تعذر ترقية الصلاحية: ${roleErr.message}`, 'warning')
        }
      }

      setCreatedCreds({
        fullName: staffName.trim(),
        phone: phoneCheck.normalized,
        password: staffPassword,
        roleLabel: `${getGenderedRoleLabel(staffRole, staffGender)} (${GENDER_META[staffGender].label})${
          staffRole === 'teacher'
            ? staffCanManageCurriculum
              ? ' — تصحيح + إضافة المنهج'
              : ' — تصحيح فقط'
            : ''
        }`,
      })
      setCopiedCreds(false)
      setStaffName('')
      setStaffPhone('')
      setStaffPassword('')
      setStaffCanManageCurriculum(false)
      setAssignedTeacherId('')
      showToast('تم إنشاء الحساب بنجاح دون تسجيل خروجك', 'success')
      await fetchUsersAndAlerts()
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'حدث خطأ أثناء إنشاء الحساب',
        'error'
      )
    } finally {
      setIsCreatingStaff(false)
    }
  }

  const copyWhatsAppCredentials = async () => {
    if (!createdCreds) return
    const text = `السلام عليكم ${createdCreds.fullName}،\nتم تفعيل حسابكم على منصة *سراج* لتعليم التجويد بصلاحية: *${createdCreds.roleLabel}*\n\n📱 رقم الموبايل: ${createdCreds.phone}\n🔑 كلمة المرور: ${createdCreds.password}\n🌐 رابط المنصة: ${window.location.origin}`
    await navigator.clipboard.writeText(text)
    setCopiedCreds(true)
    showToast('تم نسخ بيانات الدخول جاهزة للإرسال عبر واتساب', 'success')
  }

  const handleRoleChange = async (userId: string, nextRole: UserRole) => {
    if (!supabase) return
    const { error } = await supabase
      .from('profiles')
      .update({ role: nextRole })
      .eq('id', userId)

    if (error) {
      showToast('تعذر تحديث الصلاحية', 'error')
      return
    }
    showToast('تم تحديث صلاحية العضو بنجاح', 'success')
    await fetchUsersAndAlerts()
  }

  const handleGenderChange = async (userId: string, nextGender: UserGender) => {
    if (!supabase) return
    const { error } = await supabase
      .from('profiles')
      .update({ gender: nextGender })
      .eq('id', userId)

    if (error) {
      showToast(`تعذر تحديث النوع: ${error.message}`, 'error')
      return
    }
    showToast(
      `تم تحديث نوع الحساب إلى (${GENDER_META[nextGender].label}) بنجاح`,
      'success'
    )
    await fetchUsersAndAlerts()
  }

  const handleToggleCurriculumPermission = async (user: Profile) => {
    if (!supabase) return
    const nextAllowed = !Boolean(user.can_manage_curriculum)
    const { error } = await supabase
      .from('profiles')
      .update({ can_manage_curriculum: nextAllowed })
      .eq('id', user.id)

    if (error) {
      showToast(`تعذر تحديث صلاحية إضافة المنهج: ${error.message}`, 'error')
      return
    }
    showToast(
      nextAllowed
        ? `تم تفعيل صلاحية إضافة المنهج لـ «${user.full_name}»`
        : `تم اقتصار صلاحية «${user.full_name}» على التصحيح فقط (بدون إضافة منهج)`,
      'success'
    )
    await fetchUsersAndAlerts()
  }

  const handleAssignTeacher = async (userId: string, teacherId: string) => {
    if (!supabase) return
    const { error } = await supabase
      .from('profiles')
      .update({ assigned_teacher_id: teacherId || null })
      .eq('id', userId)

    if (error) {
      showToast('تعذر ربط العضو بالشيخ', 'error')
      return
    }
    showToast('تم تحديث ربط الشيخ بنجاح', 'success')
    await fetchUsersAndAlerts()
  }

  const handleToggleActive = async (user: Profile) => {
    if (!supabase) return
    if (user.id === currentUser.id) {
      showToast('لا يمكنك إيقاف حسابك الشخصي أثناء إدارتك للمنصة', 'warning')
      return
    }

    const { error } = await supabase
      .from('profiles')
      .update({ is_active: !user.is_active })
      .eq('id', user.id)

    if (error) {
      showToast('تعذر تحديث حالة الحساب', 'error')
      return
    }
    showToast(
      !user.is_active ? 'تم تفعيل الحساب' : 'تم إيقاف الحساب بنجاح',
      'success'
    )
    await fetchUsersAndAlerts()
  }

  const handleAdminResetPassword = async (e: FormEvent) => {
    e.preventDefault()
    if (!supabase || !resetTargetUser) return
    if (newPasswordInput.length < 6) {
      showToast('كلمة المرور يجب أن لا تقل عن 6 أحرف أو أرقام', 'warning')
      return
    }

    setIsResettingPassword(true)
    try {
      const { error } = await supabase.rpc('admin_reset_user_password', {
        p_target_user_id: resetTargetUser.id,
        p_new_password: newPasswordInput,
      })

      if (error) {
        showToast(`تعذر تغيير كلمة المرور: ${error.message}`, 'error')
        return
      }

      setLastResetResult({
        fullName: resetTargetUser.full_name,
        phone: resetTargetUser.phone,
        password: newPasswordInput,
      })
      setResetTargetUser(null)
      setNewPasswordInput('')
      showToast('تم تغيير كلمة المرور بنجاح', 'success')
      await fetchUsersAndAlerts()
    } finally {
      setIsResettingPassword(false)
    }
  }

  const copyResetPasswordForWhatsApp = async () => {
    if (!lastResetResult) return
    const text = `السلام عليكم ${lastResetResult.fullName}،\nتم تحديث كلمة المرور الخاصة بحسابكم على منصة *سراج*:\n\n📱 رقم الموبايل: ${lastResetResult.phone}\n🔑 كلمة المرور الجديدة: ${lastResetResult.password}\n🌐 رابط المنصة: ${window.location.origin}`
    await navigator.clipboard.writeText(text)
    showToast('تم نسخ كلمة المرور الجديدة لإرسالها عبر واتساب', 'success')
  }

  const handleConfirmDeleteUser = async () => {
    if (!supabase || !deleteTargetUser) return
    setIsDeletingUser(true)
    try {
      const { data, error } = await supabase.rpc('admin_delete_user', {
        p_target_user_id: deleteTargetUser.id,
      })
      if (error) {
        showToast(`تعذر حذف الحساب: ${error.message}`, 'error')
        return
      }
      if (Array.isArray(data) && data.length > 0) {
        await removeRecitationFiles(data as string[])
      }
      showToast(`تم حذف حساب «${deleteTargetUser.full_name}» وجميع بياناته`, 'info')
      setDeleteTargetUser(null)
      await fetchUsersAndAlerts()
    } finally {
      setIsDeletingUser(false)
    }
  }

  const handleDeleteSubmission = async (submissionId: string) => {
    if (!supabase) return
    setDeletingSubId(submissionId)
    try {
      const { data, error } = await supabase.rpc('admin_delete_submission', {
        p_submission_id: submissionId,
      })
      if (error) {
        showToast(`تعذر حذف التسجيل: ${error.message}`, 'error')
        return
      }
      if (Array.isArray(data) && data.length > 0) {
        await removeRecitationFiles(data as string[])
      }
      showToast('تم حذف التسجيل الصوتي وسجله نهائياً', 'info')
      await fetchAllSubmissions()
    } finally {
      setDeletingSubId(null)
    }
  }

  const handleRunCleanupNow = async () => {
    if (!supabase) return
    setIsCleaningOldAudio(true)
    try {
      const { data, error } = await supabase.rpc('cleanup_expired_audio')
      if (error) {
        showToast(`تعذر تشغيل التنظيف: ${error.message}`, 'error')
        return
      }
      const paths = Array.isArray(data) ? (data as string[]) : []
      if (paths.length > 0) {
        await removeRecitationFiles(paths)
      }
      showToast(
        `تم فحص وتنظيف التسجيلات المنتهية (+١٥ يوماً): ${paths.length} ملف صوتي`,
        'success'
      )
      await fetchAllSubmissions()
    } finally {
      setIsCleaningOldAudio(false)
    }
  }

  return (
    <div className="space-y-6">
      {/* Admin Navigation Pills */}
      <div className="flex flex-wrap items-center gap-2 bg-white p-2 rounded-2xl border border-slate-200 shadow-xs">
        <button
          type="button"
          onClick={() => setTab('staff')}
          className={`inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] rounded-xl text-xs sm:text-sm font-bold transition-colors ${
            tab === 'staff'
              ? 'bg-[#0F5132] text-white'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <UserPlus className="w-4 h-4" />
          إنشاء حساب شيخ أو مشرف
        </button>

        <button
          type="button"
          onClick={() => setTab('users')}
          className={`inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] rounded-xl text-xs sm:text-sm font-bold transition-colors ${
            tab === 'users'
              ? 'bg-[#0F5132] text-white'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <Users className="w-4 h-4" />
          الأعضاء وكلمات السر ({users.length})
          {resetAlerts.length > 0 && (
            <span className="px-1.5 py-0.5 rounded-full bg-rose-600 text-white text-[10px] font-extrabold">
              {resetAlerts.length}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setTab('chapters')}
          className={`inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] rounded-xl text-xs sm:text-sm font-bold transition-colors ${
            tab === 'chapters'
              ? 'bg-[#0F5132] text-white'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <Layers className="w-4 h-4" />
          إدارة الأبواب ({chapters.length})
        </button>

        <button
          type="button"
          onClick={() => setTab('lessons')}
          className={`inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] rounded-xl text-xs sm:text-sm font-bold transition-colors ${
            tab === 'lessons'
              ? 'bg-[#0F5132] text-white'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <BookOpen className="w-4 h-4" />
          إدارة الدروس ({lessons.filter(isEducationalLesson).length})
        </button>

        <button
          type="button"
          onClick={() => setTab('assignments')}
          className={`inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] rounded-xl text-xs sm:text-sm font-bold transition-colors ${
            tab === 'assignments'
              ? 'bg-[#0F5132] text-white'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <Mic className="w-4 h-4 text-[#C6A334]" />
          إدارة الواجبات ({lessons.filter(isAssignmentItem).length})
        </button>

        <button
          type="button"
          onClick={() => setTab('data')}
          className={`inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] rounded-xl text-xs sm:text-sm font-bold transition-colors ${
            tab === 'data'
              ? 'bg-[#0F5132] text-white'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <Database className="w-4 h-4" />
          التسجيلات والبيانات
        </button>

        <button
          type="button"
          onClick={() => setTab('announcements')}
          className={`inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] rounded-xl text-xs sm:text-sm font-bold transition-colors ${
            tab === 'announcements'
              ? 'bg-[#0F5132] text-white'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <Megaphone className="w-4 h-4" />
          الإعلانات والتنويهات
        </button>

        <button
          type="button"
          onClick={() => setTab('platform_alerts')}
          className={`inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] rounded-xl text-xs sm:text-sm font-bold transition-colors ${
            tab === 'platform_alerts'
              ? 'bg-[#0F5132] text-white'
              : 'text-[#0F5132] bg-emerald-50/70 hover:bg-emerald-100 border border-[#D4AF37]/40'
          }`}
        >
          <Sparkles className="w-4 h-4 text-[#C59B27]" />
          تنبيه المنصة الرسمي
        </button>
      </div>

      {/* 1. Create Staff Account */}
      {tab === 'staff' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 bg-white rounded-3xl border border-slate-200 shadow-xs p-5 sm:p-6 space-y-5">
            <div className="flex items-center gap-3 border-b border-slate-100 pb-4">
              <div className="w-10 h-10 rounded-xl bg-emerald-50 text-[#0F5132] flex items-center justify-center">
                <Shield className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-lg font-bold text-[#1E293B]">
                  إنشاء حساب شيخ أو معلمة أو مشرف/ة
                </h2>
                <p className="text-xs text-slate-500">
                  اختر النوع (ذكر للمشايخ / أنثى للمعلمات) ويُنشأ الحساب فوراً مع إمكانية نسخ البيانات لواتساب
                </p>
              </div>
            </div>

            <form onSubmit={(e) => void handleCreateStaff(e)} className="space-y-4">
              {/* Gender Selector for Staff */}
              <div className="space-y-1.5">
                <span className="block text-xs font-bold text-slate-700">
                  نوع الحساب *
                </span>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setStaffGender('male')}
                    className={`py-2.5 px-3 min-h-[44px] rounded-xl border text-xs sm:text-sm font-bold transition-colors cursor-pointer ${
                      staffGender === 'male'
                        ? 'bg-[#35482A] text-[#F6F1E3] border-[#35482A]'
                        : 'bg-[#F6F1E3] text-[#35482A] border-[#EADFC4]'
                    }`}
                  >
                    ذكر (شيخ / مشرف — لتصحيح الطلاب)
                  </button>
                  <button
                    type="button"
                    onClick={() => setStaffGender('female')}
                    className={`py-2.5 px-3 min-h-[44px] rounded-xl border text-xs sm:text-sm font-bold transition-colors cursor-pointer ${
                      staffGender === 'female'
                        ? 'bg-[#35482A] text-[#F6F1E3] border-[#35482A]'
                        : 'bg-[#F6F1E3] text-[#35482A] border-[#EADFC4]'
                    }`}
                  >
                    أنثى (معلمة / مشرفة — لتصحيح الطالبات)
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-slate-700">
                    الاسم بالكامل
                  </label>
                  <input
                    type="text"
                    required
                    value={staffName}
                    onChange={(e) => setStaffName(e.target.value)}
                    placeholder={
                      staffGender === 'female'
                        ? 'مثال: المعلمة أميرة حسن'
                        : 'مثال: الشيخ عبد الرحمن محمود'
                    }
                    className="w-full px-3.5 py-2.5 min-h-[44px] rounded-xl border border-slate-300 focus:border-[#0F5132] outline-none text-sm"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-slate-700">
                    رقم الموبايل
                  </label>
                  <input
                    type="tel"
                    inputMode="tel"
                    required
                    dir="ltr"
                    value={staffPhone}
                    onChange={(e) => setStaffPhone(e.target.value)}
                    placeholder="01098765432"
                    className="w-full px-3.5 py-2.5 min-h-[44px] rounded-xl border border-slate-300 focus:border-[#0F5132] outline-none text-sm text-right"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-slate-700">
                    كلمة المرور
                  </label>
                  <input
                    type="text"
                    required
                    minLength={6}
                    value={staffPassword}
                    onChange={(e) => setStaffPassword(e.target.value)}
                    placeholder="كلمة مرور مبدئية (6 أحرف على الأقل)"
                    className="w-full px-3.5 py-2.5 min-h-[44px] rounded-xl border border-slate-300 focus:border-[#0F5132] outline-none text-sm"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-slate-700">
                    الصلاحية
                  </label>
                  <select
                    value={staffRole}
                    onChange={(e) =>
                      setStaffRole(e.target.value as 'teacher' | 'supervisor')
                    }
                    className="w-full px-3.5 py-2.5 min-h-[44px] rounded-xl border border-slate-300 bg-white focus:border-[#0F5132] outline-none text-sm"
                  >
                    <option value="teacher">
                      {staffGender === 'female' ? 'معلمة / محاضرة' : 'شيخ / محاضر'}
                    </option>
                    <option value="supervisor">
                      {staffGender === 'female'
                        ? 'مشرفة حلقة (مساعدة معلمة)'
                        : 'مشرف حلقة (مساعد شيخ)'}
                    </option>
                  </select>
                </div>
              </div>

              {staffRole === 'teacher' && (
                <label className="flex items-start gap-3 p-3.5 rounded-2xl bg-[#F6F1E3] border border-[#EADFC4] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={staffCanManageCurriculum}
                    onChange={(e) => setStaffCanManageCurriculum(e.target.checked)}
                    className="mt-1 w-5 h-5 accent-[#35482A] rounded cursor-pointer shrink-0"
                  />
                  <span className="space-y-0.5 text-right">
                    <span className="block text-sm font-bold text-[#35482A]">
                      السماح بإضافة وتعديل المنهج (الأبواب والدروس والواجبات)
                    </span>
                    <span className="block text-xs text-[#5E7040]">
                      بشكل افتراضي يكون الحساب مخصصاً للتصحيح واستعراض الأبواب والواجبات فقط؛ فعّل هذا الخيار إذا أردت منحه صلاحية إضافة المنهج.
                    </span>
                  </span>
                </label>
              )}

              {staffRole === 'supervisor' && (
                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-slate-700">
                    ربط المشرف بشيخ محدد (اختياري)
                  </label>
                  <select
                    value={assignedTeacherId}
                    onChange={(e) => setAssignedTeacherId(e.target.value)}
                    className="w-full px-3.5 py-2.5 min-h-[44px] rounded-xl border border-slate-300 bg-white focus:border-[#0F5132] outline-none text-sm"
                  >
                    <option value="">-- بدون تحديد شيخ معين --</option>
                    {teachers.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.full_name} ({getGenderedRoleLabel(t.role, t.gender)})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <button
                type="submit"
                disabled={isCreatingStaff}
                className="inline-flex items-center justify-center gap-2 px-6 py-3 min-h-[46px] rounded-xl bg-[#0F5132] text-white font-bold text-sm hover:bg-[#145A32] disabled:opacity-60 transition-colors"
              >
                {isCreatingStaff ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <UserPlus className="w-4 h-4" />
                )}
                إنشاء الحساب الآن
              </button>
            </form>
          </div>

          <div className="lg:col-span-5 bg-white rounded-3xl border border-[#C59B27]/45 shadow-xs p-5 sm:p-6 flex flex-col justify-between space-y-4">
            <div className="space-y-2">
              <h3 className="font-bold text-base text-[#0F5132]">
                بطاقة تسليم بيانات الدخول
              </h3>
              <p className="text-xs text-slate-500">
                بعد إنشاء حساب الشيخ أو المشرف، ستظهر بياناته هنا لنسخها وإرسالها
                عبر واتساب بضغطة زر.
              </p>
            </div>

            {createdCreds ? (
              <div className="space-y-4">
                <div className="rounded-2xl bg-[#FAF8F5] border border-emerald-200 p-4 space-y-2 text-sm">
                  <p>
                    <strong>الاسم:</strong> {createdCreds.fullName}
                  </p>
                  <p>
                    <strong>الصلاحية:</strong> {createdCreds.roleLabel}
                  </p>
                  <p>
                    <strong>رقم الموبايل:</strong>{' '}
                    <span dir="ltr" className="font-mono font-bold">
                      {createdCreds.phone}
                    </span>
                  </p>
                  <p>
                    <strong>كلمة المرور:</strong>{' '}
                    <span dir="ltr" className="font-mono font-bold">
                      {createdCreds.password}
                    </span>
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => void copyWhatsAppCredentials()}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 min-h-[46px] rounded-xl bg-[#C59B27] text-white font-bold text-sm hover:bg-[#b0891f] transition-colors"
                >
                  {copiedCreds ? (
                    <>
                      <Check className="w-4 h-4" />
                      تم نسخ البيانات بنجاح
                    </>
                  ) : (
                    <>
                      <Copy className="w-4 h-4" />
                      نسخ بيانات الدخول لواتساب
                    </>
                  )}
                </button>
              </div>
            ) : (
              <div className="rounded-2xl bg-[#FAF8F5] border border-dashed border-slate-300 p-6 text-center text-xs text-slate-500">
                لم يتم إنشاء حساب جديد في هذه الجلسة بعد.
              </div>
            )}
          </div>
        </div>
      )}

      {/* 2. Users, Permissions & Password Reset */}
      {tab === 'users' && (
        <div className="space-y-5">
          {resetAlerts.length > 0 && (
            <div className="bg-amber-50 border-2 border-[#C59B27] rounded-3xl p-4 sm:p-5 space-y-3">
              <div className="flex items-center gap-2 text-amber-950 font-bold text-sm sm:text-base">
                <AlertCircle className="w-5 h-5 text-[#C59B27]" />
                <span>طلبات «نسيت كلمة المرور» ({resetAlerts.length})</span>
              </div>

              <div className="space-y-2">
                {resetAlerts.map((alert) => {
                  const matchedUser = users.find(
                    (u) => u.id === alert.related_id || u.phone === alert.related_id
                  )
                  return (
                    <div
                      key={alert.id}
                      className="bg-white rounded-2xl border border-amber-200 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="space-y-0.5">
                        <p className="text-xs sm:text-sm font-semibold text-[#1E293B]">
                          {alert.message}
                        </p>
                        <p className="text-[11px] text-slate-400">
                          {formatArabicDate(alert.created_at)}
                        </p>
                      </div>

                      {matchedUser && (
                        <button
                          type="button"
                          onClick={() => {
                            setResetTargetUser(matchedUser)
                            setNewPasswordInput('')
                          }}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] rounded-xl bg-[#0F5132] text-white text-xs font-bold hover:bg-[#145A32] shrink-0"
                        >
                          <KeyRound className="w-3.5 h-3.5" />
                          تعيين كلمة مرور جديدة
                        </button>
                      )}
                    </div>
                  )
                })}
              </div>
            </div>
          )}

          {lastResetResult && (
            <div className="bg-emerald-50 border border-emerald-300 rounded-2xl p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
              <div className="text-xs sm:text-sm text-[#0F5132]">
                تم تغيير كلمة المرور للمستخدم{' '}
                <strong>{lastResetResult.fullName}</strong> (
                <span dir="ltr" className="font-mono font-bold">
                  {lastResetResult.password}
                </span>
                ) بنجاح.
              </div>
              <button
                type="button"
                onClick={() => void copyResetPasswordForWhatsApp()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] rounded-xl bg-[#0F5132] text-white text-xs font-bold hover:bg-[#145A32] shrink-0"
              >
                <Copy className="w-3.5 h-3.5" />
                نسخ لواتساب
              </button>
            </div>
          )}

          <div className="bg-white rounded-3xl border border-slate-200 shadow-xs p-5 sm:p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <h2 className="text-lg font-bold text-[#1E293B]">
                إدارة الأعضاء والصلاحيات وتغيير كلمات المرور
              </h2>

              <div className="relative w-full sm:w-72">
                <Search className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  placeholder="ابحث بالاسم أو رقم الموبايل..."
                  className="w-full pr-10 pl-4 py-2.5 min-h-[44px] rounded-xl border border-slate-300 focus:border-[#0F5132] outline-none text-sm"
                />
              </div>
            </div>

            {/* Separate Role & Gender Tabs: Male Students / Female Students / Sheikhs / Female Teachers / Supervisors / Admins */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 bg-[#F6F1E3] p-2 rounded-[20px] border border-[#EADFC4]">
              {(
                [
                  {
                    role: 'male_student' as const,
                    label: 'الطلاب',
                    count: roleCounts.male_student,
                  },
                  {
                    role: 'female_student' as const,
                    label: 'الطالبات',
                    count: roleCounts.female_student,
                  },
                  {
                    role: 'male_teacher' as const,
                    label: 'المشايخ',
                    count: roleCounts.male_teacher,
                  },
                  {
                    role: 'female_teacher' as const,
                    label: 'المعلمات',
                    count: roleCounts.female_teacher,
                  },
                  {
                    role: 'supervisor' as const,
                    label: 'المشرفون',
                    count: roleCounts.supervisor,
                  },
                  {
                    role: 'admin' as const,
                    label: 'مديرو المنصة',
                    count: roleCounts.admin,
                  },
                ]
              ).map((item) => {
                const active = userRoleTab === item.role
                return (
                  <button
                    key={item.role}
                    type="button"
                    onClick={() => setUserRoleTab(item.role)}
                    className={`flex items-center justify-between gap-1.5 px-3 py-2.5 min-h-[44px] rounded-[16px] text-xs sm:text-[13px] font-bold transition-all cursor-pointer ${
                      active
                        ? 'bg-[#35482A] text-[#F6F1E3] shadow-xs'
                        : 'bg-[#FFFDF6] text-[#35482A] border border-[#EADFC4] hover:border-[#9AA77C]'
                    }`}
                  >
                    <span className="truncate">{item.label}</span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-xs font-extrabold font-mono shrink-0 ${
                        active
                          ? 'bg-[#F2BE82] text-[#35482A]'
                          : 'bg-[#F6F1E3] text-[#5E7040]'
                      }`}
                    >
                      {item.count}
                    </span>
                  </button>
                )
              })}
            </div>

            {isLoadingUsers ? (
              <div className="space-y-3">
                {[1, 2, 3].map((n) => (
                  <div key={n} className="h-16 rounded-2xl bg-slate-100 animate-pulse" />
                ))}
              </div>
            ) : filteredUsers.length === 0 ? (
              <p className="text-center py-8 text-sm text-[#5E7040] bg-[#F6F1E3] rounded-2xl">
                لا يوجد أعضاء في قسم «{userRoleTabLabels[userRoleTab]}» حالياً.
              </p>
            ) : (
              <>
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-right border-collapse min-w-[740px]">
                    <thead>
                      <tr className="border-b border-slate-200 text-xs text-slate-500">
                        <th className="py-3 px-3 font-bold">الاسم</th>
                        <th className="py-3 px-3 font-bold">النوع</th>
                        <th className="py-3 px-3 font-bold">رقم الموبايل</th>
                        {isStudentTab && (
                          <th className="py-3 px-3 font-bold">النقاط</th>
                        )}
                        <th className="py-3 px-3 font-bold">الصلاحية</th>
                        {isTeacherTab && (
                          <th className="py-3 px-3 font-bold">إضافة المنهج</th>
                        )}
                        {(isStudentTab ||
                          userRoleTab === 'supervisor') && (
                          <th className="py-3 px-3 font-bold">
                            {userRoleTab === 'female_student'
                              ? 'المعلمة المرتبطة'
                              : 'الشيخ المرتبط'}
                          </th>
                        )}
                        <th className="py-3 px-3 font-bold">كلمة السر</th>
                        <th className="py-3 px-3 font-bold">الحالة</th>
                        <th className="py-3 px-3 font-bold">حذف</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-sm">
                      {filteredUsers.map((u) => (
                        <tr key={u.id} className="hover:bg-[#FAF8F5]/70">
                          <td className="py-3 px-3 font-bold text-[#1E293B]">
                            {u.full_name}
                          </td>
                          <td className="py-3 px-3">
                            <select
                              value={u.gender ?? 'male'}
                              aria-label={`نوع ${u.full_name}`}
                              onChange={(e) =>
                                void handleGenderChange(
                                  u.id,
                                  e.target.value as UserGender
                                )
                              }
                              className={`px-2.5 py-1.5 min-h-[38px] rounded-xl border text-xs font-bold cursor-pointer ${
                                GENDER_META[u.gender ?? 'male'].badgeClass
                              }`}
                            >
                              <option value="male">ذكر</option>
                              <option value="female">أنثى</option>
                            </select>
                          </td>
                          <td className="py-3 px-3 font-mono text-xs text-slate-600">
                            <span dir="ltr">{u.phone}</span>
                          </td>
                          {isStudentTab && (
                            <td className="py-3 px-3 font-bold text-[#35482A]">
                              {u.points}
                            </td>
                          )}
                          <td className="py-3 px-3">
                            <select
                              value={u.role}
                              disabled={u.id === currentUser.id}
                              aria-label={`صلاحية ${u.full_name}`}
                              onChange={(e) =>
                                void handleRoleChange(u.id, e.target.value as UserRole)
                              }
                              className="px-2.5 py-1.5 min-h-[40px] rounded-xl border border-slate-300 bg-white text-xs font-bold disabled:opacity-60"
                            >
                              <option value="student">
                                {u.gender === 'female' ? 'طالبة' : 'طالب'}
                              </option>
                              <option value="supervisor">
                                {u.gender === 'female' ? 'مشرفة حلقة' : 'مشرف حلقة'}
                              </option>
                              <option value="teacher">
                                {u.gender === 'female' ? 'معلمة / محاضرة' : 'شيخ / محاضر'}
                              </option>
                              <option value="admin">مدير المنصة</option>
                            </select>
                          </td>
                          {isTeacherTab && (
                            <td className="py-3 px-3">
                              <button
                                type="button"
                                onClick={() => void handleToggleCurriculumPermission(u)}
                                className={`inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[38px] rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                                  u.can_manage_curriculum
                                    ? 'bg-[#35482A] text-[#F6F1E3] border-[#35482A] hover:opacity-90'
                                    : 'bg-[#F6F1E3] text-[#5E7040] border-[#EADFC4] hover:border-[#9AA77C]'
                                }`}
                                title="اضغط للتبديل بين السماح بإضافة المنهج أو الاقتصار على التصحيح"
                              >
                                <Layers className="w-3.5 h-3.5 shrink-0" />
                                {u.can_manage_curriculum ? 'مسموح (إضافة + تصحيح)' : 'تصحيح فقط'}
                              </button>
                            </td>
                          )}
                          {(isStudentTab ||
                            userRoleTab === 'supervisor') && (
                            <td className="py-3 px-3">
                              <select
                                value={u.assigned_teacher_id ?? ''}
                                aria-label={`الشيخ المرتبط لـ ${u.full_name}`}
                                onChange={(e) =>
                                  void handleAssignTeacher(u.id, e.target.value)
                                }
                                className="px-2.5 py-1.5 min-h-[40px] rounded-xl border border-slate-300 bg-white text-xs max-w-[170px]"
                              >
                                <option value="">عام</option>
                                {teachers.map((t) => (
                                  <option key={t.id} value={t.id}>
                                    {t.full_name}
                                  </option>
                                ))}
                              </select>
                            </td>
                          )}
                          <td className="py-3 px-3">
                            <button
                              type="button"
                              onClick={() => {
                                setResetTargetUser(u)
                                setNewPasswordInput('')
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 min-h-[38px] rounded-xl bg-amber-50 border border-amber-200 text-amber-900 hover:bg-amber-100 text-xs font-bold cursor-pointer"
                            >
                              <KeyRound className="w-3.5 h-3.5" />
                              تغيير
                            </button>
                          </td>
                          <td className="py-3 px-3">
                            <button
                              type="button"
                              disabled={u.id === currentUser.id}
                              onClick={() => void handleToggleActive(u)}
                              className={`px-3 py-1.5 min-h-[38px] rounded-xl text-xs font-bold border transition-colors disabled:opacity-50 cursor-pointer ${
                                u.is_active
                                  ? 'bg-emerald-50 text-[#0F5132] border-emerald-200 hover:bg-emerald-100'
                                  : 'bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100'
                              }`}
                            >
                              {u.is_active ? 'نشط (إيقاف)' : 'موقوف (تفعيل)'}
                            </button>
                          </td>
                          <td className="py-3 px-3">
                            <button
                              type="button"
                              disabled={u.id === currentUser.id}
                              onClick={() => setDeleteTargetUser(u)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 min-h-[38px] rounded-xl bg-rose-50 border border-rose-200 text-rose-700 hover:bg-rose-100 text-xs font-bold disabled:opacity-40 cursor-pointer"
                              title="حذف الحساب نهائياً"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              حذف
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Mobile Cards for Users */}
                <div className="md:hidden space-y-3">
                  {filteredUsers.map((u) => (
                    <article
                      key={u.id}
                      className="rounded-2xl border border-[#E5E2D9] bg-[#F8F7F3]/70 p-4 space-y-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <h3 className="font-bold text-base text-[#202B24]">
                            {u.full_name}
                          </h3>
                          <p dir="ltr" className="text-xs font-mono text-[#526058] text-right">
                            {u.phone}
                          </p>
                        </div>
                        {isStudentTab && (
                          <span className="px-2.5 py-1 rounded-full bg-[#F6F1E3] border border-[#EADFC4] text-[#35482A] text-xs font-bold">
                            {u.points} نقطة
                          </span>
                        )}
                      </div>

                      <div className="grid grid-cols-1 gap-2">
                        <div className="grid grid-cols-2 gap-2">
                          <select
                            value={u.gender ?? 'male'}
                            aria-label={`نوع ${u.full_name}`}
                            onChange={(e) =>
                              void handleGenderChange(
                                u.id,
                                e.target.value as UserGender
                              )
                            }
                            className={`w-full px-3 py-2.5 min-h-[44px] rounded-xl border text-sm font-bold ${
                              GENDER_META[u.gender ?? 'male'].badgeClass
                            }`}
                          >
                            <option value="male">ذكر</option>
                            <option value="female">أنثى</option>
                          </select>

                          <select
                            value={u.role}
                            disabled={u.id === currentUser.id}
                            aria-label={`صلاحية ${u.full_name}`}
                            onChange={(e) =>
                              void handleRoleChange(u.id, e.target.value as UserRole)
                            }
                            className="w-full px-3 py-2.5 min-h-[44px] rounded-xl border border-slate-300 bg-white text-sm font-bold disabled:opacity-60"
                          >
                            <option value="student">
                              {u.gender === 'female' ? 'طالبة' : 'طالب'}
                            </option>
                            <option value="supervisor">
                              {u.gender === 'female' ? 'مشرفة حلقة' : 'مشرف حلقة'}
                            </option>
                            <option value="teacher">
                              {u.gender === 'female' ? 'معلمة / محاضرة' : 'شيخ / محاضر'}
                            </option>
                            <option value="admin">مدير المنصة</option>
                          </select>
                        </div>

                        {isTeacherTab && (
                          <button
                            type="button"
                            onClick={() => void handleToggleCurriculumPermission(u)}
                            className={`w-full inline-flex items-center justify-between gap-2 px-3.5 py-2.5 min-h-[44px] rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                              u.can_manage_curriculum
                                ? 'bg-[#35482A] text-[#F6F1E3] border-[#35482A]'
                                : 'bg-[#F6F1E3] text-[#35482A] border-[#EADFC4]'
                            }`}
                          >
                            <span className="inline-flex items-center gap-1.5">
                              <Layers className="w-4 h-4 shrink-0" />
                              صلاحية إضافة المنهج
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded-full text-[11px] font-extrabold ${
                                u.can_manage_curriculum
                                  ? 'bg-[#F2BE82] text-[#35482A]'
                                  : 'bg-[#EADFC4] text-[#5A2A12]'
                              }`}
                            >
                              {u.can_manage_curriculum ? 'مسموح' : 'تصحيح فقط'}
                            </span>
                          </button>
                        )}

                        {(isStudentTab ||
                          userRoleTab === 'supervisor') && (
                          <select
                            value={u.assigned_teacher_id ?? ''}
                            aria-label={`الشيخ المرتبط لـ ${u.full_name}`}
                            onChange={(e) =>
                              void handleAssignTeacher(u.id, e.target.value)
                            }
                            className="w-full px-3 py-2.5 min-h-[44px] rounded-xl border border-slate-300 bg-white text-sm"
                          >
                            <option value="">بدون شيخ محدد (عام)</option>
                            {teachers.map((t) => (
                              <option key={t.id} value={t.id}>
                                الشيخ: {t.full_name}
                              </option>
                            ))}
                          </select>
                        )}
                      </div>

                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setResetTargetUser(u)
                            setNewPasswordInput('')
                          }}
                          className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 min-h-[42px] rounded-xl bg-amber-50 border border-amber-200 text-amber-950 text-xs font-bold"
                        >
                          <KeyRound className="w-3.5 h-3.5" />
                          تغيير كلمة السر
                        </button>
                        <button
                          type="button"
                          disabled={u.id === currentUser.id}
                          onClick={() => void handleToggleActive(u)}
                          className={`flex-1 px-3 py-2 min-h-[42px] rounded-xl text-xs font-bold border disabled:opacity-50 ${
                            u.is_active
                              ? 'bg-emerald-50 text-[#145B36] border-emerald-200'
                              : 'bg-rose-50 text-rose-700 border-rose-200'
                          }`}
                        >
                          {u.is_active ? 'نشط (إيقاف)' : 'موقوف (تفعيل)'}
                        </button>
                        <button
                          type="button"
                          disabled={u.id === currentUser.id}
                          onClick={() => setDeleteTargetUser(u)}
                          className="inline-flex items-center justify-center gap-1 px-3 py-2 min-h-[42px] rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold disabled:opacity-40"
                          aria-label={`حذف حساب ${u.full_name}`}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </article>
                  ))}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* 3, 4 & 4B. Chapters, Lessons & Assignments Manager (Shared with Sheikh) */}
      {(tab === 'chapters' || tab === 'lessons' || tab === 'assignments') && (
        <CurriculumManager
          key={tab}
          chapters={chapters}
          lessons={lessons}
          initialMode={tab}
          onChaptersUpdated={onChaptersUpdated}
          onLessonsUpdated={onLessonsUpdated}
        />
      )}

      {/* 5. Submissions & Data Manager */}
      {tab === 'data' && (
        <div className="bg-white rounded-3xl border border-slate-200 shadow-xs p-5 sm:p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
            <div>
              <h2 className="text-lg font-bold text-[#1E293B]">
                إدارة التسجيلات والبيانات ({allSubmissions.length})
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                يمكنك حذف أي تسجيل صوتي مع بياناته أو تشغيل تنظيف التسجيلات القديمة
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={isCleaningOldAudio}
                onClick={() => void handleRunCleanupNow()}
                className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[42px] rounded-xl bg-amber-50 border border-[#C59B27]/60 text-[#8B6914] text-xs font-bold hover:bg-amber-100 disabled:opacity-60"
              >
                {isCleaningOldAudio ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Sparkles className="w-4 h-4" />
                )}
                تنظيف التسجيلات (+١٥ يوم)
              </button>
            </div>
          </div>

          <div className="relative w-full sm:w-80">
            <Search className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={dataSearch}
              onChange={(e) => setDataSearch(e.target.value)}
              placeholder="ابحث باسم الطالب أو رقم الموبايل أو الدرس..."
              className="w-full pr-10 pl-4 py-2.5 min-h-[44px] rounded-xl border border-slate-300 focus:border-[#0F5132] outline-none text-sm"
            />
          </div>

          {isLoadingData ? (
            <div className="space-y-3">
              {[1, 2, 3].map((n) => (
                <div key={n} className="h-16 rounded-2xl bg-slate-100 animate-pulse" />
              ))}
            </div>
          ) : filteredSubmissions.length === 0 ? (
            <p className="text-center py-8 text-sm text-slate-500">
              لا توجد تسجيلات مطابقة.
            </p>
          ) : (
            <>
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-right border-collapse min-w-[740px]">
                  <thead>
                    <tr className="border-b border-slate-200 text-xs text-slate-500">
                      <th className="py-3 px-3 font-bold">الطالب</th>
                      <th className="py-3 px-3 font-bold">الدرس</th>
                      <th className="py-3 px-3 font-bold">المدة</th>
                      <th className="py-3 px-3 font-bold">الحالة</th>
                      <th className="py-3 px-3 font-bold">التاريخ</th>
                      <th className="py-3 px-3 font-bold">إجراء</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {filteredSubmissions.map((sub) => {
                      const meta = STATUS_META[sub.status]
                      return (
                        <tr key={sub.id} className="hover:bg-[#FAF8F5]/70">
                          <td className="py-3 px-3">
                            <div className="font-bold text-[#1E293B]">
                              {sub.student?.full_name || 'طالب'}
                            </div>
                            <div className="text-xs text-slate-500" dir="ltr">
                              {sub.student?.phone}
                            </div>
                          </td>
                          <td className="py-3 px-3 text-xs font-semibold text-slate-700 max-w-[220px] truncate">
                            {sub.lesson?.title || 'درس'}
                          </td>
                          <td className="py-3 px-3 font-mono text-xs text-slate-600">
                            {formatDuration(sub.duration_seconds)}
                          </td>
                          <td className="py-3 px-3">
                            <span
                              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold border ${meta.badgeClass}`}
                            >
                              {meta.label}
                            </span>
                          </td>
                          <td className="py-3 px-3 text-xs text-slate-500">
                            {formatArabicDate(sub.created_at)}
                          </td>
                          <td className="py-3 px-3">
                            <button
                              type="button"
                              disabled={deletingSubId === sub.id}
                              onClick={() => setDeleteTargetSub(sub)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[38px] rounded-xl bg-rose-50 border border-rose-200 text-rose-700 hover:bg-rose-100 text-xs font-bold disabled:opacity-50 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              حذف التسجيل
                            </button>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile Cards for Submissions */}
              <div className="md:hidden space-y-3">
                {filteredSubmissions.map((sub) => {
                  const meta = STATUS_META[sub.status]
                  return (
                    <article
                      key={sub.id}
                      className="rounded-2xl border border-[#E5E2D9] bg-[#F8F7F3]/70 p-4 space-y-2.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <h3 className="font-bold text-base text-[#202B24]">
                            {sub.student?.full_name || 'طالب'}
                          </h3>
                          <p className="text-xs text-[#526058]">
                            {sub.lesson?.title || 'درس'} •{' '}
                            {formatDuration(sub.duration_seconds)}
                          </p>
                        </div>
                        <span
                          className={`inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-bold border shrink-0 ${meta.badgeClass}`}
                        >
                          {meta.label}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2 pt-1">
                        <span className="text-xs text-[#526058]">
                          {formatArabicDate(sub.created_at)}
                        </span>
                        <button
                          type="button"
                          disabled={deletingSubId === sub.id}
                          onClick={() => setDeleteTargetSub(sub)}
                          className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold disabled:opacity-50"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          حذف
                        </button>
                      </div>
                    </article>
                  )
                })}
              </div>
            </>
          )}
        </div>
      )}

      {/* 6. Announcements Manager */}
      {tab === 'announcements' && (
        <AnnouncementsManager
          currentUser={currentUser}
          onChanged={onAnnouncementChanged}
        />
      )}

      {/* 7. Official Platform Alert Manager (Admin-Only) */}
      {tab === 'platform_alerts' && (
        <PlatformAlertsManager onChanged={onPlatformAlertChanged} />
      )}

      {/* Confirm Delete Submission Dialog */}
      <ConfirmDialog
        isOpen={Boolean(deleteTargetSub)}
        title="تأكيد حذف التسجيل الصوتي"
        description={`هل أنت متأكد من حذف تسجيل الطالب «${deleteTargetSub?.student?.full_name ?? ''}» لدرس «${deleteTargetSub?.lesson?.title ?? ''}» نهائياً؟ (الدرجات الدائمة في سجل الدرجات تبقى محفوظة).`}
        confirmLabel="نعم، احذف التسجيل"
        cancelLabel="إلغاء"
        variant="danger"
        isLoading={Boolean(deleteTargetSub && deletingSubId === deleteTargetSub.id)}
        onConfirm={() => {
          if (deleteTargetSub) {
            void handleDeleteSubmission(deleteTargetSub.id).then(() =>
              setDeleteTargetSub(null)
            )
          }
        }}
        onCancel={() => setDeleteTargetSub(null)}
      />

      {/* Modal: Confirm Delete User Account */}
      {deleteTargetUser && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="تأكيد حذف الحساب نهائياً"
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-rose-200 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2 text-rose-700 font-bold">
                <Trash2 className="w-5 h-5" />
                <span>تأكيد حذف الحساب نهائياً</span>
              </div>
              <button
                type="button"
                onClick={() => setDeleteTargetUser(null)}
                className="p-2 rounded-xl hover:bg-slate-100 text-slate-500"
                aria-label="إغلاق"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-sm text-slate-700 leading-relaxed">
              هل أنت متأكد من حذف حساب{' '}
              <strong>«{deleteTargetUser.full_name}»</strong> (
              <span dir="ltr" className="font-mono font-bold">
                {deleteTargetUser.phone}
              </span>
              )؟ سيتم حذف الحساب وجميع تسجيلاته الصوتية وبياناته نهائياً ولا يمكن
              التراجع عن ذلك.
            </p>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDeleteTargetUser(null)}
                className="px-4 py-2.5 min-h-[44px] rounded-xl border border-slate-300 text-slate-700 text-sm font-bold"
              >
                إلغاء
              </button>
              <button
                type="button"
                disabled={isDeletingUser}
                onClick={() => void handleConfirmDeleteUser()}
                className="inline-flex items-center gap-2 px-5 py-2.5 min-h-[44px] rounded-xl bg-rose-700 text-white text-sm font-bold hover:bg-rose-800 disabled:opacity-60"
              >
                {isDeletingUser && <Loader2 className="w-4 h-4 animate-spin" />}
                نعم، احذف الحساب نهائياً
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Reset User Password */}
      {resetTargetUser && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="تغيير كلمة المرور"
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-[#C59B27]/40 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2 text-[#0F5132] font-bold">
                <KeyRound className="w-5 h-5 text-[#C59B27]" />
                <span>تغيير كلمة المرور</span>
              </div>
              <button
                type="button"
                onClick={() => setResetTargetUser(null)}
                className="p-2 rounded-xl hover:bg-slate-100 text-slate-500"
                aria-label="إغلاق"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="rounded-2xl bg-[#FAF8F5] p-3.5 text-xs sm:text-sm space-y-1 border border-slate-200">
              <p>
                <strong>العضو:</strong> {resetTargetUser.full_name}
              </p>
              <p>
                <strong>رقم الموبايل:</strong>{' '}
                <span dir="ltr" className="font-mono font-bold">
                  {resetTargetUser.phone}
                </span>
              </p>
            </div>

            <form
              onSubmit={(e) => void handleAdminResetPassword(e)}
              className="space-y-4"
            >
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-slate-700">
                    كلمة المرور الجديدة
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      setNewPasswordInput(
                        String(Math.floor(100000 + Math.random() * 900000))
                      )
                    }
                    className="text-xs font-bold text-[#0F5132] hover:underline"
                  >
                    توليد رقم تلقائي
                  </button>
                </div>
                <input
                  type="text"
                  required
                  minLength={6}
                  value={newPasswordInput}
                  onChange={(e) => setNewPasswordInput(e.target.value)}
                  placeholder="6 أحرف أو أرقام على الأقل"
                  className="w-full px-4 py-3 min-h-[46px] rounded-xl border border-slate-300 focus:border-[#0F5132] outline-none text-sm font-mono"
                />
              </div>

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setResetTargetUser(null)}
                  className="px-4 py-2.5 min-h-[44px] rounded-xl border border-slate-300 text-slate-700 text-sm font-bold"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={isResettingPassword}
                  className="inline-flex items-center gap-2 px-5 py-2.5 min-h-[44px] rounded-xl bg-[#0F5132] text-white text-sm font-bold hover:bg-[#145A32] disabled:opacity-60"
                >
                  {isResettingPassword && (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  )}
                  حفظ كلمة المرور
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
