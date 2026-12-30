import { useState, type FormEvent } from 'react'
import { Award, Flame, KeyRound, Loader2, Phone, Save, ShieldCheck, User } from 'lucide-react'
import { supabase } from '../lib/supabase'
import type { Profile } from '../types/database'
import { getGenderedRoleLabel } from '../utils/formatters'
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

      // Purge any legacy plaintext credentials object if present
      try {
        localStorage.removeItem('siraj_remembered_login')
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
    <div className="max-w-4xl mx-auto space-y-5">
      {/* Header Summary Card */}
      <div className="bg-[#35482A] text-[#F6F1E3] rounded-[20px] p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="w-14 h-14 rounded-2xl bg-white/10 border border-[#F2BE82]/40 flex items-center justify-center font-display text-2xl font-bold text-[#F2BE82] shrink-0">
            {profile.full_name.slice(0, 1)}
          </div>
          <div className="space-y-1">
            <h1 className="font-display text-2xl font-bold text-[#F6F1E3]">
              {profile.full_name}
            </h1>
            <div className="flex items-center gap-2 flex-wrap text-[13px] text-[#EADFC4]">
              <span className="inline-flex items-center gap-1" dir="ltr">
                <Phone className="w-3.5 h-3.5 text-[#F2BE82]" />
                {profile.phone}
              </span>
              <span>•</span>
              <span className="px-2.5 py-0.5 rounded-full bg-white/10 font-semibold text-[#F2BE82]">
                {getGenderedRoleLabel(profile.role, profile.gender)}
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-3 self-end sm:self-center">
          <div className="px-4 py-2 rounded-[16px] bg-white/10 text-center">
            <div className="flex items-center justify-center gap-1 text-[#F2BE82] font-bold text-lg">
              <Award className="w-4 h-4" />
              {profile.points}
            </div>
            <p className="text-[13px] text-[#EADFC4]">نقطة</p>
          </div>
          <div className="px-4 py-2 rounded-[16px] bg-white/10 text-center">
            <div className="flex items-center justify-center gap-1 text-[#F2BE82] font-bold text-lg">
              <Flame className="w-4 h-4" />
              {profile.current_streak ?? 0}
            </div>
            <p className="text-[13px] text-[#EADFC4]">أيام متتالية</p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {/* Edit Name Form */}
        <div className="bg-[#FFFDF6] rounded-[18px] border border-[#EADFC4] p-5 sm:p-6 space-y-5">
          <div className="flex items-center gap-2.5 border-b border-[#EADFC4] pb-3">
            <div className="w-9 h-9 rounded-xl bg-[#F6F1E3] text-[#35482A] flex items-center justify-center">
              <User className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-display text-lg font-bold text-[#5A2A12]">
                تعديل البيانات الشخصية
              </h2>
              <p className="text-[13px] text-[#5E7040]">
                تحديث اسمك الظاهر في المنصة والتلاوات
              </p>
            </div>
          </div>

          <form onSubmit={(e) => void handleSaveName(e)} className="space-y-4">
            <div className="space-y-1.5">
              <label
                htmlFor="profile-full-name"
                className="block text-[13px] font-semibold text-[#35482A]"
              >
                الاسم بالكامل
              </label>
              <input
                id="profile-full-name"
                type="text"
                required
                minLength={3}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full px-4 py-2.5 min-h-[46px] rounded-[16px] border border-[#EADFC4] bg-[#F6F1E3]/60 focus:bg-[#FFFDF6] focus:border-[#5E7040] outline-none text-[15px] text-[#35482A]"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="profile-phone"
                className="block text-[13px] font-semibold text-[#35482A]"
              >
                رقم الموبايل (معرّف الحساب)
              </label>
              <input
                id="profile-phone"
                type="text"
                disabled
                dir="ltr"
                value={profile.phone}
                className="w-full px-4 py-2.5 min-h-[46px] rounded-[16px] border border-[#EADFC4] bg-[#F6F1E3] text-[#5E7040] text-[15px] text-right"
              />
            </div>

            <button
              type="submit"
              disabled={isSavingName}
              className="w-full inline-flex items-center justify-center gap-2 py-3 min-h-[46px] rounded-[23px] bg-[#35482A] text-[#F6F1E3] font-semibold text-[15px] hover:opacity-95 disabled:opacity-60 transition-opacity cursor-pointer"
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
        <div className="bg-[#FFFDF6] rounded-[18px] border border-[#EADFC4] p-5 sm:p-6 space-y-5">
          <div className="flex items-center gap-2.5 border-b border-[#EADFC4] pb-3">
            <div className="w-9 h-9 rounded-xl bg-[#F2BE82]/30 text-[#5A2A12] flex items-center justify-center">
              <KeyRound className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-display text-lg font-bold text-[#5A2A12]">
                تغيير كلمة المرور
              </h2>
              <p className="text-[13px] text-[#5E7040]">
                أدخل كلمة المرور القديمة ثم اكتب الجديدة
              </p>
            </div>
          </div>

          <form
            onSubmit={(e) => void handleChangePassword(e)}
            className="space-y-4"
          >
            <div className="space-y-1.5">
              <label
                htmlFor="profile-old-pass"
                className="block text-[13px] font-semibold text-[#35482A]"
              >
                كلمة المرور القديمة
              </label>
              <input
                id="profile-old-pass"
                type="password"
                required
                autoComplete="current-password"
                value={oldPassword}
                onChange={(e) => setOldPassword(e.target.value)}
                placeholder="أدخل كلمة المرور الحالية"
                className="w-full px-4 py-2.5 min-h-[46px] rounded-[16px] border border-[#EADFC4] bg-[#F6F1E3]/60 focus:bg-[#FFFDF6] focus:border-[#5E7040] outline-none text-[15px] text-[#35482A]"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="profile-new-pass"
                className="block text-[13px] font-semibold text-[#35482A]"
              >
                كلمة المرور الجديدة
              </label>
              <input
                id="profile-new-pass"
                type="password"
                required
                minLength={6}
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="6 أحرف أو أرقام على الأقل"
                className="w-full px-4 py-2.5 min-h-[46px] rounded-[16px] border border-[#EADFC4] bg-[#F6F1E3]/60 focus:bg-[#FFFDF6] focus:border-[#5E7040] outline-none text-[15px] text-[#35482A]"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="profile-confirm-pass"
                className="block text-[13px] font-semibold text-[#35482A]"
              >
                تأكيد كلمة المرور الجديدة
              </label>
              <input
                id="profile-confirm-pass"
                type="password"
                required
                minLength={6}
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="أعد كتابة كلمة المرور الجديدة"
                className="w-full px-4 py-2.5 min-h-[46px] rounded-[16px] border border-[#EADFC4] bg-[#F6F1E3]/60 focus:bg-[#FFFDF6] focus:border-[#5E7040] outline-none text-[15px] text-[#35482A]"
              />
            </div>

            <button
              type="submit"
              disabled={isUpdatingPassword}
              className="w-full inline-flex items-center justify-center gap-2 py-3 min-h-[46px] rounded-[23px] bg-[#5A2A12] text-[#F6F1E3] font-semibold text-[15px] hover:opacity-95 disabled:opacity-60 transition-opacity cursor-pointer"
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
