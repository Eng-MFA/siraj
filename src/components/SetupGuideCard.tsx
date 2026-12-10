import { Database, FileCode2, KeyRound, ShieldCheck } from 'lucide-react'
import { BrandLogo } from './BrandLogo'

export function SetupGuideCard() {
  return (
    <div className="min-h-screen islamic-watermark flex items-center justify-center p-4 sm:p-8">
      <div className="max-w-2xl w-full bg-white/95 backdrop-blur rounded-3xl border border-[#C59B27]/35 shadow-xl p-6 sm:p-8 space-y-6">
        <div className="flex items-center justify-between flex-wrap gap-4 border-b border-slate-100 pb-5">
          <BrandLogo size="lg" showSubtitle />
          <span className="px-3 py-1.5 rounded-full text-xs font-bold bg-amber-50 text-amber-800 border border-amber-200">
            إعداد البيئة الأولي (.env)
          </span>
        </div>

        <div className="space-y-2">
          <h1 className="text-xl font-bold text-[#1E293B]">
            مرحباً بك في منصة سراج — خطوات الربط مع Supabase
          </h1>
          <p className="text-sm text-slate-600 leading-relaxed">
            لم يتم العثور على مفاتيح الاتصال بـ Supabase (`VITE_SUPABASE_URL` و
            `VITE_SUPABASE_ANON_KEY`). اتبع الخطوات التالية المجانية تماماً لتشغيل المنصة:
          </p>
        </div>

        <ol className="space-y-3 text-sm">
          <li className="flex items-start gap-3 p-3.5 rounded-2xl bg-[#FAF8F5] border border-slate-200/70">
            <Database className="w-5 h-5 text-[#0F5132] shrink-0 mt-0.5" />
            <div>
              <p className="font-bold text-[#1E293B]">1. تشغيل ملف قاعدة البيانات</p>
              <p className="text-slate-600 mt-0.5">
                افتح <strong>SQL Editor</strong> في مشروعك المجاني على Supabase ونفّذ محتوى
                ملف <code className="px-1.5 py-0.5 bg-white rounded border text-xs">supabase_schema.sql</code>.
              </p>
            </div>
          </li>

          <li className="flex items-start gap-3 p-3.5 rounded-2xl bg-[#FAF8F5] border border-slate-200/70">
            <ShieldCheck className="w-5 h-5 text-[#0F5132] shrink-0 mt-0.5" />
            <div>
              <p className="font-bold text-[#1E293B]">2. تعطيل تأكيد البريد الإلكتروني</p>
              <p className="text-slate-600 mt-0.5">
                من <strong>Authentication &rarr; Providers &rarr; Email</strong> قم بتعطيل{' '}
                <strong>Confirm email</strong> لتسجيل الدخول الفوري برقم الموبايل بدون تكلفة SMS.
              </p>
            </div>
          </li>

          <li className="flex items-start gap-3 p-3.5 rounded-2xl bg-[#FAF8F5] border border-slate-200/70">
            <KeyRound className="w-5 h-5 text-[#0F5132] shrink-0 mt-0.5" />
            <div>
              <p className="font-bold text-[#1E293B]">3. إضافة مفاتيح المشروع في ملف .env</p>
              <p className="text-slate-600 mt-0.5">
                انسخ <code className="px-1.5 py-0.5 bg-white rounded border text-xs">.env.example</code>{' '}
                إلى <code className="px-1.5 py-0.5 bg-white rounded border text-xs">.env</code> وضع
                الرابط والمفتاح العام من <strong>Project Settings &rarr; API</strong> ثم أعد تشغيل
                الخادم.
              </p>
            </div>
          </li>
        </ol>

        <div className="bg-slate-900 text-emerald-200 rounded-2xl p-4 text-xs font-mono text-left dir-ltr overflow-x-auto flex items-center gap-3">
          <FileCode2 className="w-5 h-5 text-[#D4AF37] shrink-0" />
          <pre className="leading-relaxed">
{`VITE_SUPABASE_URL=https://your-project-id.supabase.co
VITE_SUPABASE_ANON_KEY=your-supabase-anon-key`}
          </pre>
        </div>
      </div>
    </div>
  )
}
