import type { ReactNode } from 'react'
import { AlertTriangle, RotateCcw } from 'lucide-react'

interface PageHeaderProps {
  title: string
  subtitle?: string
  icon?: ReactNode
  badge?: ReactNode
  actions?: ReactNode
}

export function PageHeader({
  title,
  subtitle,
  icon,
  badge,
  actions,
}: PageHeaderProps) {
  return (
    <div className="bg-white rounded-3xl border border-[#E5E2D9] shadow-2xs p-4 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
      <div className="flex items-start sm:items-center gap-3.5 min-w-0">
        {icon && (
          <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-2xl bg-emerald-50 text-[#145B36] border border-emerald-200/80 flex items-center justify-center shrink-0">
            {icon}
          </div>
        )}
        <div className="min-w-0 space-y-1">
          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className="text-lg sm:text-2xl font-extrabold text-[#202B24] leading-snug">
              {title}
            </h1>
            {badge}
          </div>
          {subtitle && (
            <p className="text-sm text-[#526058] leading-relaxed">{subtitle}</p>
          )}
        </div>
      </div>

      {actions && (
        <div className="flex items-center gap-2.5 flex-wrap shrink-0">
          {actions}
        </div>
      )}
    </div>
  )
}

interface StatCardProps {
  label: string
  value: number | string
  helper?: string
  icon?: ReactNode
  tone?: 'emerald' | 'gold' | 'sky' | 'rose' | 'neutral'
  active?: boolean
  onClick?: () => void
}

const STAT_TONES: Record<
  NonNullable<StatCardProps['tone']>,
  { card: string; iconBg: string; value: string; activeRing: string }
> = {
  emerald: {
    card: 'bg-white border-[#E5E2D9]',
    iconBg: 'bg-emerald-50 text-[#145B36]',
    value: 'text-[#145B36]',
    activeRing: 'border-[#145B36] ring-2 ring-[#145B36]/20 bg-emerald-50/40',
  },
  gold: {
    card: 'bg-white border-[#E5E2D9]',
    iconBg: 'bg-amber-50 text-[#B4690E]',
    value: 'text-[#B4690E]',
    activeRing: 'border-[#C6A334] ring-2 ring-[#C6A334]/25 bg-amber-50/40',
  },
  sky: {
    card: 'bg-white border-[#E5E2D9]',
    iconBg: 'bg-sky-50 text-sky-800',
    value: 'text-sky-900',
    activeRing: 'border-sky-600 ring-2 ring-sky-600/20 bg-sky-50/40',
  },
  rose: {
    card: 'bg-white border-[#E5E2D9]',
    iconBg: 'bg-rose-50 text-[#C62828]',
    value: 'text-[#C62828]',
    activeRing: 'border-[#C62828] ring-2 ring-[#C62828]/20 bg-rose-50/40',
  },
  neutral: {
    card: 'bg-white border-[#E5E2D9]',
    iconBg: 'bg-slate-100 text-[#202B24]',
    value: 'text-[#202B24]',
    activeRing: 'border-[#145B36] ring-2 ring-[#145B36]/20 bg-[#F8F7F3]',
  },
}

export function StatCard({
  label,
  value,
  helper,
  icon,
  tone = 'neutral',
  active = false,
  onClick,
}: StatCardProps) {
  const styles = STAT_TONES[tone]
  const content = (
    <>
      <div className="flex items-center justify-between gap-2 w-full">
        <span className="text-xs sm:text-sm font-semibold text-[#526058] leading-snug">
          {label}
        </span>
        {icon && (
          <span
            className={`w-8 h-8 sm:w-9 sm:h-9 rounded-xl flex items-center justify-center shrink-0 ${styles.iconBg}`}
          >
            {icon}
          </span>
        )}
      </div>
      <div className={`text-xl sm:text-3xl font-extrabold font-mono ${styles.value}`}>
        {value}
      </div>
      {helper && <p className="text-xs sm:text-sm text-[#526058]">{helper}</p>}
    </>
  )

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        aria-pressed={active}
        className={`w-full text-right rounded-2xl border p-3.5 sm:p-5 min-h-[98px] sm:min-h-[112px] flex flex-col justify-between gap-2 transition-all shadow-2xs hover:border-[#C6A334] cursor-pointer ${
          active ? styles.activeRing : styles.card
        }`}
      >
        {content}
      </button>
    )
  }

  return (
    <div
      className={`rounded-2xl border p-3.5 sm:p-5 min-h-[98px] sm:min-h-[112px] flex flex-col justify-between gap-2 shadow-2xs ${styles.card}`}
    >
      {content}
    </div>
  )
}

interface StatusBadgeProps {
  label: string
  badgeClass: string
  dotColor?: string
  icon?: ReactNode
}

export function StatusBadge({
  label,
  badgeClass,
  dotColor,
  icon,
}: StatusBadgeProps) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs sm:text-[13px] font-bold border leading-tight ${badgeClass}`}
    >
      {icon ? (
        icon
      ) : dotColor ? (
        <span className={`w-2 h-2 rounded-full shrink-0 ${dotColor}`} aria-hidden="true" />
      ) : null}
      <span>{label}</span>
    </span>
  )
}

interface EmptyStateProps {
  icon?: ReactNode
  title: string
  description?: string
  action?: ReactNode
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: EmptyStateProps) {
  return (
    <div className="bg-white rounded-3xl border border-dashed border-[#C9C3B5] p-8 sm:p-10 text-center flex flex-col items-center justify-center gap-3">
      {icon && (
        <div className="w-14 h-14 rounded-2xl bg-[#F8F7F3] border border-[#E5E2D9] text-[#526058] flex items-center justify-center">
          {icon}
        </div>
      )}
      <h3 className="text-base sm:text-lg font-bold text-[#202B24]">{title}</h3>
      {description && (
        <p className="text-sm text-[#526058] max-w-md leading-relaxed">
          {description}
        </p>
      )}
      {action && <div className="pt-2">{action}</div>}
    </div>
  )
}

interface ErrorStateProps {
  title?: string
  message: string
  onRetry?: () => void
}

export function ErrorState({
  title = 'تعذر تحميل البيانات',
  message,
  onRetry,
}: ErrorStateProps) {
  return (
    <div
      role="alert"
      className="bg-rose-50/70 rounded-3xl border border-rose-200 p-6 sm:p-8 text-center flex flex-col items-center justify-center gap-3"
    >
      <div className="w-12 h-12 rounded-2xl bg-rose-100 text-[#C62828] flex items-center justify-center">
        <AlertTriangle className="w-6 h-6" />
      </div>
      <h3 className="text-base sm:text-lg font-bold text-[#8E1B1B]">{title}</h3>
      <p className="text-sm text-[#526058] max-w-md leading-relaxed">{message}</p>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="mt-1 inline-flex items-center gap-2 px-5 py-2.5 min-h-[44px] rounded-xl bg-[#145B36] text-white text-sm font-bold hover:bg-[#1D7548] transition-colors cursor-pointer"
        >
          <RotateCcw className="w-4 h-4" />
          إعادة المحاولة
        </button>
      )}
    </div>
  )
}

interface ProgressBarProps {
  value: number
  label: string
  size?: 'sm' | 'md'
}

export function ProgressBar({ value, label, size = 'md' }: ProgressBarProps) {
  const safe = Math.min(100, Math.max(0, Math.round(value)))
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuenow={safe}
      aria-valuemin={0}
      aria-valuemax={100}
      className={`w-full rounded-full bg-[#ECE9E1] overflow-hidden ${
        size === 'sm' ? 'h-2' : 'h-3'
      }`}
    >
      <div
        className="h-full rounded-full bg-gradient-to-l from-[#145B36] to-[#C6A334] transition-all duration-300"
        style={{ width: `${safe}%` }}
      />
    </div>
  )
}

export function PageLoadingSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="جاري تحميل الصفحة">
      <div className="h-24 rounded-3xl bg-white border border-[#E5E2D9] animate-pulse" />
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {[1, 2, 3, 4].map((i) => (
          <div
            key={i}
            className="h-28 rounded-2xl bg-white border border-[#E5E2D9] animate-pulse"
          />
        ))}
      </div>
      <div className="h-64 rounded-3xl bg-white border border-[#E5E2D9] animate-pulse" />
    </div>
  )
}
