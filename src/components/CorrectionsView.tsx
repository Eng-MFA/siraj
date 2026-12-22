import { useMemo, useState } from 'react'
import {
  Award,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  MessageSquareText,
  Mic,
  RotateCcw,
  Search,
  Sparkles,
  X,
} from 'lucide-react'
import type { Profile, StudentGrade, Submission } from '../types/database'
import {
  EXPIRED_AUDIO_NOTICE,
  formatArabicDate,
  formatDuration,
  ROLE_META,
  STATUS_META,
} from '../utils/formatters'
import { EmptyState, PageHeader, StatCard, StatusBadge } from './ui/Primitives'
import { WaveformPlayer } from './WaveformPlayer'

interface CorrectionsViewProps {
  currentUser: Profile
  submissions: Submission[]
  grades: StudentGrade[]
  isLoading: boolean
  onGoToAssignments: (lessonId?: string) => void
}

type CorrectionFilter = 'all' | 'approved' | 'needs_revision' | 'pending'

export function CorrectionsView({
  currentUser,
  submissions,
  grades,
  isLoading,
  onGoToAssignments,
}: CorrectionsViewProps) {
  const [filter, setFilter] = useState<CorrectionFilter>('all')
  const [searchQuery, setSearchQuery] = useState('')
  const [seekRequests, setSeekRequests] = useState<
    Record<string, { time: number; nonce: number }>
  >({})

  const counts = useMemo(
    () => ({
      total: submissions.length,
      approved: submissions.filter((s) => s.status === 'approved').length,
      needsRevision: submissions.filter((s) => s.status === 'needs_revision')
        .length,
      pending: submissions.filter(
        (s) => s.status === 'pending' || s.status === 'supervisor_checked'
      ).length,
    }),
    [submissions]
  )

  const filteredSubmissions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    return submissions.filter((s) => {
      if (filter === 'approved' && s.status !== 'approved') return false
      if (filter === 'needs_revision' && s.status !== 'needs_revision') {
        return false
      }
      if (
        filter === 'pending' &&
        s.status !== 'pending' &&
        s.status !== 'supervisor_checked'
      ) {
        return false
      }
      if (q) {
        const title = (s.lesson?.title ?? '').toLowerCase()
        const reviewer = (s.reviewer?.full_name ?? '').toLowerCase()
        if (!title.includes(q) && !reviewer.includes(q)) return false
      }
      return true
    })
  }, [submissions, filter, searchQuery])

  const triggerSeek = (subId: string, time: number) => {
    setSeekRequests((prev) => ({
      ...prev,
      [subId]: { time, nonce: (prev[subId]?.nonce ?? 0) + 1 },
    }))
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="تصحيحاتي وسجل الدرجات"
        subtitle="استمع إلى ردود الشيخ وملاحظاته الدقيقة بالتوقيت واطّلع على درجاتك المحفوظة دائماً"
        icon={<ClipboardCheck className="w-6 h-6" />}
        badge={
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-50 border border-[#C6A334]/60 text-[#8B6914] text-sm font-bold">
            <Award className="w-4 h-4 text-[#C6A334]" />
            {currentUser.points} نقطة
          </span>
        }
      />

      {/* Clickable Summary Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <StatCard
          label="إجمالي التسليمات"
          value={counts.total}
          tone="neutral"
          active={filter === 'all'}
          onClick={() => setFilter('all')}
          icon={<Mic className="w-4 h-4" />}
        />
        <StatCard
          label="تم التصحيح (معتمد)"
          value={counts.approved}
          tone="emerald"
          active={filter === 'approved'}
          onClick={() => setFilter('approved')}
          icon={<CheckCircle2 className="w-4 h-4" />}
        />
        <StatCard
          label="قيد التصحيح"
          value={counts.pending}
          tone="gold"
          active={filter === 'pending'}
          onClick={() => setFilter('pending')}
          icon={<Clock className="w-4 h-4" />}
        />
        <StatCard
          label="يحتاج إعادة تسليم"
          value={counts.needsRevision}
          tone="rose"
          active={filter === 'needs_revision'}
          onClick={() => setFilter('needs_revision')}
          icon={<RotateCcw className="w-4 h-4" />}
        />
      </div>

      {/* Permanent Grades Record (Desktop table + Mobile cards) */}
      <section className="bg-white rounded-3xl border border-[#C6A334]/45 shadow-2xs p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between flex-wrap gap-2 border-b border-[#EFECE4] pb-3">
          <div className="flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-[#C6A334]" />
            <h2 className="text-lg font-extrabold text-[#202B24]">
              سجل الدرجات الدائم ({grades.length})
            </h2>
          </div>
          <span className="text-xs sm:text-sm text-[#526058]">
            درجاتك محفوظة دائماً حتى بعد حذف التسجيلات الصوتية القديمة
          </span>
        </div>

        {grades.length === 0 ? (
          <EmptyState
            icon={<Award className="w-6 h-6" />}
            title="لم تُرصد درجات لواجبـاتك بعد."
            description="بمجرد أن يصحح الشيخ تلاوتك ستظهر درجتك وتقييمك هنا بشكل دائم."
          />
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-right border-collapse">
                <thead>
                  <tr className="border-b border-[#E5E2D9] text-sm text-[#526058]">
                    <th className="py-3 px-3 font-bold">الواجب / الدرس</th>
                    <th className="py-3 px-3 font-bold">الدرجة</th>
                    <th className="py-3 px-3 font-bold">الحالة</th>
                    <th className="py-3 px-3 font-bold">المصحح</th>
                    <th className="py-3 px-3 font-bold">الملاحظات</th>
                    <th className="py-3 px-3 font-bold">التاريخ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFECE4] text-sm">
                  {grades.map((g) => {
                    const meta = STATUS_META[g.status]
                    return (
                      <tr key={g.id} className="hover:bg-[#F8F7F3]/70">
                        <td className="py-3.5 px-3 font-bold text-[#202B24]">
                          {g.lesson?.title || 'درس تجويد'}
                        </td>
                        <td className="py-3.5 px-3 font-mono font-extrabold text-[#145B36]">
                          {g.score} / {g.max_score}
                        </td>
                        <td className="py-3.5 px-3">
                          <StatusBadge
                            label={meta.label}
                            badgeClass={meta.badgeClass}
                            dotColor={meta.dotColor}
                          />
                        </td>
                        <td className="py-3.5 px-3 text-[#526058]">
                          {g.grader?.full_name || 'الشيخ'}
                        </td>
                        <td className="py-3.5 px-3 text-[#526058] max-w-[260px]">
                          {g.notes || '—'}
                        </td>
                        <td className="py-3.5 px-3 text-[#526058] whitespace-nowrap">
                          {formatArabicDate(g.graded_at)}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Cards */}
            <div className="md:hidden space-y-3">
              {grades.map((g) => {
                const meta = STATUS_META[g.status]
                return (
                  <article
                    key={g.id}
                    className="rounded-2xl border border-[#E5E2D9] bg-[#F8F7F3]/60 p-4 space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="font-bold text-base text-[#202B24]">
                        {g.lesson?.title || 'درس تجويد'}
                      </h3>
                      <span className="font-mono font-extrabold text-base text-[#145B36] shrink-0">
                        {g.score}/{g.max_score}
                      </span>
                    </div>
                    <StatusBadge
                      label={meta.label}
                      badgeClass={meta.badgeClass}
                      dotColor={meta.dotColor}
                    />
                    {g.notes && (
                      <p className="text-sm text-[#202B24] leading-relaxed bg-white rounded-xl p-3 border border-[#E5E2D9]">
                        {g.notes}
                      </p>
                    )}
                    <div className="flex items-center justify-between text-xs text-[#526058] pt-1">
                      <span>المصحح: {g.grader?.full_name || 'الشيخ'}</span>
                      <span>{formatArabicDate(g.graded_at)}</span>
                    </div>
                  </article>
                )
              })}
            </div>
          </>
        )}
      </section>

      {/* Search & Filter for Submissions */}
      {submissions.length > 0 && (
        <div className="bg-white rounded-2xl border border-[#E5E2D9] p-3.5 sm:p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="relative flex-1 md:max-w-md">
            <Search className="w-4 h-4 text-[#526058] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="ابحث باسم الواجب أو اسم الشيخ..."
              aria-label="ابحث في تصحيحاتي"
              className="w-full pr-10 pl-10 py-2.5 min-h-[44px] rounded-xl border border-[#CFCBC0] bg-[#F8F7F3]/60 focus:bg-white focus:border-[#145B36] outline-none text-sm"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="مسح البحث"
                className="absolute left-2 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-[#526058] hover:bg-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { key: 'all', label: 'الكل' },
                { key: 'approved', label: 'تم التصحيح' },
                { key: 'pending', label: 'قيد التصحيح' },
                { key: 'needs_revision', label: 'يحتاج إعادة' },
              ] as const
            ).map((item) => (
              <button
                key={item.key}
                type="button"
                aria-pressed={filter === item.key}
                onClick={() => setFilter(item.key)}
                className={`px-3.5 py-2 min-h-[40px] rounded-xl text-xs sm:text-sm font-bold border transition-colors cursor-pointer ${
                  filter === item.key
                    ? 'bg-[#145B36] text-white border-[#145B36]'
                    : 'bg-[#F8F7F3] text-[#202B24] border-[#E5E2D9] hover:border-[#C6A334]'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Submissions & Feedback Cards */}
      <section className="space-y-4">
        <h2 className="text-lg font-extrabold text-[#202B24]">
          تفاصيل التسليمات والتصحيحات ({filteredSubmissions.length})
        </h2>

        {isLoading ? (
          <div className="space-y-4">
            {[1, 2].map((n) => (
              <div
                key={n}
                className="h-36 rounded-3xl bg-white border border-[#E5E2D9] animate-pulse"
              />
            ))}
          </div>
        ) : submissions.length === 0 ? (
          <EmptyState
            icon={<ClipboardCheck className="w-7 h-7" />}
            title="لم يتم تسليم أي واجب بعد."
            description="انتقل إلى قسم الواجبات لاختيار واجب وتلاوة الآيات المطلوبة وإرسالها للشيخ."
            action={
              <button
                type="button"
                onClick={() => onGoToAssignments()}
                className="inline-flex items-center gap-2 px-5 py-2.5 min-h-[46px] rounded-xl bg-[#145B36] text-white text-sm font-bold hover:bg-[#1D7548] cursor-pointer"
              >
                <Mic className="w-4 h-4 text-[#FDE68A]" />
                الانتقال إلى الواجبات
              </button>
            }
          />
        ) : filteredSubmissions.length === 0 ? (
          <EmptyState
            icon={<Search className="w-7 h-7" />}
            title="لم نجد نتائج مطابقة لبحثك."
            description="غيّر الفلتر أو امسح البحث لعرض جميع التسليمات والتصحيحات."
            action={
              <button
                type="button"
                onClick={() => {
                  setFilter('all')
                  setSearchQuery('')
                }}
                className="px-5 py-2.5 min-h-[44px] rounded-xl bg-[#145B36] text-white text-sm font-bold cursor-pointer"
              >
                إزالة الفلاتر
              </button>
            }
          />
        ) : (
          <div className="space-y-4">
            {filteredSubmissions.map((sub) => {
              const statusInfo = STATUS_META[sub.status]
              const reviewerRoleLabel =
                sub.reviewer_role && sub.reviewer_role in ROLE_META
                  ? ROLE_META[sub.reviewer_role as keyof typeof ROLE_META].label
                  : 'المصحح'

              return (
                <article
                  key={sub.id}
                  className="rounded-3xl border border-[#E5E2D9] bg-white p-5 sm:p-6 space-y-4 shadow-2xs"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="space-y-1">
                      <h3 className="font-extrabold text-base sm:text-lg text-[#202B24]">
                        {sub.lesson?.title || 'واجب تجويد'}
                      </h3>
                      <p className="text-sm text-[#526058]">
                        تاريخ التسليم: {formatArabicDate(sub.created_at)} • المدة{' '}
                        {formatDuration(sub.duration_seconds)}
                        {sub.score !== null && ` • الدرجة: ${sub.score}/100`}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 flex-wrap">
                      <StatusBadge
                        label={statusInfo.label}
                        badgeClass={statusInfo.badgeClass}
                        dotColor={statusInfo.dotColor}
                      />
                      {sub.status === 'needs_revision' && (
                        <button
                          type="button"
                          onClick={() => onGoToAssignments(sub.lesson_id)}
                          className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[42px] rounded-xl bg-[#C62828] text-white text-xs sm:text-sm font-bold hover:bg-[#a61f1f] cursor-pointer"
                        >
                          <RotateCcw className="w-4 h-4" />
                          إعادة تسليم الواجب
                        </button>
                      )}
                    </div>
                  </div>

                  {sub.audio_expired ? (
                    <div className="flex items-center gap-2.5 px-4 py-3.5 rounded-2xl bg-[#F8F7F3] border border-[#E5E2D9] text-sm text-[#526058]">
                      <Clock className="w-4 h-4 text-[#C6A334] shrink-0" />
                      <span>{EXPIRED_AUDIO_NOTICE}</span>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {sub.audio_url && (
                        <WaveformPlayer
                          audioSource={sub.audio_url}
                          label="تسجيل تلاوتك"
                          comments={sub.timestamp_comments ?? []}
                          externalSeekRequest={seekRequests[sub.id] ?? null}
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

                  {sub.status === 'pending' && !sub.teacher_notes && (
                    <p className="text-sm text-[#526058] bg-amber-50/60 border border-amber-200 rounded-2xl px-4 py-3">
                      لم يتم تصحيح هذا الواجب بعد. سيصلك إشعار فور مراجعة الشيخ.
                    </p>
                  )}

                  {(sub.teacher_notes ||
                    (sub.audio_expired &&
                      (sub.timestamp_comments?.length ?? 0) > 0)) && (
                    <div className="rounded-2xl bg-emerald-50/60 border border-emerald-200 p-4 sm:p-5 space-y-2.5">
                      <div className="flex items-center justify-between flex-wrap gap-2">
                        <div className="flex items-center gap-2 text-sm font-bold text-[#145B36]">
                          <MessageSquareText className="w-4 h-4 text-[#C6A334]" />
                          <span>
                            ملاحظات {sub.reviewer?.full_name || reviewerRoleLabel}
                          </span>
                        </div>
                        {sub.reviewed_at && (
                          <span className="text-xs sm:text-sm text-[#526058]">
                            تاريخ التصحيح: {formatArabicDate(sub.reviewed_at)}
                          </span>
                        )}
                      </div>

                      {sub.teacher_notes && (
                        <p className="text-sm sm:text-base text-[#202B24] leading-relaxed whitespace-pre-line">
                          {sub.teacher_notes}
                        </p>
                      )}

                      {sub.timestamp_comments && sub.timestamp_comments.length > 0 && (
                        <div className="pt-2.5 border-t border-emerald-200/80 space-y-2">
                          <p className="text-xs sm:text-sm font-bold text-[#145B36]">
                            الملاحظات الزمنية:
                          </p>
                          <div className="flex flex-wrap gap-2">
                            {sub.timestamp_comments.map((tc, i) => (
                              <button
                                key={i}
                                type="button"
                                disabled={sub.audio_expired}
                                onClick={() => triggerSeek(sub.id, tc.time)}
                                className="inline-flex items-center flex-wrap gap-2 px-3 py-1.5 min-h-[38px] rounded-xl bg-white border border-amber-300 text-xs sm:text-sm text-[#202B24] disabled:cursor-default cursor-pointer"
                              >
                                <span className="font-mono font-bold text-[#145B36]">
                                  {formatDuration(tc.time)}
                                </span>
                                {tc.category && (
                                  <span className="text-xs font-bold text-[#8B6914] bg-amber-50 px-1.5 py-0.5 rounded">
                                    {tc.category}
                                  </span>
                                )}
                                <span>{tc.comment}</span>
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </article>
              )
            })}
          </div>
        )}
      </section>
    </div>
  )
}
