import { useCallback, useEffect, useState } from 'react'
import { ExternalLink, Sparkles } from 'lucide-react'
import { supabase } from '../lib/supabase'
import type { PlatformAlert, PlatformAlertLink } from '../types/database'

interface PlatformAlertCardProps {
  title: string
  message: string
  bgColor: string
  textColor: string
  accentColor: string
  links: PlatformAlertLink[]
}

export function PlatformAlertCard({
  title,
  message,
  bgColor,
  textColor,
  accentColor,
  links,
}: PlatformAlertCardProps) {
  const safeLinks = (links ?? []).filter((l) =>
    /^https?:\/\//i.test((l.url ?? '').trim())
  )

  return (
    <div
      style={{
        backgroundColor: bgColor || '#0F5132',
        color: textColor || '#FAF8F5',
        borderColor: accentColor || '#D4AF37',
      }}
      className="relative overflow-hidden rounded-3xl border-2 px-5 py-6 sm:px-8 sm:py-7 shadow-md transition-all text-center"
    >
      {/* Subtle decorative corner glow */}
      <div
        style={{ backgroundColor: accentColor || '#D4AF37' }}
        className="pointer-events-none absolute -top-12 -right-12 w-36 h-36 rounded-full opacity-10 blur-2xl"
      />
      <div
        style={{ backgroundColor: accentColor || '#D4AF37' }}
        className="pointer-events-none absolute -bottom-12 -left-12 w-36 h-36 rounded-full opacity-10 blur-2xl"
      />

      <div className="relative z-10 max-w-2xl mx-auto flex flex-col items-center space-y-3">
        {/* Official Platform Attribution Pill (No personal name) */}
        <div
          style={{
            borderColor: accentColor || '#D4AF37',
          }}
          className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full border text-xs font-extrabold tracking-wide bg-black/10 backdrop-blur-2xs"
        >
          <img
            src="/siraj-logo.png"
            alt="سراج"
            className="w-4 h-4 rounded-sm object-contain"
          />
          <span>تنبيه رسمي • منصة سراج</span>
          <Sparkles
            style={{ color: accentColor || '#D4AF37' }}
            className="w-3.5 h-3.5"
          />
        </div>

        {/* Centered Title */}
        <h2 className="text-lg sm:text-2xl font-extrabold leading-snug">
          {title}
        </h2>

        {/* Centered Details Below Title */}
        {message && (
          <p className="text-sm sm:text-base leading-relaxed whitespace-pre-line opacity-95 max-w-xl">
            {message}
          </p>
        )}

        {/* Centered Action Links / Buttons */}
        {safeLinks.length > 0 && (
          <div className="pt-2 flex flex-wrap items-center justify-center gap-2.5">
            {safeLinks.map((lnk) => (
              <a
                key={lnk.id}
                href={lnk.url.trim()}
                target="_blank"
                rel="noopener noreferrer"
                style={{
                  backgroundColor: accentColor || '#D4AF37',
                  color: '#1E293B',
                }}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[42px] rounded-xl text-xs sm:text-sm font-extrabold shadow-xs hover:opacity-90 transition-opacity"
              >
                <span>{lnk.label}</span>
                <ExternalLink className="w-4 h-4 shrink-0" />
              </a>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

export function PlatformAlertBanner({
  refreshTrigger = 0,
}: {
  refreshTrigger?: number
}) {
  const [alerts, setAlerts] = useState<PlatformAlert[]>([])

  const fetchActiveAlerts = useCallback(async () => {
    if (!supabase) return
    const nowIso = new Date().toISOString()

    const { data, error } = await supabase
      .from('platform_alerts')
      .select('*')
      .eq('is_active', true)
      .or(`expires_at.is.null,expires_at.gt.${nowIso}`)
      .order('created_at', { ascending: false })

    if (!error && data) {
      setAlerts(data as PlatformAlert[])
    }
  }, [])

  useEffect(() => {
    void fetchActiveAlerts()
  }, [fetchActiveAlerts, refreshTrigger])

  useEffect(() => {
    if (!supabase) return
    const channel = supabase
      .channel('platform-alerts-live')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'platform_alerts' },
        () => {
          void fetchActiveAlerts()
        }
      )
      .subscribe()

    return () => {
      void supabase?.removeChannel(channel)
    }
  }, [fetchActiveAlerts])

  if (alerts.length === 0) return null

  return (
    <div className="space-y-3" aria-label="تنبيهات منصة سراج الرسمية">
      {alerts.map((item) => (
        <PlatformAlertCard
          key={item.id}
          title={item.title}
          message={item.message}
          bgColor={item.bg_color}
          textColor={item.text_color}
          accentColor={item.accent_color}
          links={item.links ?? []}
        />
      ))}
    </div>
  )
}
