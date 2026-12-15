import {
  Award,
  BookCheck,
  Clock,
  Flame,
  GraduationCap,
  MessageSquareText,
  Sparkles,
} from 'lucide-react'
import type { Lesson, Profile, StudentGrade, Submission } from '../types/database'
import {
  EXPIRED_AUDIO_NOTICE,
  formatArabicDate,
  formatDuration,
  ROLE_META,
  STATUS_META,
} from '../utils/formatters'
import { AnnouncementsBanner } from './AnnouncementsBanner'
import { WaveformPlayer } from './WaveformPlayer'

interface StudentDashboardProps {
  currentUser: Profile
  lessons: Lesson[]
  submissions: Submission[]
  grades: StudentGrade[]
  isLoading: boolean
  announcementRefreshKey: number
  onGoToLessons: () => void
}

function formatStreakLabel(streak: number): string {
  if (streak <= 0) {
    return 'ابدأ سلسلتك اليومية بإكمال درس (٧٠٪) أو إرسال تلاوة'
  }
  if (streak === 1) return 'مستمر منذ يوم واحد'
  if (streak === 2) return 'مستمر منذ يومين متتاليين'
  if (streak >= 3 && streak <= 10) return `مستمر منذ ${streak} أيام متتالية`
  return `مستمر منذ ${streak} يوماً متتالياً`
}

export function StudentDashboard({
  currentUser,
  lessons,
  submissions,
  grades,
  isLoading,
  announcementRefreshKey,
  onGoToLessons,
}: StudentDashboardProps) {
  const streak = currentUser.current_streak ?? 0
  const completedLessonsCount = new Set([
    ...submissions.filter((s) => s.status === 'approved').map((s) => s.lesson_id),
    ...grades.filter((g) => g.status === 'approved').map((g) => g.lesson_id),
  ]).size

  const totalLessons = lessons.length
  const progressPct =
    totalLessons > 0
      ? Math.min(100, Math.round((completedLessonsCount / totalLessons) * 100))
      : 0

  return (
    <div className="space-y-6">
      <AnnouncementsBanner refreshTrigger={announcementRefreshKey} />

      {/* Daily Streak Banner */}
      <div className="bg-gradient-to-l from-amber-50 via-[#FAF8F5] to-emerald-50/70 rounded-3xl border-2 border-[#D4AF37]/60 px-5 py-4 shadow-xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-[#0F5132] text-[#FDE68A] flex items-center justify-center shadow-sm shrink-0">
            <Flame className="w-6 h-6 text-[#D4AF37]" />
          </div>
          <div>
            <p className="text-xs font-bold text-[#0F5132]">
              سلسلة الإنجاز اليومي
            </p>
            <p className="text-base sm:text-lg font-extrabold text-[#1E293B] mt-0.5">
              🔥 {formatStreakLabel(streak)}
            </p>
          </div>
        </div>

        <div className="inline-flex items-center gap-2 px-4 py-2 rounded-2xl bg-white border border-[#D4AF37]/50 shadow-2xs self-end sm:self-center">
          <span className="text-2xl font-extrabold text-[#0F5132] font-mono">
            {streak}
          </span>
          <span className="text-xs font-bold text-slate-600">
            {streak === 1 ? 'يوم' : 'أيام'}
          </span>
        </div>
      </div>

      {/* Progress & Points Header Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="md:col-span-2 bg-white rounded-3xl border border-slate-200 shadow-xs p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-extrabold text-[#1E293B]">
                تقدمك في منهج التجويد
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                أنجزت {completedLessonsCount} من أصل {totalLessons} دروس معتمدة
              </p>
            </div>
            <span className="text-xl font-extrabold text-[#0F5132]">
              {progressPct}%
            </span>
          </div>

          <div className="h-3.5 w-full rounded-full bg-slate-100 overflow-hidden border border-slate-200/70">
            <div
              className="h-full rounded-full bg-gradient-to-l from-[#0F5132] to-[#C59B27] transition-all duration-500"
              style={{ width: `${progressPct}%` }}
            />
          </div>

          <div className="flex items-center justify-between flex-wrap gap-2 pt-1">
            <span className="text-xs text-slate-600 flex items-center gap-1.5">
              <BookCheck className="w-4 h-4 text-[#0F5132]" />
              كل تلاوة معتمدة تمنحك +١٠ نقاط تشجيعية ودرجة محفوظة دائماً
            </span>
            <button
              type="button"
              onClick={onGoToLessons}
              className="text-xs font-bold text-[#0F5132] hover:underline"
            >
              الانتقال إلى الدروس &larr;
            </button>
          </div>
        </div>

        <div className="bg-gradient-to-bl from-[#0F5132] to-[#145A32] text-white rounded-3xl p-5 sm:p-6 shadow-md border border-[#C59B27]/40 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-emerald-100">مجموع النقاط</span>
            <div className="w-10 h-10 rounded-xl bg-white/15 flex items-center justify-center">
              <Award className="w-5 h-5 text-[#FDE68A]" />
            </div>
          </div>
          <div className="my-2">
            <span className="text-4xl font-extrabold text-[#FDE68A]">
              {currentUser.points}
            </span>
            <span className="text-sm text-emerald-100 mr-2">نقطة</span>
          </div>
          <p className="text-xs text-emerald-100/90 flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-[#D4AF37]" />
            استمر في التلاوة والتطبيق المتقن
          </p>
        </div>
      </div>

      {/* Permanent Student Grades Record (Preserved even after audio/submission deletion) */}
      <div className="bg-white rounded-3xl border border-[#C59B27]/40 shadow-xs p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between flex-wrap gap-2 border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2">
            <GraduationCap className="w-5 h-5 text-[#0F5132]" />
            <h3 className="text-lg font-bold text-[#1E293B]">
              سجل درجاتي في الدروس ({grades.length})
            </h3>
          </div>
          <span className="text-xs text-slate-500">
            الدرجات محفوظة بشكل دائم حتى بعد حذف التسجيل الصوتي
          </span>
        </div>

        {grades.length === 0 ? (
          <p className="text-sm text-slate-500 py-6 text-center bg-[#FAF8F5] rounded-2xl">
            لم تُرصد درجات لدروسك بعد.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-right border-collapse min-w-[600px]">
              <thead>
                <tr className="border-b border-slate-200 text-xs text-slate-500">
                  <th className="py-2.5 px-3 font-bold">الدرس</th>
                  <th className="py-2.5 px-3 font-bold">الدرجة</th>
                  <th className="py-2.5 px-3 font-bold">التقييم</th>
                  <th className="py-2.5 px-3 font-bold">المصحح</th>
                  <th className="py-2.5 px-3 font-bold">ملاحظات</th>
                  <th className="py-2.5 px-3 font-bold">التاريخ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {grades.map((g) => {
                  const meta = STATUS_META[g.status]
                  return (
                    <tr key={g.id} className="hover:bg-[#FAF8F5]/70">
                      <td className="py-3 px-3 font-bold text-[#1E293B]">
                        {g.lesson?.title || 'درس'}
                      </td>
                      <td className="py-3 px-3 font-mono font-extrabold text-[#0F5132]">
                        {g.score} / {g.max_score}
                      </td>
                      <td className="py-3 px-3">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold border ${meta.badgeClass}`}
                        >
                          {meta.label}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-xs text-slate-600">
                        {g.grader?.full_name || 'الشيخ'}
                      </td>
                      <td className="py-3 px-3 text-xs text-slate-600 max-w-[220px]">
                        {g.notes || '—'}
                      </td>
                      <td className="py-3 px-3 text-xs text-slate-500">
                        {formatArabicDate(g.graded_at)}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Submissions List */}
      <div className="bg-white rounded-3xl border border-slate-200 shadow-xs p-5 sm:p-6 space-y-5">
        <div className="flex items-center justify-between flex-wrap gap-2 border-b border-slate-100 pb-4">
          <h3 className="text-lg font-bold text-[#1E293B]">
            سجل تلاواتي المرسلة ({submissions.length})
          </h3>
        </div>

        {isLoading ? (
          <div className="space-y-4">
            {[1, 2].map((n) => (
              <div key={n} className="h-32 rounded-2xl bg-slate-100 animate-pulse" />
            ))}
          </div>
        ) : submissions.length === 0 ? (
          <div className="text-center py-10 space-y-3 bg-[#FAF8F5] rounded-2xl border border-dashed border-slate-300">
            <p className="text-sm font-semibold text-slate-600">
              لا توجد تسجيلات صوتية حالياً.
            </p>
            <button
              type="button"
              onClick={onGoToLessons}
              className="inline-flex items-center justify-center px-5 py-2.5 min-h-[44px] rounded-xl bg-[#0F5132] text-white text-sm font-bold hover:bg-[#145A32] transition-colors"
            >
              تصفح الدروس وسجّل تلاوتك
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            {submissions.map((sub) => {
              const statusInfo = STATUS_META[sub.status]
              const reviewerRoleLabel =
                sub.reviewer_role && sub.reviewer_role in ROLE_META
                  ? ROLE_META[sub.reviewer_role as keyof typeof ROLE_META].label
                  : 'المصحح'

              return (
                <div
                  key={sub.id}
                  className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 space-y-4 shadow-2xs"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="space-y-1">
                      <h4 className="font-bold text-base text-[#1E293B]">
                        {sub.lesson?.title || 'درس تجويد'}
                      </h4>
                      <p className="text-xs text-slate-500">
                        أُرسلت في {formatArabicDate(sub.created_at)} • المدة{' '}
                        {formatDuration(sub.duration_seconds)}
                        {sub.score !== null && ` • الدرجة: ${sub.score}/100`}
                      </p>
                    </div>

                    <span
                      className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full text-xs font-bold border self-start sm:self-center ${statusInfo.badgeClass}`}
                    >
                      <span className={`w-2 h-2 rounded-full ${statusInfo.dotColor}`} />
                      {statusInfo.label}
                    </span>
                  </div>

                  {sub.audio_expired ? (
                    <div className="flex items-center gap-2.5 px-4 py-3 rounded-2xl bg-[#FAF8F5] border border-slate-200 text-xs sm:text-sm text-slate-600 font-medium">
                      <Clock className="w-4 h-4 text-[#C59B27] shrink-0" />
                      <span>{EXPIRED_AUDIO_NOTICE}</span>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {sub.audio_url && (
                        <WaveformPlayer
                          audioSource={sub.audio_url}
                          label="تسجيل تلاوتك"
                          comments={sub.timestamp_comments ?? []}
                          allowSpeedControl
                        />
                      )}

                      {sub.teacher_audio_url && (
                        <WaveformPlayer
                          audioSource={sub.teacher_audio_url}
                          label={`الرد الصوتي من ${sub.reviewer?.full_name || reviewerRoleLabel}`}
                          height={46}
                          compact
                        />
                      )}
                    </div>
                  )}

                  {(sub.teacher_notes ||
                    (sub.audio_expired &&
                      (sub.timestamp_comments?.length ?? 0) > 0)) && (
                    <div className="rounded-2xl bg-emerald-50/50 border border-emerald-200/70 p-4 space-y-2.5">
                      <div className="flex items-center justify-between flex-wrap gap-2">
                        <div className="flex items-center gap-2 text-xs font-bold text-[#0F5132]">
                          <MessageSquareText className="w-4 h-4 text-[#C59B27]" />
                          <span>
                            ملاحظات {sub.reviewer?.full_name || reviewerRoleLabel}
                          </span>
                        </div>
                        {sub.reviewed_at && (
                          <span className="text-[11px] text-slate-500">
                            تاريخ التصحيح: {formatArabicDate(sub.reviewed_at)}
                          </span>
                        )}
                      </div>

                      {sub.teacher_notes && (
                        <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-line">
                          {sub.teacher_notes}
                        </p>
                      )}

                      {sub.audio_expired &&
                        sub.timestamp_comments &&
                        sub.timestamp_comments.length > 0 && (
                          <div className="pt-2 border-t border-emerald-200/60 space-y-1">
                            <p className="text-xs font-bold text-slate-600">
                              الملاحظات الزمنية المحفوظة:
                            </p>
                            <ul className="space-y-1 text-xs text-slate-700">
                              {sub.timestamp_comments.map((tc, i) => (
                                <li key={i} className="flex items-center gap-2">
                                  <span className="font-mono font-bold text-[#0F5132]">
                                    {formatDuration(tc.time)}
                                  </span>
                                  <span>— {tc.comment}</span>
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
