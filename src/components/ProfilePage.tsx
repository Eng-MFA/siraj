import { useState, type FormEvent } from 'react'
import { Award, Flame, KeyRound, Loader2, Phone, Save, ShieldCheck, User } from 'lucide-react'
import { supabase } from '../lib/supabase'
import type { Profile } from '../types/database'
import { ROLE_META } from '../utils/formatters'
import { phoneToSirajEmail } from '../utils/phoneAuth'
import { useToast } from './ToastProvider'

interface ProfilePageProps {
  profile: Profile
  onProfileUpdated: (updated: Profile) => void
}

export function ProfilePage({ profile, onProfileUpdated }: ProfilePageProps) {
  const { showToast } = useToast()

  // Edit full name state
  const [fullName, setFullName] = useState(profile.full_name)
  const [isSavingName, setIsSavingName] = useState(false)

  // Change password state
  const [oldPassword, setOldPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [isUpdatingPassword, setIsUpdatingPassword] = useState(false)

  const handleSaveName = async (e: FormEvent) => {
    e.preventDefault()
    if (!supabase) return
    const trimmed = fullName.trim()
    if (trimmed.length < 3) {
      showToast('يرجى إدخال الاسم بالكامل (3 أحرف على الأقل)', 'warning')
      return
    }

    setIsSavingName(true)
    try {
      const { error } = await supabase
        .from('profiles')
        .update({ full_name: trimmed })
        .eq('id', profile.id)

      if (error) {
        showToast(`تعذر تحديث الاسم: ${error.message}`, 'error')
        return
      }

      // Also sync auth user metadata
      await supabase.auth.updateUser({ data: { full_name: trimmed } })
      onProfileUpdated({ ...profile, full_name: trimmed })
      showToast('تم تحديث اسمك بنجاح', 'success')
    } finally {
      setIsSavingName(false)
    }
  }

  const handleChangePassword = async (e: FormEvent) => {
    e.preventDefault()
    if (!supabase) return

    if (!oldPassword) {
      showToast('يرجى إدخال كلمة المرور القديمة أولاً', 'warning')
      return
    }
    if (newPassword.length < 6) {
      showToast('كلمة المرور الجديدة يجب أن لا تقل عن 6 أحرف أو أرقام', 'warning')
      return
    }
    if (newPassword !== confirmPassword) {
      showToast('تأكيد كلمة المرور الجديدة غير متطابق', 'warning')
      return
    }
    if (oldPassword === newPassword) {
      showToast('كلمة المرور الجديدة يجب أن تختلف عن القديمة', 'warning')
      return
    }

    setIsUpdatingPassword(true)
    try {
      // Step 1: Verify old password securely via signInWithPassword
      const internalEmail = phoneToSirajEmail(profile.phone)
      const { error: verifyErr } = await supabase.auth.signInWithPassword({
        email: internalEmail,
        password: oldPassword,
      })

      if (verifyErr) {
        showToast('كلمة المرور القديمة غير صحيحة', 'error')
        return
      }

      // Step 2: Update password to newPassword
      const { error: updateErr } = await supabase.auth.updateUser({
        password: newPassword,
      })

      if (updateErr) {
        showToast(`تعذر تحديث كلمة المرور: ${updateErr.message}`, 'error')
        return
      }

      // Update remembered credentials if the user enabled Remember Me
      try {
        const savedRaw = localStorage.getItem('siraj_remembered_login')
        if (savedRaw) {
          const saved = JSON.parse(savedRaw) as { phone?: string }
          if (saved.phone === profile.phone) {
            localStorage.setItem(
              'siraj_remembered_login',
              JSON.stringify({ phone: profile.phone, password: newPassword })
            )
          }
        }
      } catch {
        // Ignore storage error
      }

      setOldPassword('')
      setNewPassword('')
      setConfirmPassword('')
      showToast('تم تغيير كلمة المرور بنجاح', 'success')
    } finally {
      setIsUpdatingPassword(false)
    }
  }

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      {/* Header Summary Card */}
      <div className="bg-gradient-to-l from-[#0F5132] to-[#145A32] text-white rounded-3xl p-6 shadow-md border border-[#D4AF37]/40 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="w-16 h-16 rounded-2xl bg-white/15 border border-[#D4AF37]/50 flex items-center justify-center text-2xl font-extrabold text-[#FDE68A] shrink-0">
            {profile.full_name.slice(0, 1)}
          </div>
          <div className="space-y-1">
            <h1 className="text-xl font-extrabold">{profile.full_name}</h1>
            <div className="flex items-center gap-2 flex-wrap text-xs text-emerald-100">
              <span className="inline-flex items-center gap-1" dir="ltr">
                <Phone className="w-3.5 h-3.5 text-[#D4AF37]" />
                {profile.phone}
              </span>
              <span>•</span>
              <span className="px-2.5 py-0.5 rounded-full bg-white/15 border border-white/20 font-bold text-[#FDE68A]">
                {ROLE_META[profile.role].label}
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-3 self-end sm:self-center">
          <div className="px-4 py-2 rounded-2xl bg-white/10 border border-white/15 text-center">
            <div className="flex items-center justify-center gap-1 text-[#FDE68A] font-extrabold text-lg">
              <Award className="w-4 h-4" />
              {profile.points}
            </div>
            <p className="text-[11px] text-emerald-100">نقطة</p>
          </div>
          <div className="px-4 py-2 rounded-2xl bg-white/10 border border-white/15 text-center">
            <div className="flex items-center justify-center gap-1 text-[#FDE68A] font-extrabold text-lg">
              <Flame className="w-4 h-4 text-[#D4AF37]" />
              {profile.current_streak ?? 0}
            </div>
            <p className="text-[11px] text-emerald-100">أيام متتالية</p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Edit Name Form */}
        <div className="bg-white rounded-3xl border border-slate-200 shadow-xs p-5 sm:p-6 space-y-5">
          <div className="flex items-center gap-2.5 border-b border-slate-100 pb-3">
            <div className="w-9 h-9 rounded-xl bg-emerald-50 text-[#0F5132] flex items-center justify-center">
              <User className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-bold text-base text-[#1E293B]">
                تعديل البيانات الشخصية
              </h2>
              <p className="text-xs text-slate-500">
                تحديث اسمك الظاهر في المنصة والتلاوات
              </p>
            </div>
          </div>

          <form onSubmit={(e) => void handleSaveName(e)} className="space-y-4">
            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-slate-700">
                الاسم بالكامل
              </label>
              <input
                type="text"
                required
                minLength={3}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full px-4 py-3 min-h-[46px] rounded-xl border border-slate-300 focus:border-[#0F5132] focus:ring-2 focus:ring-[#0F5132]/20 outline-none text-sm"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-slate-700">
                رقم الموبايل (معرّف الحساب)
              </label>
              <input
                type="text"
                disabled
                dir="ltr"
                value={profile.phone}
                className="w-full px-4 py-3 min-h-[46px] rounded-xl border border-slate-200 bg-slate-50 text-slate-500 text-sm text-right"
              />
            </div>

            <button
              type="submit"
              disabled={isSavingName}
              className="w-full inline-flex items-center justify-center gap-2 py-3 min-h-[46px] rounded-xl bg-[#0F5132] text-white font-bold text-sm hover:bg-[#145A32] disabled:opacity-60 transition-colors"
            >
              {isSavingName ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Save className="w-4 h-4" />
              )}
              حفظ الاسم الجديد
            </button>
          </form>
        </div>

        {/* Change Password Form */}
        <div className="bg-white rounded-3xl border border-slate-200 shadow-xs p-5 sm:p-6 space-y-5">
          <div className="flex items-center gap-2.5 border-b border-slate-100 pb-3">
            <div className="w-9 h-9 rounded-xl bg-amber-50 text-[#C59B27] flex items-center justify-center">
              <KeyRound className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-bold text-base text-[#1E293B]">
                تغيير كلمة المرور
              </h2>
              <p className="text-xs text-slate-500">
                أدخل كلمة المرور القديمة ثم اكتب الجديدة
              </p>
            </div>
          </div>

          <form
            onSubmit={(e) => void handleChangePassword(e)}
            className="space-y-4"
          >
            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-slate-700">
                كلمة المرور القديمة
              </label>
              <input
                type="password"
                required
                autoComplete="current-password"
                value={oldPassword}
                onChange={(e) => setOldPassword(e.target.value)}
                placeholder="أدخل كلمة المرور الحالية"
                className="w-full px-4 py-3 min-h-[46px] rounded-xl border border-slate-300 focus:border-[#0F5132] focus:ring-2 focus:ring-[#0F5132]/20 outline-none text-sm"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-slate-700">
                كلمة المرور الجديدة
              </label>
              <input
                type="password"
                required
                minLength={6}
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="6 أحرف أو أرقام على الأقل"
                className="w-full px-4 py-3 min-h-[46px] rounded-xl border border-slate-300 focus:border-[#0F5132] focus:ring-2 focus:ring-[#0F5132]/20 outline-none text-sm"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-slate-700">
                تأكيد كلمة المرور الجديدة
              </label>
              <input
                type="password"
                required
                minLength={6}
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="أعد كتابة كلمة المرور الجديدة"
                className="w-full px-4 py-3 min-h-[46px] rounded-xl border border-slate-300 focus:border-[#0F5132] focus:ring-2 focus:ring-[#0F5132]/20 outline-none text-sm"
              />
            </div>

            <button
              type="submit"
              disabled={isUpdatingPassword}
              className="w-full inline-flex items-center justify-center gap-2 py-3 min-h-[46px] rounded-xl bg-[#C59B27] text-white font-bold text-sm hover:bg-[#b0891f] disabled:opacity-60 transition-colors"
            >
              {isUpdatingPassword ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <ShieldCheck className="w-4 h-4" />
              )}
              تحديث كلمة المرور
            </button>
          </form>
        </div>
      </div>
    </div>
  )
}
