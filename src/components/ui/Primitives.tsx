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
    <div className="bg-[#FFFDF6] rounded-[18px] border border-[#EADFC4] p-4 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
      <div className="flex items-start sm:items-center gap-3.5 min-w-0">
        {icon && (
          <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-[16px] bg-[#F6F1E3] text-[#35482A] border border-[#EADFC4] flex items-center justify-center shrink-0">
            {icon}
          </div>
        )}
        <div className="min-w-0 space-y-1">
          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className="font-display text-2xl sm:text-[28px] font-bold text-[#5A2A12] leading-snug">
              {title}
            </h1>
            {badge}
          </div>
          {subtitle && (
            <p className="text-[14px] sm:text-[15px] text-[#5E7040] leading-relaxed">
              {subtitle}
            </p>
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
    card: 'bg-[#FFFDF6] border-[#EADFC4]',
    iconBg: 'bg-[#F6F1E3] text-[#35482A]',
    value: 'text-[#35482A]',
    activeRing: 'border-[#35482A] ring-2 ring-[#35482A]/20 bg-[#F6F1E3]',
  },
  gold: {
    card: 'bg-[#FFFDF6] border-[#EADFC4]',
    iconBg: 'bg-[#F2BE82]/30 text-[#5A2A12]',
    value: 'text-[#5A2A12]',
    activeRing: 'border-[#5A2A12] ring-2 ring-[#F2BE82]/50 bg-[#FFFDF6]',
  },
  sky: {
    card: 'bg-[#FFFDF6] border-[#EADFC4]',
    iconBg: 'bg-[#9AA77C]/20 text-[#35482A]',
    value: 'text-[#35482A]',
    activeRing: 'border-[#5E7040] ring-2 ring-[#5E7040]/20 bg-[#F6F1E3]',
  },
  rose: {
    card: 'bg-[#FFFDF6] border-[#EADFC4]',
    iconBg: 'bg-[#5A2A12]/10 text-[#5A2A12]',
    value: 'text-[#5A2A12]',
    activeRing: 'border-[#5A2A12] ring-2 ring-[#5A2A12]/20 bg-[#FFFDF6]',
  },
  neutral: {
    card: 'bg-[#FFFDF6] border-[#EADFC4]',
    iconBg: 'bg-[#F6F1E3] text-[#5E7040]',
    value: 'text-[#35482A]',
    activeRing: 'border-[#35482A] ring-2 ring-[#35482A]/20 bg-[#F6F1E3]',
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
        <span className="text-[13px] sm:text-[14px] font-semibold text-[#5E7040] leading-snug">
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
      {helper && <p className="text-[13px] text-[#5E7040]">{helper}</p>}
    </>
  )

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        aria-pressed={active}
        className={`w-full text-right rounded-[18px] border p-3.5 sm:p-5 min-h-[96px] sm:min-h-[108px] flex flex-col justify-between gap-2 transition-all hover:border-[#9AA77C] cursor-pointer ${
          active ? styles.activeRing : styles.card
        }`}
      >
        {content}
      </button>
    )
  }

  return (
    <div
      className={`rounded-[18px] border p-3.5 sm:p-5 min-h-[96px] sm:min-h-[108px] flex flex-col justify-between gap-2 ${styles.card}`}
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
      className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[13px] font-bold border leading-tight ${badgeClass}`}
    >
      {icon ? (
        icon
      ) : dotColor ? (
        <span
          className={`w-2 h-2 rounded-full shrink-0 ${dotColor}`}
          aria-hidden="true"
        />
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
    <div className="bg-[#FFFDF6] rounded-[18px] border border-dashed border-[#EADFC4] p-8 sm:p-10 text-center flex flex-col items-center justify-center gap-3">
      {icon && (
        <div className="w-14 h-14 rounded-2xl bg-[#F6F1E3] border border-[#EADFC4] text-[#5E7040] flex items-center justify-center">
          {icon}
        </div>
      )}
      <h3 className="font-display text-lg font-bold text-[#5A2A12]">{title}</h3>
      {description && (
        <p className="text-[14px] sm:text-[15px] text-[#5E7040] max-w-md leading-relaxed">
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
      className="bg-[#FFFDF6] rounded-[18px] border border-[#5A2A12]/30 p-6 sm:p-8 text-center flex flex-col items-center justify-center gap-3"
    >
      <div className="w-12 h-12 rounded-2xl bg-[#5A2A12]/10 text-[#5A2A12] flex items-center justify-center">
        <AlertTriangle className="w-6 h-6" />
      </div>
      <h3 className="font-display text-lg font-bold text-[#5A2A12]">{title}</h3>
      <p className="text-[14px] text-[#5E7040] max-w-md leading-relaxed">{message}</p>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="mt-1 inline-flex items-center gap-2 px-5 py-2.5 min-h-[46px] rounded-[23px] bg-[#35482A] text-[#F6F1E3] text-[15px] font-semibold hover:opacity-95 transition-opacity cursor-pointer"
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
      className={`w-full rounded-full bg-[#EADFC4] overflow-hidden ${
        size === 'sm' ? 'h-1.5' : 'h-2.5'
      }`}
    >
      <div
        className="h-full rounded-full bg-[#5E7040] transition-all duration-300"
        style={{ width: `${safe}%` }}
      />
    </div>
  )
}

export function PageLoadingSkeleton() {
  return (
    <div className="space-y-5" aria-busy="true" aria-label="جاري تحميل الصفحة">
      <div className="h-24 rounded-[18px] bg-[#FFFDF6] border border-[#EADFC4] animate-pulse" />
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {[1, 2, 3, 4].map((i) => (
          <div
            key={i}
            className="h-28 rounded-[18px] bg-[#FFFDF6] border border-[#EADFC4] animate-pulse"
          />
        ))}
      </div>
      <div className="h-56 rounded-[18px] bg-[#FFFDF6] border border-[#EADFC4] animate-pulse" />
    </div>
  )
}
