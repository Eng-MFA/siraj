import { useState, type FormEvent } from 'react'
import {
  AlertCircle,
  ArrowRight,
  KeyRound,
  Loader2,
  Phone,
  Send,
  User,
  UserPlus,
  X,
} from 'lucide-react'
import { supabase } from '../lib/supabase'
import { phoneToSirajEmail, validateArabPhone } from '../utils/phoneAuth'
import { BrandLogo } from './BrandLogo'
import { useToast } from './ToastProvider'

interface AuthModalProps {
  isOpen: boolean
  initialTab?: 'login' | 'register'
  onClose: () => void
  onSuccess: () => void
}

function loadRememberedPhone(): string {
  try {
    // Purge any legacy plaintext credentials object if present
    localStorage.removeItem('siraj_remembered_login')
    return localStorage.getItem('siraj_remembered_phone') ?? ''
  } catch {
    return ''
  }
}

export function AuthModal({
  isOpen,
  initialTab = 'login',
  onClose,
  onSuccess,
}: AuthModalProps) {
  const { showToast } = useToast()
  const [tab, setTab] = useState<'login' | 'register' | 'forgot'>(initialTab)
  const [firstName, setFirstName] = useState('')
  const [secondName, setSecondName] = useState('')
  const [phone, setPhone] = useState(() => loadRememberedPhone())
  const [password, setPassword] = useState('')
  const [rememberMe, setRememberMe] = useState(true)
  const [resetNote, setResetNote] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [phoneNotFound, setPhoneNotFound] = useState(false)
  const [resetSent, setResetSent] = useState(false)
  const [isLoading, setIsLoading] = useState(false)

  if (!isOpen) return null

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    setPhoneNotFound(false)

    if (!supabase) {
      setError('لم يتم إعداد اتصال Supabase بعد.')
      return
    }

    const phoneCheck = validateArabPhone(phone)
    if (!phoneCheck.valid) {
      setError(phoneCheck.error ?? 'رقم الموبايل غير صحيح')
      return
    }

    if (tab === 'forgot') {
      setIsLoading(true)
      try {
        const { data: isRegistered, error: rpcError } = await supabase.rpc(
          'request_password_reset',
          {
            p_phone: phoneCheck.normalized,
            p_note: resetNote.trim(),
          }
        )
        if (rpcError) {
          setError(rpcError.message)
          return
        }
        if (isRegistered === false) {
          setPhoneNotFound(true)
          showToast(
            'هذا الرقم غير مسجل على المنصة، من فضلك أنشئ حساباً جديداً',
            'warning'
          )
          return
        }
        setResetSent(true)
        showToast(
          'تم إرسال طلب استعادة كلمة المرور إلى إدارة المنصة بنجاح',
          'success'
        )
      } finally {
        setIsLoading(false)
      }
      return
    }

    if (password.length < 6) {
      setError('كلمة المرور يجب أن لا تقل عن 6 أحرف أو أرقام')
      return
    }

    if (tab === 'register') {
      if (firstName.trim().length < 2) {
        setError('يرجى إدخال الاسم الأول (حرفان على الأقل)')
        return
      }
      if (secondName.trim().length < 2) {
        setError('يرجى إدخال الاسم الثاني (حرفان على الأقل)')
        return
      }
    }

    const internalEmail = phoneToSirajEmail(phoneCheck.normalized)
    setIsLoading(true)

    try {
      if (tab === 'login') {
        const { error: signInError } = await supabase.auth.signInWithPassword({
          email: internalEmail,
          password,
        })

        if (signInError) {
          if (signInError.message.toLowerCase().includes('invalid login')) {
            setError('رقم الموبايل أو كلمة المرور غير صحيحة')
          } else if (
            signInError.message.toLowerCase().includes('email not confirmed')
          ) {
            setError(
              'الحساب يحتاج تفعيل من لوحة Supabase: يرجى تعطيل "Confirm email" في إعدادات المصادقة.'
            )
          } else {
            setError('تعذر تسجيل الدخول، يرجى التحقق من البيانات والمحاولة مجدداً')
          }
          return
        }

        if (rememberMe) {
          try {
            localStorage.setItem('siraj_remembered_phone', phoneCheck.normalized)
          } catch {
            // Ignore storage quota error
          }
        } else {
          localStorage.removeItem('siraj_remembered_phone')
        }
        localStorage.removeItem('siraj_remembered_login')

        showToast('أهلاً بك في منصة سراج', 'success')
        onSuccess()
        onClose()
      } else {
        const { data, error: signUpError } = await supabase.auth.signUp({
          email: internalEmail,
          password,
          options: {
            data: {
              full_name: `${firstName.trim()} ${secondName.trim()}`,
              phone: phoneCheck.normalized,
            },
          },
        })

        if (signUpError) {
          if (signUpError.message.toLowerCase().includes('already registered')) {
            setError('رقم الموبايل مسجل بالفعل، يمكنك تسجيل الدخول مباشرة')
          } else {
            setError(`تعذر إنشاء الحساب: ${signUpError.message}`)
          }
          return
        }

        if (rememberMe) {
          try {
            localStorage.setItem('siraj_remembered_phone', phoneCheck.normalized)
          } catch {
            // Ignore storage quota error
          }
        }
        localStorage.removeItem('siraj_remembered_login')

        if (!data.session) {
          showToast(
            'تم إنشاء الحساب! إذا طُلب تأكيد، قم بتعطيل "Confirm email" في إعدادات Supabase.',
            'warning'
          )
        } else {
          showToast('تم إنشاء حسابك بنجاح، مرحباً بك في سراج', 'success')
        }
        onSuccess()
        onClose()
      }
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
      <div className="bg-white rounded-3xl max-w-md w-full max-h-[90dvh] overflow-y-auto p-5 sm:p-7 shadow-2xl border border-[#C59B27]/35 space-y-5 relative">
        <button
          type="button"
          onClick={onClose}
          className="absolute top-4 left-4 p-2 rounded-xl hover:bg-slate-100 text-slate-500 min-h-[44px] min-w-[44px] flex items-center justify-center"
          aria-label="إغلاق"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="flex flex-col items-center text-center pt-1">
          <BrandLogo size="md" />
          <p className="text-xs text-slate-500 mt-2">
            {tab === 'forgot'
              ? 'أدخل رقم الموبايل المسجل لدينا لإرسال طلب استعادة كلمة المرور'
              : tab === 'register'
                ? 'أنشئ حسابك مجاناً وابدأ رحلتك في تعلم أحكام التجويد وإتقان التلاوة'
                : 'سجّل دخولك برقم الموبايل وكلمة المرور لمتابعة دروسك وتلاواتك'}
          </p>
        </div>

        {/* Auth Tabs */}
        {tab !== 'forgot' ? (
          <div className="grid grid-cols-2 gap-1.5 bg-[#FAF8F5] p-1.5 rounded-2xl border border-slate-200/70">
            <button
              type="button"
              onClick={() => {
                setTab('login')
                setError(null)
                setPhoneNotFound(false)
              }}
              className={`py-2.5 min-h-[44px] rounded-xl text-sm font-bold transition-all ${
                tab === 'login'
                  ? 'bg-[#0F5132] text-white shadow-xs'
                  : 'text-slate-600 hover:text-[#0F5132]'
              }`}
            >
              تسجيل الدخول
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('register')
                setError(null)
                setPhoneNotFound(false)
              }}
              className={`py-2.5 min-h-[44px] rounded-xl text-sm font-bold transition-all ${
                tab === 'register'
                  ? 'bg-[#0F5132] text-white shadow-xs'
                  : 'text-slate-600 hover:text-[#0F5132]'
              }`}
            >
              إنشاء حساب جديد
            </button>
          </div>
        ) : (
          <div className="flex items-center justify-between bg-[#FAF8F5] px-4 py-2.5 rounded-2xl border border-slate-200/70">
            <span className="text-sm font-bold text-[#0F5132]">
              استعادة كلمة المرور
            </span>
            <button
              type="button"
              onClick={() => {
                setTab('login')
                setError(null)
                setPhoneNotFound(false)
                setResetSent(false)
              }}
              className="inline-flex items-center gap-1 text-xs font-bold text-slate-600 hover:text-[#0F5132]"
            >
              <ArrowRight className="w-3.5 h-3.5" />
              العودة للدخول
            </button>
          </div>
        )}

        {error && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs sm:text-sm font-medium leading-relaxed">
            {error}
          </div>
        )}

        {tab === 'forgot' && phoneNotFound && (
          <div className="p-4 rounded-2xl bg-amber-50 border-2 border-[#C59B27]/60 text-amber-950 space-y-3">
            <div className="flex items-start gap-2.5">
              <AlertCircle className="w-5 h-5 text-[#C59B27] shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="text-xs sm:text-sm font-extrabold text-[#1E293B]">
                  هذا الرقم غير موجود على المنصة
                </p>
                <p className="text-xs leading-relaxed text-slate-700">
                  لم نجد حساباً مسجلاً بهذا الرقم. من فضلك تأكد من كتابة الرقم بشكل
                  صحيح، أو أنشئ حساباً جديداً الآن بكل سهولة.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setTab('register')
                setError(null)
                setPhoneNotFound(false)
                setResetSent(false)
              }}
              className="w-full py-2.5 min-h-[42px] rounded-xl bg-[#0F5132] hover:bg-[#145A32] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer shadow-2xs"
            >
              <UserPlus className="w-4 h-4 text-[#FDE68A]" />
              <span>إنشاء حساب جديد بهذا الرقم</span>
            </button>
          </div>
        )}

        {tab === 'forgot' && resetSent ? (
          <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-[#0F5132] text-sm space-y-2.5 text-center">
            <p className="font-extrabold">تم استلام طلب استعادة كلمة المرور بنجاح!</p>
            <p className="text-xs leading-relaxed text-slate-700">
              تم التحقق من رقمك وإرسال إشعار فوري إلى إدارة منصة سراج، وسيتم تعيين
              كلمة مرور جديدة والتواصل معك في أقرب وقت.
            </p>
            <button
              type="button"
              onClick={() => {
                setTab('login')
                setPhoneNotFound(false)
                setResetSent(false)
              }}
              className="mt-2 px-4 py-2 rounded-xl bg-[#0F5132] text-white text-xs font-bold"
            >
              العودة لتسجيل الدخول
            </button>
          </div>
        ) : (
          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
            {tab === 'register' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-slate-700">
                    الاسم الأول *
                  </label>
                  <div className="relative">
                    <User className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      required
                      minLength={2}
                      value={firstName}
                      onChange={(e) => setFirstName(e.target.value)}
                      placeholder="مثال: أحمد"
                      className="w-full pr-10 pl-3 py-3 min-h-[46px] rounded-xl border border-slate-300 focus:border-[#0F5132] focus:ring-2 focus:ring-[#0F5132]/20 outline-none text-sm"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-slate-700">
                    الاسم الثاني *
                  </label>
                  <div className="relative">
                    <User className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      required
                      minLength={2}
                      value={secondName}
                      onChange={(e) => setSecondName(e.target.value)}
                      placeholder="مثال: محمد"
                      className="w-full pr-10 pl-3 py-3 min-h-[46px] rounded-xl border border-slate-300 focus:border-[#0F5132] focus:ring-2 focus:ring-[#0F5132]/20 outline-none text-sm"
                    />
                  </div>
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-slate-700">
                رقم الموبايل
              </label>
              <div className="relative">
                <Phone className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="tel"
                  name="username"
                  autoComplete="username"
                  inputMode="tel"
                  required
                  dir="ltr"
                  value={phone}
                  onChange={(e) => {
                    setPhone(e.target.value)
                    if (phoneNotFound) setPhoneNotFound(false)
                  }}
                  placeholder="01012345678"
                  className="w-full pr-10 pl-4 py-3 min-h-[46px] rounded-xl border border-slate-300 focus:border-[#0F5132] focus:ring-2 focus:ring-[#0F5132]/20 outline-none text-sm text-right"
                />
              </div>
            </div>

            {tab === 'forgot' ? (
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-slate-700">
                  ملاحظة لإدارة المنصة (اختياري)
                </label>
                <input
                  type="text"
                  value={resetNote}
                  onChange={(e) => setResetNote(e.target.value)}
                  placeholder="مثال: الاسم المسجل أو وسيلة التواصل لتسهيل مراجعة طلبك"
                  className="w-full px-4 py-3 min-h-[46px] rounded-xl border border-slate-300 focus:border-[#0F5132] outline-none text-sm"
                />
              </div>
            ) : (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="block text-xs font-bold text-slate-700">
                    كلمة المرور
                  </label>
                  {tab === 'login' && (
                    <button
                      type="button"
                      onClick={() => {
                        setTab('forgot')
                        setError(null)
                        setPhoneNotFound(false)
                        setResetSent(false)
                      }}
                      className="text-xs font-bold text-[#C59B27] hover:underline"
                    >
                      نسيت كلمة المرور؟
                    </button>
                  )}
                </div>
                <div className="relative">
                  <KeyRound className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="password"
                    name="password"
                    autoComplete={
                      tab === 'register' ? 'new-password' : 'current-password'
                    }
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="6 أحرف أو أرقام على الأقل"
                    className="w-full pr-10 pl-4 py-3 min-h-[46px] rounded-xl border border-slate-300 focus:border-[#0F5132] focus:ring-2 focus:ring-[#0F5132]/20 outline-none text-sm"
                  />
                </div>

                <label className="flex items-center gap-2 pt-1 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    className="w-4 h-4 accent-[#0F5132] rounded cursor-pointer"
                  />
                  <span className="text-xs font-semibold text-slate-600">
                    تذكر رقم الموبايل وبقاء الجلسة نشطة
                  </span>
                </label>
              </div>
            )}

            <button
              type="submit"
              disabled={isLoading}
              className="w-full py-3 min-h-[48px] rounded-xl bg-[#0F5132] text-white font-bold text-sm hover:bg-[#145A32] disabled:opacity-60 transition-colors flex items-center justify-center gap-2 shadow-sm"
            >
              {isLoading && <Loader2 className="w-4 h-4 animate-spin" />}
              {tab === 'forgot' ? (
                <>
                  <Send className="w-4 h-4" />
                  إرسال طلب استعادة كلمة المرور
                </>
              ) : tab === 'login' ? (
                'تسجيل الدخول إلى المنصة'
              ) : (
                'إنشاء حساب جديد'
              )}
            </button>
          </form>
        )}
      </div>
    </div>
  )
}
