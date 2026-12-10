import { useEffect, useRef, useState } from 'react'
import WaveSurfer from 'wavesurfer.js'
import { Loader2, MapPin, Pause, Play, Volume2 } from 'lucide-react'
import { resolveAudioUrl } from '../lib/supabase'
import type { TimestampComment } from '../types/database'
import { formatDuration } from '../utils/formatters'

interface WaveformPlayerProps {
  audioSource: string | Blob | null
  label?: string
  height?: number
  comments?: TimestampComment[]
  allowSpeedControl?: boolean
  onSelectTimestamp?: (seconds: number) => void
  compact?: boolean
}

const SPEEDS = [0.75, 1, 1.25] as const

export function WaveformPlayer({
  audioSource,
  label,
  height = 56,
  comments = [],
  allowSpeedControl = false,
  onSelectTimestamp,
  compact = false,
}: WaveformPlayerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const wsRef = useRef<WaveSurfer | null>(null)

  const [isReady, setIsReady] = useState(false)
  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [isPlaying, setIsPlaying] = useState(false)
  const [currentTime, setCurrentTime] = useState(0)
  const [duration, setDuration] = useState(0)
  const [speed, setSpeed] = useState<(typeof SPEEDS)[number]>(1)

  useEffect(() => {
    let cancelled = false
    const container = containerRef.current
    if (!container || !audioSource) {
      setIsLoading(false)
      return
    }

    setIsLoading(true)
    setIsReady(false)
    setLoadError(null)
    setIsPlaying(false)
    setCurrentTime(0)

    const ws = WaveSurfer.create({
      container,
      waveColor: '#CBD5E1',
      progressColor: '#0F5132',
      cursorColor: '#C59B27',
      cursorWidth: 2,
      barWidth: 2.5,
      barGap: 2,
      barRadius: 3,
      height,
      normalize: true,
    })

    wsRef.current = ws

    ws.on('ready', (dur) => {
      if (cancelled) return
      setDuration(dur)
      setIsReady(true)
      setIsLoading(false)
      ws.setPlaybackRate(speed)
    })

    ws.on('play', () => !cancelled && setIsPlaying(true))
    ws.on('pause', () => !cancelled && setIsPlaying(false))
    ws.on('finish', () => !cancelled && setIsPlaying(false))
    ws.on('timeupdate', (t) => !cancelled && setCurrentTime(t))
    ws.on('interaction', (newTime) => {
      if (!cancelled && onSelectTimestamp) {
        onSelectTimestamp(Math.floor(newTime))
      }
    })
    ws.on('error', () => {
      if (!cancelled) {
        setIsLoading(false)
        setLoadError('تعذر تحميل التسجيل الصوتي')
      }
    })

    ;(async () => {
      try {
        if (audioSource instanceof Blob) {
          await ws.loadBlob(audioSource)
        } else {
          const url = await resolveAudioUrl(audioSource)
          if (!url) {
            if (!cancelled) {
              setIsLoading(false)
              setLoadError('الملف الصوتي غير متاح')
            }
            return
          }
          if (!cancelled) {
            await ws.load(url)
          }
        }
      } catch (err) {
        const isAbort = err instanceof Error && err.name === 'AbortError'
        if (!cancelled && !isAbort) {
          setIsLoading(false)
          setLoadError('تعذر قراءة الملف الصوتي')
        }
      }
    })()

    return () => {
      cancelled = true
      wsRef.current = null
      ws.destroy()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [audioSource, height])

  const handleSpeedChange = (nextSpeed: (typeof SPEEDS)[number]) => {
    setSpeed(nextSpeed)
    wsRef.current?.setPlaybackRate(nextSpeed)
  }

  const jumpToSecond = (sec: number) => {
    const ws = wsRef.current
    if (!ws || !isReady) return
    ws.setTime(sec)
    void ws.play()
  }

  if (!audioSource) return null

  return (
    <div
      className={`rounded-2xl border border-slate-200 bg-[#FAF8F5]/80 ${
        compact ? 'p-3 space-y-2' : 'p-4 space-y-3'
      }`}
    >
      {(label || allowSpeedControl) && (
        <div className="flex items-center justify-between gap-2 flex-wrap">
          {label && (
            <div className="flex items-center gap-2 text-xs font-bold text-[#0F5132]">
              <Volume2 className="w-4 h-4 text-[#C59B27]" />
              <span>{label}</span>
            </div>
          )}

          {allowSpeedControl && (
            <div className="flex items-center gap-1 bg-white border border-slate-200 rounded-xl p-1">
              {SPEEDS.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => handleSpeedChange(s)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-colors ${
                    speed === s
                      ? 'bg-[#0F5132] text-white'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {s}x
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      <div className="flex items-center gap-3">
        <button
          type="button"
          disabled={!isReady}
          onClick={() => wsRef.current?.playPause()}
          className="w-11 h-11 rounded-full bg-[#0F5132] text-white flex items-center justify-center shrink-0 hover:bg-[#145A32] disabled:opacity-50 transition-colors shadow-sm"
          aria-label={isPlaying ? 'إيقاف مؤقت' : 'تشغيل التلاوة'}
        >
          {isLoading ? (
            <Loader2 className="w-5 h-5 animate-spin" />
          ) : isPlaying ? (
            <Pause className="w-5 h-5" />
          ) : (
            <Play className="w-5 h-5 mr-0.5" />
          )}
        </button>

        <div className="flex-1 min-w-0">
          {loadError ? (
            <div className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2">
              {loadError}
            </div>
          ) : (
            <div dir="ltr" className="relative">
              <div ref={containerRef} className="w-full cursor-pointer" />
              {duration > 0 && comments.length > 0 && (
                <div className="relative h-2 mt-1">
                  {comments.map((c, idx) => {
                    const pct = Math.min(98, Math.max(2, (c.time / duration) * 100))
                    return (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => jumpToSecond(c.time)}
                        title={`${formatDuration(c.time)} - ${c.comment}`}
                        style={{ left: `${pct}%` }}
                        className="absolute -top-0.5 -translate-x-1/2 w-3 h-3 rounded-full bg-[#C59B27] border-2 border-white shadow hover:scale-125 transition-transform"
                      />
                    )
                  })}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="text-xs font-mono font-semibold text-slate-600 shrink-0 min-w-[74px] text-left dir-ltr">
          {formatDuration(currentTime)} / {formatDuration(duration)}
        </div>
      </div>

      {onSelectTimestamp && isReady && (
        <p className="text-[11px] text-slate-500 flex items-center gap-1.5">
          <MapPin className="w-3.5 h-3.5 text-[#C59B27]" />
          انقر على أي موضع في الموجة الصوتية لتحديد الثانية وإضافة ملاحظة دقيقة
        </p>
      )}

      {comments.length > 0 && (
        <div className="pt-2 border-t border-slate-200/70 space-y-1.5">
          <p className="text-xs font-bold text-slate-700">ملاحظات مرتبطة بالتوقيت:</p>
          <div className="flex flex-wrap gap-2">
            {comments.map((c, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => jumpToSecond(c.time)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-amber-200 hover:border-[#C59B27] text-xs text-slate-800 shadow-xs transition-colors text-right"
              >
                <span className="font-mono font-bold text-[#0F5132] bg-emerald-50 px-1.5 py-0.5 rounded">
                  {formatDuration(c.time)}
                </span>
                <span>{c.comment}</span>
                {c.author_name && (
                  <span className="text-[10px] text-slate-400">({c.author_name})</span>
                )}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
