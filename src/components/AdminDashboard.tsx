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
  Edit3,
  KeyRound,
  Layers,
  Loader2,
  Megaphone,
  Plus,
  Search,
  Shield,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react'
import { createEphemeralSupabaseClient, supabase } from '../lib/supabase'
import type {
  AppNotification,
  Chapter,
  Lesson,
  Profile,
  UserRole,
} from '../types/database'
import { formatArabicDate, ROLE_META } from '../utils/formatters'
import { phoneToSirajEmail, validateArabPhone } from '../utils/phoneAuth'
import { AnnouncementsManager } from './AnnouncementsManager'
import { useToast } from './ToastProvider'

interface AdminDashboardProps {
  currentUser: Profile
  chapters: Chapter[]
  lessons: Lesson[]
  initialTab?: 'staff' | 'users' | 'chapters' | 'lessons' | 'announcements'
  onChaptersUpdated: () => Promise<void>
  onLessonsUpdated: () => Promise<void>
  onAnnouncementChanged: () => void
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
}: AdminDashboardProps) {
  const { showToast } = useToast()
  const [tab, setTab] = useState<
    'staff' | 'users' | 'chapters' | 'lessons' | 'announcements'
  >(initialTab)

  useEffect(() => {
    setTab(initialTab)
  }, [initialTab])

  // Staff creation form
  const [staffName, setStaffName] = useState('')
  const [staffPhone, setStaffPhone] = useState('')
  const [staffPassword, setStaffPassword] = useState('')
  const [staffRole, setStaffRole] = useState<'teacher' | 'supervisor'>('teacher')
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

  // Password reset modal state
  const [resetTargetUser, setResetTargetUser] = useState<Profile | null>(null)
  const [newPasswordInput, setNewPasswordInput] = useState('')
  const [isResettingPassword, setIsResettingPassword] = useState(false)
  const [lastResetResult, setLastResetResult] = useState<{
    fullName: string
    phone: string
    password: string
  } | null>(null)

  // Chapters management
  const [editingChapterId, setEditingChapterId] = useState<string | null>(null)
  const [chapterOrder, setChapterOrder] = useState(chapters.length + 1)
  const [chapterTitle, setChapterTitle] = useState('')
  const [chapterDesc, setChapterDesc] = useState('')
  const [chapterThumb, setChapterThumb] = useState('')
  const [isSavingChapter, setIsSavingChapter] = useState(false)

  // Lessons management
  const [editingLessonId, setEditingLessonId] = useState<string | null>(null)
  const [lessonChapterId, setLessonChapterId] = useState(chapters[0]?.id ?? '')
  const [lessonOrder, setLessonOrder] = useState(lessons.length + 1)
  const [lessonTitle, setLessonTitle] = useState('')
  const [lessonDesc, setLessonDesc] = useState('')
  const [lessonVideo, setLessonVideo] = useState('')
  const [lessonThumb, setLessonThumb] = useState('')
  const [lessonQuran, setLessonQuran] = useState('')
  const [lessonRules, setLessonRules] = useState('')
  const [isSavingLesson, setIsSavingLesson] = useState(false)

  const cleanupTriggeredRef = useRef(false)

  useEffect(() => {
    if (cleanupTriggeredRef.current || !supabase) return
    cleanupTriggeredRef.current = true
    void supabase.rpc('cleanup_expired_audio').then(() => {
      // Silent background lifecycle cleanup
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

  const teachers = useMemo(
    () => users.filter((u) => u.role === 'teacher' || u.role === 'admin'),
    [users]
  )

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase()
    if (!q) return users
    return users.filter(
      (u) =>
        u.full_name.toLowerCase().includes(q) ||
        u.phone.toLowerCase().includes(q)
    )
  }, [users, userSearch])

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
            role: staffRole,
            assigned_teacher_id:
              staffRole === 'supervisor' && assignedTeacherId
                ? assignedTeacherId
                : null,
          },
        },
      })

      if (error) {
        showToast(`تعذر إنشاء الحساب: ${error.message}`, 'error')
        return
      }

      if (data.user?.id && supabase) {
        await supabase
          .from('profiles')
          .update({
            role: staffRole,
            full_name: staffName.trim(),
            assigned_teacher_id:
              staffRole === 'supervisor' && assignedTeacherId
                ? assignedTeacherId
                : null,
          })
          .eq('id', data.user.id)
      }

      setCreatedCreds({
        fullName: staffName.trim(),
        phone: phoneCheck.normalized,
        password: staffPassword,
        roleLabel: ROLE_META[staffRole].label,
      })
      setCopiedCreds(false)
      setStaffName('')
      setStaffPhone('')
      setStaffPassword('')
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

  // Chapters CRUD
  const resetChapterForm = () => {
    setEditingChapterId(null)
    setChapterOrder(chapters.length + 1)
    setChapterTitle('')
    setChapterDesc('')
    setChapterThumb('')
  }

  const startEditChapter = (ch: Chapter) => {
    setEditingChapterId(ch.id)
    setChapterOrder(ch.sort_order)
    setChapterTitle(ch.title)
    setChapterDesc(ch.description)
    setChapterThumb(ch.thumbnail_url ?? '')
  }

  const handleSaveChapter = async (e: FormEvent) => {
    e.preventDefault()
    if (!supabase) return
    if (!chapterTitle.trim()) {
      showToast('يرجى إدخال اسم الباب', 'warning')
      return
    }

    setIsSavingChapter(true)
    try {
      const payload = {
        sort_order: Number(chapterOrder) || 1,
        title: chapterTitle.trim(),
        description: chapterDesc.trim(),
        thumbnail_url: chapterThumb.trim() || null,
      }

      if (editingChapterId) {
        const { error } = await supabase
          .from('chapters')
          .update(payload)
          .eq('id', editingChapterId)
        if (error) {
          showToast(`تعذر تعديل الباب: ${error.message}`, 'error')
          return
        }
        showToast('تم تحديث الباب بنجاح', 'success')
      } else {
        const { error } = await supabase.from('chapters').insert(payload)
        if (error) {
          showToast(`تعذر إضافة الباب: ${error.message}`, 'error')
          return
        }
        showToast('تمت إضافة الباب الجديد بنجاح', 'success')
      }

      resetChapterForm()
      await onChaptersUpdated()
    } finally {
      setIsSavingChapter(false)
    }
  }

  const handleDeleteChapter = async (chapterId: string) => {
    if (!supabase) return
    const { error } = await supabase.from('chapters').delete().eq('id', chapterId)
    if (error) {
      showToast(`تعذر حذف الباب: ${error.message}`, 'error')
      return
    }
    showToast('تم حذف الباب', 'info')
    if (editingChapterId === chapterId) resetChapterForm()
    await onChaptersUpdated()
    await onLessonsUpdated()
  }

  // Lessons CRUD
  const resetLessonForm = () => {
    setEditingLessonId(null)
    setLessonChapterId(chapters[0]?.id ?? '')
    setLessonOrder(lessons.length + 1)
    setLessonTitle('')
    setLessonDesc('')
    setLessonVideo('')
    setLessonThumb('')
    setLessonQuran('')
    setLessonRules('')
  }

  const startEditLesson = (lesson: Lesson) => {
    setEditingLessonId(lesson.id)
    setLessonChapterId(lesson.chapter_id ?? chapters[0]?.id ?? '')
    setLessonOrder(lesson.level_order)
    setLessonTitle(lesson.title)
    setLessonDesc(lesson.description)
    setLessonVideo(lesson.video_url ?? '')
    setLessonThumb(lesson.thumbnail_url ?? '')
    setLessonQuran(lesson.quran_text)
    setLessonRules(lesson.tajweed_rules_summary)
  }

  const handleSaveLesson = async (e: FormEvent) => {
    e.preventDefault()
    if (!supabase) return
    if (!lessonTitle.trim() || !lessonQuran.trim()) {
      showToast('يرجى إدخال عنوان الدرس والآيات القرآنية', 'warning')
      return
    }

    setIsSavingLesson(true)
    try {
      const payload = {
        chapter_id: lessonChapterId || null,
        level_order: Number(lessonOrder) || 1,
        title: lessonTitle.trim(),
        description: lessonDesc.trim(),
        video_url: lessonVideo.trim() || null,
        thumbnail_url: lessonThumb.trim() || null,
        quran_text: lessonQuran.trim(),
        tajweed_rules_summary: lessonRules.trim(),
      }

      if (editingLessonId) {
        const { error } = await supabase
          .from('lessons')
          .update(payload)
          .eq('id', editingLessonId)
        if (error) {
          showToast(`تعذر تعديل الدرس: ${error.message}`, 'error')
          return
        }
        showToast('تم تحديث الدرس بنجاح', 'success')
      } else {
        const { error } = await supabase.from('lessons').insert(payload)
        if (error) {
          showToast(`تعذر إضافة الدرس: ${error.message}`, 'error')
          return
        }
        showToast(
          'تمت إضافة الدرس الجديد وإرسال إشعار لجميع المشتركين في الباب',
          'success'
        )
      }

      resetLessonForm()
      await onLessonsUpdated()
    } finally {
      setIsSavingLesson(false)
    }
  }

  const handleDeleteLesson = async (lessonId: string) => {
    if (!supabase) return
    const { error } = await supabase.from('lessons').delete().eq('id', lessonId)
    if (error) {
      showToast(`تعذر حذف الدرس: ${error.message}`, 'error')
      return
    }
    showToast('تم حذف الدرس', 'info')
    if (editingLessonId === lessonId) resetLessonForm()
    await onLessonsUpdated()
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
          إدارة الدروس ({lessons.length})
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
                  إنشاء حساب شيخ أو مشرف حلقة مباشرة
                </h2>
                <p className="text-xs text-slate-500">
                  يُنشأ الحساب فوراً دون تسجيل خروجك، مع إمكانية نسخ البيانات لواتساب
                </p>
              </div>
            </div>

            <form onSubmit={(e) => void handleCreateStaff(e)} className="space-y-4">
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
                    placeholder="مثال: الشيخ عبد الرحمن محمود"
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
                    <option value="teacher">شيخ / محاضر</option>
                    <option value="supervisor">مشرف حلقة (مساعد شيخ)</option>
                  </select>
                </div>
              </div>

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
                        {t.full_name} ({ROLE_META[t.role].label})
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
          {/* Unread Forgot-Password Alerts */}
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

          {/* Last Password Reset Copy Banner */}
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

            {isLoadingUsers ? (
              <div className="space-y-3">
                {[1, 2, 3].map((n) => (
                  <div key={n} className="h-16 rounded-2xl bg-slate-100 animate-pulse" />
                ))}
              </div>
            ) : filteredUsers.length === 0 ? (
              <p className="text-center py-8 text-sm text-slate-500">
                لا توجد نتائج مطابقة للبحث.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-right border-collapse min-w-[780px]">
                  <thead>
                    <tr className="border-b border-slate-200 text-xs text-slate-500">
                      <th className="py-3 px-3 font-bold">العضو</th>
                      <th className="py-3 px-3 font-bold">رقم الموبايل</th>
                      <th className="py-3 px-3 font-bold">النقاط</th>
                      <th className="py-3 px-3 font-bold">الصلاحية</th>
                      <th className="py-3 px-3 font-bold">الشيخ المرتبط</th>
                      <th className="py-3 px-3 font-bold">كلمة السر</th>
                      <th className="py-3 px-3 font-bold">الحالة</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {filteredUsers.map((u) => (
                      <tr key={u.id} className="hover:bg-[#FAF8F5]/70">
                        <td className="py-3 px-3 font-bold text-[#1E293B]">
                          {u.full_name}
                        </td>
                        <td className="py-3 px-3 font-mono text-xs text-slate-600">
                          <span dir="ltr">{u.phone}</span>
                        </td>
                        <td className="py-3 px-3 font-bold text-[#0F5132]">
                          {u.points}
                        </td>
                        <td className="py-3 px-3">
                          <select
                            value={u.role}
                            disabled={u.id === currentUser.id}
                            onChange={(e) =>
                              void handleRoleChange(u.id, e.target.value as UserRole)
                            }
                            className="px-2.5 py-1.5 min-h-[38px] rounded-xl border border-slate-300 bg-white text-xs font-bold disabled:opacity-60"
                          >
                            <option value="student">طالب</option>
                            <option value="supervisor">مشرف حلقة</option>
                            <option value="teacher">شيخ / محاضر</option>
                            <option value="admin">مدير المنصة</option>
                          </select>
                        </td>
                        <td className="py-3 px-3">
                          {u.role === 'supervisor' || u.role === 'student' ? (
                            <select
                              value={u.assigned_teacher_id ?? ''}
                              onChange={(e) =>
                                void handleAssignTeacher(u.id, e.target.value)
                              }
                              className="px-2.5 py-1.5 min-h-[38px] rounded-xl border border-slate-300 bg-white text-xs max-w-[170px]"
                            >
                              <option value="">عام</option>
                              {teachers.map((t) => (
                                <option key={t.id} value={t.id}>
                                  {t.full_name}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <span className="text-xs text-slate-400">—</span>
                          )}
                        </td>
                        <td className="py-3 px-3">
                          <button
                            type="button"
                            onClick={() => {
                              setResetTargetUser(u)
                              setNewPasswordInput('')
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 min-h-[36px] rounded-xl bg-amber-50 border border-amber-200 text-amber-900 hover:bg-amber-100 text-xs font-bold"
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
                            className={`px-3 py-1.5 min-h-[36px] rounded-xl text-xs font-bold border transition-colors disabled:opacity-50 ${
                              u.is_active
                                ? 'bg-emerald-50 text-[#0F5132] border-emerald-200 hover:bg-emerald-100'
                                : 'bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100'
                            }`}
                          >
                            {u.is_active ? 'نشط (إيقاف)' : 'موقوف (تفعيل)'}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* 3. Chapters Manager */}
      {tab === 'chapters' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-6 bg-white rounded-3xl border border-slate-200 shadow-xs p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="text-lg font-bold text-[#1E293B]">
                {editingChapterId ? 'تعديل الباب' : 'إضافة باب دراسي جديد'}
              </h2>
              {editingChapterId && (
                <button
                  type="button"
                  onClick={resetChapterForm}
                  className="text-xs font-bold text-slate-500 hover:text-slate-800"
                >
                  إلغاء التعديل
                </button>
              )}
            </div>

            <form onSubmit={(e) => void handleSaveChapter(e)} className="space-y-3.5">
              <div className="grid grid-cols-4 gap-3">
                <div className="col-span-1 space-y-1">
                  <label className="block text-xs font-bold text-slate-700">
                    الترتيب
                  </label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={chapterOrder}
                    onChange={(e) => setChapterOrder(Number(e.target.value) || 1)}
                    className="w-full px-3 py-2.5 min-h-[44px] rounded-xl border border-slate-300 text-sm text-center"
                  />
                </div>
                <div className="col-span-3 space-y-1">
                  <label className="block text-xs font-bold text-slate-700">
                    اسم الباب (مثال: التجويد)
                  </label>
                  <input
                    type="text"
                    required
                    value={chapterTitle}
                    onChange={(e) => setChapterTitle(e.target.value)}
                    placeholder="مثال: التجويد"
                    className="w-full px-3.5 py-2.5 min-h-[44px] rounded-xl border border-slate-300 text-sm"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-bold text-slate-700">
                  وصف الباب
                </label>
                <textarea
                  rows={2}
                  value={chapterDesc}
                  onChange={(e) => setChapterDesc(e.target.value)}
                  placeholder="نبذة مختصرة عن موضوعات الباب..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-bold text-slate-700">
                  رابط صورة غلاف الباب (اختياري)
                </label>
                <input
                  type="url"
                  dir="ltr"
                  value={chapterThumb}
                  onChange={(e) => setChapterThumb(e.target.value)}
                  placeholder="https://..."
                  className="w-full px-3.5 py-2.5 min-h-[44px] rounded-xl border border-slate-300 text-sm text-right"
                />
              </div>

              <button
                type="submit"
                disabled={isSavingChapter}
                className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 min-h-[46px] rounded-xl bg-[#0F5132] text-white font-bold text-sm hover:bg-[#145A32] disabled:opacity-60 transition-colors"
              >
                {isSavingChapter ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Plus className="w-4 h-4" />
                )}
                {editingChapterId ? 'حفظ تعديلات الباب' : 'إضافة الباب للمنصة'}
              </button>
            </form>
          </div>

          <div className="lg:col-span-6 bg-white rounded-3xl border border-slate-200 shadow-xs p-5 sm:p-6 space-y-4">
            <h3 className="text-base font-bold text-[#1E293B]">
              الأبواب الحالية ({chapters.length})
            </h3>
            <div className="space-y-3">
              {chapters.map((ch) => (
                <div
                  key={ch.id}
                  className="p-4 rounded-2xl border border-slate-200 bg-[#FAF8F5] flex items-start justify-between gap-3"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 rounded-lg bg-[#0F5132] text-white text-xs font-bold">
                        {ch.sort_order}
                      </span>
                      <h4 className="font-bold text-sm text-[#1E293B]">
                        باب {ch.title}
                      </h4>
                    </div>
                    <p className="text-xs text-slate-600 line-clamp-2">
                      {ch.description}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => startEditChapter(ch)}
                      className="p-2 min-h-[38px] min-w-[38px] rounded-xl bg-white border border-slate-300 text-slate-700 hover:bg-slate-100 flex items-center justify-center"
                      aria-label="تعديل الباب"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDeleteChapter(ch.id)}
                      className="p-2 min-h-[38px] min-w-[38px] rounded-xl bg-rose-50 border border-rose-200 text-rose-700 hover:bg-rose-100 flex items-center justify-center"
                      aria-label="حذف الباب"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 4. Lessons Manager */}
      {tab === 'lessons' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-6 bg-white rounded-3xl border border-slate-200 shadow-xs p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="text-lg font-bold text-[#1E293B]">
                {editingLessonId ? 'تعديل الدرس' : 'إضافة درس تجويد جديد'}
              </h2>
              {editingLessonId && (
                <button
                  type="button"
                  onClick={resetLessonForm}
                  className="text-xs font-bold text-slate-500 hover:text-slate-800"
                >
                  إلغاء التعديل
                </button>
              )}
            </div>

            <form onSubmit={(e) => void handleSaveLesson(e)} className="space-y-3.5">
              <div className="space-y-1">
                <label className="block text-xs font-bold text-slate-700">
                  الباب التابع له الدرس
                </label>
                <select
                  value={lessonChapterId}
                  onChange={(e) => setLessonChapterId(e.target.value)}
                  className="w-full px-3.5 py-2.5 min-h-[44px] rounded-xl border border-slate-300 bg-white text-sm"
                >
                  <option value="">-- عام (بدون باب) --</option>
                  {chapters.map((ch) => (
                    <option key={ch.id} value={ch.id}>
                      باب {ch.title}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-4 gap-3">
                <div className="col-span-1 space-y-1">
                  <label className="block text-xs font-bold text-slate-700">
                    الترتيب
                  </label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={lessonOrder}
                    onChange={(e) => setLessonOrder(Number(e.target.value) || 1)}
                    className="w-full px-3 py-2.5 min-h-[44px] rounded-xl border border-slate-300 text-sm text-center"
                  />
                </div>
                <div className="col-span-3 space-y-1">
                  <label className="block text-xs font-bold text-slate-700">
                    عنوان الدرس
                  </label>
                  <input
                    type="text"
                    required
                    value={lessonTitle}
                    onChange={(e) => setLessonTitle(e.target.value)}
                    placeholder="مثال: أحكام المد الفرعي"
                    className="w-full px-3.5 py-2.5 min-h-[44px] rounded-xl border border-slate-300 text-sm"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-bold text-slate-700">
                  وصف مختصر
                </label>
                <input
                  type="text"
                  value={lessonDesc}
                  onChange={(e) => setLessonDesc(e.target.value)}
                  placeholder="وصف مبسط لأهداف الدرس"
                  className="w-full px-3.5 py-2.5 min-h-[44px] rounded-xl border border-slate-300 text-sm"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="block text-xs font-bold text-slate-700">
                    رابط فيديو يوتيوب (اختياري)
                  </label>
                  <input
                    type="url"
                    dir="ltr"
                    value={lessonVideo}
                    onChange={(e) => setLessonVideo(e.target.value)}
                    placeholder="https://www.youtube.com/watch?v=..."
                    className="w-full px-3.5 py-2.5 min-h-[44px] rounded-xl border border-slate-300 text-sm text-right"
                  />
                </div>

                <div className="space-y-1">
                  <label className="block text-xs font-bold text-slate-700">
                    صورة مصغرة مخصصة (اختياري)
                  </label>
                  <input
                    type="url"
                    dir="ltr"
                    value={lessonThumb}
                    onChange={(e) => setLessonThumb(e.target.value)}
                    placeholder="يُستخدم غلاف اليوتيوب تلقائياً إن تُرك فارغاً"
                    className="w-full px-3.5 py-2.5 min-h-[44px] rounded-xl border border-slate-300 text-sm text-right"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-bold text-slate-700">
                  الآيات القرآنية المطلوبة للتلاوة
                </label>
                <textarea
                  rows={4}
                  required
                  value={lessonQuran}
                  onChange={(e) => setLessonQuran(e.target.value)}
                  placeholder="اكتب الآيات بالتشكيل..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-base font-quran leading-loose"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-bold text-slate-700">
                  ملخص أحكام التجويد
                </label>
                <textarea
                  rows={4}
                  value={lessonRules}
                  onChange={(e) => setLessonRules(e.target.value)}
                  placeholder="نقاط واضحة تشرح أحكام الدرس..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
                />
              </div>

              <button
                type="submit"
                disabled={isSavingLesson}
                className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 min-h-[46px] rounded-xl bg-[#0F5132] text-white font-bold text-sm hover:bg-[#145A32] disabled:opacity-60 transition-colors"
              >
                {isSavingLesson ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Plus className="w-4 h-4" />
                )}
                {editingLessonId
                  ? 'حفظ التعديلات'
                  : 'إضافة الدرس وإشعار المشتركين'}
              </button>
            </form>
          </div>

          <div className="lg:col-span-6 bg-white rounded-3xl border border-slate-200 shadow-xs p-5 sm:p-6 space-y-4">
            <h3 className="text-base font-bold text-[#1E293B]">
              الدروس الحالية ({lessons.length})
            </h3>
            <div className="space-y-3">
              {lessons.map((lesson) => {
                const chapterTitleName = chapters.find(
                  (c) => c.id === lesson.chapter_id
                )?.title
                return (
                  <div
                    key={lesson.id}
                    className="p-4 rounded-2xl border border-slate-200 bg-[#FAF8F5] flex items-start justify-between gap-3"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="px-2 py-0.5 rounded-lg bg-[#0F5132] text-white text-xs font-bold">
                          {lesson.level_order}
                        </span>
                        {chapterTitleName && (
                          <span className="px-2 py-0.5 rounded-lg bg-amber-100 text-amber-900 text-[11px] font-bold">
                            باب {chapterTitleName}
                          </span>
                        )}
                        <h4 className="font-bold text-sm text-[#1E293B]">
                          {lesson.title}
                        </h4>
                      </div>
                      <p className="text-xs text-slate-600 line-clamp-2">
                        {lesson.description}
                      </p>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => startEditLesson(lesson)}
                        className="p-2 min-h-[38px] min-w-[38px] rounded-xl bg-white border border-slate-300 text-slate-700 hover:bg-slate-100 flex items-center justify-center"
                        aria-label="تعديل الدرس"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteLesson(lesson.id)}
                        className="p-2 min-h-[38px] min-w-[38px] rounded-xl bg-rose-50 border border-rose-200 text-rose-700 hover:bg-rose-100 flex items-center justify-center"
                        aria-label="حذف الدرس"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        </div>
      )}

      {/* 5. Announcements Manager */}
      {tab === 'announcements' && (
        <AnnouncementsManager
          currentUser={currentUser}
          onChanged={onAnnouncementChanged}
        />
      )}

      {/* Modal: Reset User Password */}
      {resetTargetUser && (
        <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4">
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
