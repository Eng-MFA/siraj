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
  const [gender, setGender] = useState<'male' | 'female' | ''>('')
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
      if (!gender) {
        setError('يرجى اختيار النوع (ذكر أو أنثى) قبل إنشاء الحساب')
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
              gender,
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
    <div
      className="fixed inset-0 z-50 bg-[#35482A]/45 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="تسجيل الدخول وإنشاء الحساب"
    >
      <div className="bg-[#FFFDF6] rounded-[24px] max-w-md w-full max-h-[90dvh] overflow-y-auto p-5 sm:p-7 shadow-2xl border border-[#EADFC4] space-y-5 relative">
        <button
          type="button"
          onClick={onClose}
          className="absolute top-4 left-4 p-2 rounded-full hover:bg-[#EADFC4]/60 text-[#5E7040] min-h-[44px] min-w-[44px] flex items-center justify-center cursor-pointer"
          aria-label="إغلاق"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="flex flex-col items-center text-center pt-1">
          <BrandLogo size="md" />
          <p className="text-[13px] sm:text-[14px] text-[#5E7040] mt-2 leading-relaxed">
            {tab === 'forgot'
              ? 'أدخل رقم الموبايل المسجل لدينا لإرسال طلب استعادة كلمة المرور'
              : tab === 'register'
                ? 'أنشئ حسابك مجاناً وابدأ رحلتك في تعلم أحكام التجويد وإتقان التلاوة'
                : 'سجّل دخولك برقم الموبايل وكلمة المرور لمتابعة دروسك وتلاواتك'}
          </p>
        </div>

        {/* Auth Tabs */}
        {tab !== 'forgot' ? (
          <div className="grid grid-cols-2 gap-1.5 bg-[#F6F1E3] p-1.5 rounded-[22px] border border-[#EADFC4]">
            <button
              type="button"
              onClick={() => {
                setTab('login')
                setError(null)
                setPhoneNotFound(false)
              }}
              className={`py-2.5 min-h-[44px] rounded-[18px] text-[14px] font-semibold transition-all cursor-pointer ${
                tab === 'login'
                  ? 'bg-[#35482A] text-[#F6F1E3]'
                  : 'text-[#35482A] hover:bg-[#EADFC4]/50'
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
              className={`py-2.5 min-h-[44px] rounded-[18px] text-[14px] font-semibold transition-all cursor-pointer ${
                tab === 'register'
                  ? 'bg-[#35482A] text-[#F6F1E3]'
                  : 'text-[#35482A] hover:bg-[#EADFC4]/50'
              }`}
            >
              إنشاء حساب جديد
            </button>
          </div>
        ) : (
          <div className="flex items-center justify-between bg-[#F6F1E3] px-4 py-2.5 rounded-[18px] border border-[#EADFC4]">
            <span className="text-[14px] font-bold text-[#5A2A12]">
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
              className="inline-flex items-center gap-1 text-[13px] font-semibold text-[#35482A] hover:underline cursor-pointer"
            >
              <ArrowRight className="w-3.5 h-3.5" />
              العودة للدخول
            </button>
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="p-3.5 rounded-[16px] bg-[#5A2A12]/10 border border-[#5A2A12]/30 text-[#5A2A12] text-[13px] sm:text-[14px] font-medium leading-relaxed"
          >
            {error}
          </div>
        )}

        {tab === 'forgot' && phoneNotFound && (
          <div className="p-4 rounded-[18px] bg-[#F2BE82]/25 border border-[#F2BE82] text-[#35482A] space-y-3">
            <div className="flex items-start gap-2.5">
              <AlertCircle className="w-5 h-5 text-[#5A2A12] shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="text-[14px] font-bold text-[#5A2A12]">
                  هذا الرقم غير موجود على المنصة
                </p>
                <p className="text-[13px] leading-relaxed text-[#35482A]">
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
              className="w-full py-2.5 min-h-[44px] rounded-[22px] bg-[#35482A] text-[#F6F1E3] text-[14px] font-semibold inline-flex items-center justify-center gap-1.5 hover:opacity-95 transition-opacity cursor-pointer"
            >
              <UserPlus className="w-4 h-4 text-[#F2BE82]" />
              <span>إنشاء حساب جديد بهذا الرقم</span>
            </button>
          </div>
        )}

        {tab === 'forgot' && resetSent ? (
          <div className="p-4 rounded-[18px] bg-[#F6F1E3] border border-[#9AA77C] text-[#35482A] text-[14px] space-y-2.5 text-center">
            <p className="font-bold text-[#5A2A12]">
              تم استلام طلب استعادة كلمة المرور بنجاح!
            </p>
            <p className="text-[13px] leading-relaxed text-[#5E7040]">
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
              className="mt-2 px-5 py-2.5 min-h-[44px] rounded-[22px] bg-[#35482A] text-[#F6F1E3] text-[14px] font-semibold cursor-pointer"
            >
              العودة لتسجيل الدخول
            </button>
          </div>
        ) : (
          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
            {tab === 'register' && (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label
                      htmlFor="auth-first-name"
                      className="block text-[13px] font-semibold text-[#35482A]"
                    >
                      الاسم الأول *
                    </label>
                    <div className="relative">
                      <User className="w-4 h-4 text-[#5E7040] absolute right-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        id="auth-first-name"
                        type="text"
                        required
                        minLength={2}
                        value={firstName}
                        onChange={(e) => setFirstName(e.target.value)}
                        placeholder="مثال: أحمد"
                        className="w-full pr-10 pl-3 py-2.5 min-h-[46px] rounded-[16px] border border-[#EADFC4] bg-[#F6F1E3]/60 focus:bg-[#FFFDF6] focus:border-[#5E7040] outline-none text-[15px] text-[#35482A]"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="auth-second-name"
                      className="block text-[13px] font-semibold text-[#35482A]"
                    >
                      الاسم الثاني *
                    </label>
                    <div className="relative">
                      <User className="w-4 h-4 text-[#5E7040] absolute right-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        id="auth-second-name"
                        type="text"
                        required
                        minLength={2}
                        value={secondName}
                        onChange={(e) => setSecondName(e.target.value)}
                        placeholder="مثال: محمد"
                        className="w-full pr-10 pl-3 py-2.5 min-h-[46px] rounded-[16px] border border-[#EADFC4] bg-[#F6F1E3]/60 focus:bg-[#FFFDF6] focus:border-[#5E7040] outline-none text-[15px] text-[#35482A]"
                      />
                    </div>
                  </div>
                </div>

                {/* Gender Selection: Male (Sheikhs) vs Female (Female Teachers) */}
                <div className="space-y-1.5">
                  <span className="block text-[13px] font-semibold text-[#35482A]">
                    اختر النوع * (إجباري لتوجيه تلاواتك للمشايخ أو المعلمات)
                  </span>
                  <div
                    role="radiogroup"
                    aria-label="النوع"
                    aria-required="true"
                    className="grid grid-cols-2 gap-2"
                  >
                    <button
                      type="button"
                      role="radio"
                      aria-checked={gender === 'male'}
                      onClick={() => {
                        setGender('male')
                        if (error?.includes('النوع')) setError(null)
                      }}
                      className={`py-2.5 px-3 min-h-[46px] rounded-[18px] border text-[14px] font-semibold transition-colors cursor-pointer ${
                        gender === 'male'
                          ? 'bg-[#35482A] text-[#F6F1E3] border-[#35482A]'
                          : 'bg-[#F6F1E3] text-[#35482A] border-[#EADFC4] hover:border-[#9AA77C]'
                      }`}
                    >
                      ذكر (طالب)
                    </button>
                    <button
                      type="button"
                      role="radio"
                      aria-checked={gender === 'female'}
                      onClick={() => {
                        setGender('female')
                        if (error?.includes('النوع')) setError(null)
                      }}
                      className={`py-2.5 px-3 min-h-[46px] rounded-[18px] border text-[14px] font-semibold transition-colors cursor-pointer ${
                        gender === 'female'
                          ? 'bg-[#35482A] text-[#F6F1E3] border-[#35482A]'
                          : 'bg-[#F6F1E3] text-[#35482A] border-[#EADFC4] hover:border-[#9AA77C]'
                      }`}
                    >
                      أنثى (طالبة)
                    </button>
                  </div>
                </div>
              </>
            )}

            <div className="space-y-1.5">
              <label
                htmlFor="auth-phone"
                className="block text-[13px] font-semibold text-[#35482A]"
              >
                رقم الموبايل
              </label>
              <div className="relative">
                <Phone className="w-4 h-4 text-[#5E7040] absolute right-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="auth-phone"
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
                  className="w-full pr-10 pl-4 py-2.5 min-h-[46px] rounded-[16px] border border-[#EADFC4] bg-[#F6F1E3]/60 focus:bg-[#FFFDF6] focus:border-[#5E7040] outline-none text-[15px] text-[#35482A] text-right"
                />
              </div>
            </div>

            {tab === 'forgot' ? (
              <div className="space-y-1.5">
                <label
                  htmlFor="auth-reset-note"
                  className="block text-[13px] font-semibold text-[#35482A]"
                >
                  ملاحظة لإدارة المنصة (اختياري)
                </label>
                <input
                  id="auth-reset-note"
                  type="text"
                  value={resetNote}
                  onChange={(e) => setResetNote(e.target.value)}
                  placeholder="مثال: الاسم المسجل أو وسيلة التواصل"
                  className="w-full px-4 py-2.5 min-h-[46px] rounded-[16px] border border-[#EADFC4] bg-[#F6F1E3]/60 focus:bg-[#FFFDF6] focus:border-[#5E7040] outline-none text-[15px] text-[#35482A]"
                />
              </div>
            ) : (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="auth-password"
                    className="block text-[13px] font-semibold text-[#35482A]"
                  >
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
                      className="text-[13px] font-semibold text-[#5A2A12] hover:underline cursor-pointer"
                    >
                      نسيت كلمة المرور؟
                    </button>
                  )}
                </div>
                <div className="relative">
                  <KeyRound className="w-4 h-4 text-[#5E7040] absolute right-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="auth-password"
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
                    className="w-full pr-10 pl-4 py-2.5 min-h-[46px] rounded-[16px] border border-[#EADFC4] bg-[#F6F1E3]/60 focus:bg-[#FFFDF6] focus:border-[#5E7040] outline-none text-[15px] text-[#35482A]"
                  />
                </div>

                <label className="flex items-center gap-2 pt-1 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    className="w-4 h-4 accent-[#35482A] rounded cursor-pointer"
                  />
                  <span className="text-[13px] font-medium text-[#5E7040]">
                    تذكر رقم الموبايل وبقاء الجلسة نشطة
                  </span>
                </label>
              </div>
            )}

            <button
              type="submit"
              disabled={isLoading}
              className="w-full py-3 min-h-[48px] rounded-[24px] bg-[#35482A] text-[#F6F1E3] font-semibold text-[15px] hover:opacity-95 disabled:opacity-60 transition-opacity flex items-center justify-center gap-2 cursor-pointer"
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
