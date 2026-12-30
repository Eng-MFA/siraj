import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import WaveSurfer from 'wavesurfer.js'
import {
  Loader2,
  MapPin,
  Pause,
  Play,
  RotateCcw,
  Volume2,
  VolumeX,
} from 'lucide-react'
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
  onTimeUpdateSeconds?: (seconds: number) => void
  externalSeekRequest?: { time: number; nonce: number } | null
  compact?: boolean
}

const SPEEDS = [0.75, 1, 1.25, 1.5, 2] as const

export function WaveformPlayer({
  audioSource,
  label,
  height = 56,
  comments = [],
  allowSpeedControl = false,
  onSelectTimestamp,
  onTimeUpdateSeconds,
  externalSeekRequest = null,
  compact = false,
}: WaveformPlayerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const wsRef = useRef<WaveSurfer | null>(null)
  const onTimeUpdateRef = useRef(onTimeUpdateSeconds)
  const onSelectTimestampRef = useRef(onSelectTimestamp)
  const speedRef = useRef<(typeof SPEEDS)[number]>(1)
  const volumeRef = useRef(1)
  const mutedRef = useRef(false)

  useEffect(() => {
    onTimeUpdateRef.current = onTimeUpdateSeconds
  }, [onTimeUpdateSeconds])

  useEffect(() => {
    onSelectTimestampRef.current = onSelectTimestamp
  }, [onSelectTimestamp])

  const [isReady, setIsReady] = useState(false)
  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [retryCount, setRetryCount] = useState(0)
  const [isPlaying, setIsPlaying] = useState(false)
  const [currentTime, setCurrentTime] = useState(0)
  const [duration, setDuration] = useState(0)
  const [speed, setSpeed] = useState<(typeof SPEEDS)[number]>(1)
  const [volume, setVolume] = useState(1)
  const [isMuted, setIsMuted] = useState(false)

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
    setDuration(0)

    const ws = WaveSurfer.create({
      container,
      waveColor: '#D6C9AC',
      progressColor: '#5E7040',
      cursorColor: '#5A2A12',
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
      ws.setPlaybackRate(speedRef.current)
      ws.setVolume(volumeRef.current)
      ws.setMuted(mutedRef.current)
    })

    ws.on('play', () => !cancelled && setIsPlaying(true))
    ws.on('pause', () => !cancelled && setIsPlaying(false))
    ws.on('finish', () => !cancelled && setIsPlaying(false))
    ws.on('timeupdate', (t) => {
      if (cancelled) return
      setCurrentTime(t)
      onTimeUpdateRef.current?.(Math.floor(t))
    })
    ws.on('interaction', (newTime) => {
      if (!cancelled && onSelectTimestampRef.current) {
        onSelectTimestampRef.current(Math.floor(newTime))
      }
    })
    ws.on('error', () => {
      if (!cancelled) {
        setIsLoading(false)
        setLoadError('تعذر تحميل التسجيل الصوتي، تأكد من الاتصال بالإنترنت وحاول مرة أخرى.')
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
              setLoadError('الملف الصوتي غير متاح حالياً.')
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
          setLoadError('تعذر قراءة الملف الصوتي، يمكنك إعادة المحاولة.')
        }
      }
    })()

    return () => {
      cancelled = true
      wsRef.current = null
      ws.destroy()
    }
  }, [audioSource, height, retryCount])

  useEffect(() => {
    if (!externalSeekRequest || !isReady || !wsRef.current) return
    const safeTime = Math.min(
      Math.max(0, externalSeekRequest.time),
      duration > 0 ? duration : externalSeekRequest.time
    )
    wsRef.current.setTime(safeTime)
    setCurrentTime(safeTime)
    void wsRef.current.play().catch(() => {
      // Autoplay might be blocked on some devices
    })
  }, [externalSeekRequest, isReady, duration])

  const handleSpeedChange = (nextSpeed: (typeof SPEEDS)[number]) => {
    speedRef.current = nextSpeed
    setSpeed(nextSpeed)
    wsRef.current?.setPlaybackRate(nextSpeed)
  }

  const handleVolumeChange = (nextVol: number) => {
    const clamped = Math.min(1, Math.max(0, nextVol))
    volumeRef.current = clamped
    setVolume(clamped)
    const shouldMute = clamped === 0
    mutedRef.current = shouldMute
    setIsMuted(shouldMute)
    wsRef.current?.setVolume(clamped)
    wsRef.current?.setMuted(shouldMute)
  }

  const handleToggleMute = () => {
    const nextMuted = !isMuted
    mutedRef.current = nextMuted
    setIsMuted(nextMuted)
    wsRef.current?.setMuted(nextMuted)
  }

  const handleRestart = () => {
    const ws = wsRef.current
    if (!ws || !isReady) return
    ws.setTime(0)
    setCurrentTime(0)
    onSelectTimestampRef.current?.(0)
  }

  const jumpToSecond = (sec: number) => {
    const ws = wsRef.current
    if (!ws || !isReady) return
    const safeSec = Math.min(Math.max(0, sec), duration > 0 ? duration : sec)
    ws.setTime(safeSec)
    setCurrentTime(safeSec)
    onSelectTimestampRef.current?.(Math.floor(safeSec))
    void ws.play().catch(() => {
      // Ignore autoplay restriction
    })
  }

  const handleSeekInput = (sec: number) => {
    const ws = wsRef.current
    if (!ws || !isReady) return
    ws.setTime(sec)
    setCurrentTime(sec)
    onSelectTimestampRef.current?.(Math.floor(sec))
  }

  const handleContainerKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (!isReady || !wsRef.current) return
    if (e.key === ' ') {
      e.preventDefault()
      wsRef.current.playPause()
    } else if (e.key === 'ArrowRight') {
      e.preventDefault()
      handleSeekInput(Math.max(0, currentTime - 5))
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault()
      handleSeekInput(Math.min(duration || 0, currentTime + 5))
    }
  }

  if (!audioSource) return null

  return (
    <div
      onKeyDown={handleContainerKeyDown}
      className={`rounded-[18px] border border-[#EADFC4] bg-[#F6F1E3]/80 ${
        compact ? 'p-3.5 space-y-2.5' : 'p-4 sm:p-5 space-y-3.5'
      }`}
    >
      {/* Top Bar: Label + Playback Speed */}
      {(label || allowSpeedControl) && (
        <div className="flex items-center justify-between gap-2.5 flex-wrap">
          {label && (
            <div className="flex items-center gap-2 text-[14px] font-bold text-[#35482A]">
              <Volume2 className="w-4 h-4 text-[#5E7040] shrink-0" />
              <span>{label}</span>
            </div>
          )}

          {allowSpeedControl && (
            <div
              role="group"
              aria-label="سرعة التشغيل"
              className="flex items-center gap-1 bg-[#FFFDF6] border border-[#EADFC4] rounded-[16px] p-1 overflow-x-auto max-w-full"
            >
              {SPEEDS.map((s) => (
                <button
                  key={s}
                  type="button"
                  aria-pressed={speed === s}
                  onClick={() => handleSpeedChange(s)}
                  className={`px-2.5 py-1.5 min-h-[34px] rounded-[12px] text-[13px] font-semibold transition-colors cursor-pointer shrink-0 ${
                    speed === s
                      ? 'bg-[#35482A] text-[#F6F1E3]'
                      : 'text-[#5E7040] hover:bg-[#EADFC4]/60'
                  }`}
                >
                  <span dir="ltr">{s}x</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Main Controls Row: Full-width Waveform on phones, single inline row on sm+ */}
      <div className="flex flex-wrap sm:flex-nowrap items-center gap-2.5 sm:gap-3">
        <button
          type="button"
          disabled={!isReady}
          onClick={() => wsRef.current?.playPause()}
          className="order-1 w-11 h-11 min-w-[44px] min-h-[44px] rounded-full bg-[#35482A] text-[#F6F1E3] flex items-center justify-center shrink-0 hover:opacity-95 disabled:opacity-50 transition-opacity cursor-pointer"
          aria-label={isPlaying ? 'إيقاف مؤقت' : 'تشغيل التسجيل'}
        >
          {isLoading ? (
            <Loader2 className="w-5 h-5 animate-spin" />
          ) : isPlaying ? (
            <Pause className="w-5 h-5" />
          ) : (
            <Play className="w-5 h-5 mr-0.5" />
          )}
        </button>

        {!compact && (
          <button
            type="button"
            disabled={!isReady}
            onClick={handleRestart}
            className="order-2 w-11 h-11 min-w-[44px] min-h-[44px] rounded-full bg-white border border-[#DFDBD0] text-[#202B24] hover:border-[#145B36] hover:text-[#145B36] flex items-center justify-center shrink-0 disabled:opacity-40 transition-colors cursor-pointer"
            aria-label="إعادة التشغيل من البداية"
            title="إعادة من البداية"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
        )}

        <div className="order-4 sm:order-3 w-full sm:flex-1 min-w-0">
          {loadError ? (
            <div className="text-xs sm:text-sm text-[#8E1B1B] bg-rose-50 border border-rose-200 rounded-xl px-3 py-2.5 flex items-center justify-between gap-2 flex-wrap">
              <span>{loadError}</span>
              <button
                type="button"
                onClick={() => setRetryCount((c) => c + 1)}
                className="inline-flex items-center gap-1 px-3 py-1.5 min-h-[36px] rounded-lg bg-white border border-rose-300 text-[#8E1B1B] text-xs font-bold hover:bg-rose-100 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                إعادة المحاولة
              </button>
            </div>
          ) : (
            <div dir="ltr" className="relative space-y-1">
              <div ref={containerRef} className="w-full cursor-pointer" />
              {duration > 0 && comments.length > 0 && (
                <div className="relative h-2.5">
                  {comments.map((c, idx) => {
                    const pct = Math.min(98, Math.max(2, (c.time / duration) * 100))
                    return (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => jumpToSecond(c.time)}
                        title={`${formatDuration(c.time)} - ${c.comment}`}
                        aria-label={`الانتقال إلى الملاحظة عند الدقيقة ${formatDuration(c.time)}`}
                        style={{ left: `${pct}%` }}
                        className="absolute top-0 -translate-x-1/2 w-3 h-3 rounded-full bg-[#C6A334] border-2 border-white shadow hover:scale-125 transition-transform cursor-pointer"
                      />
                    )
                  })}
                </div>
              )}
            </div>
          )}
        </div>

        <div
          dir="ltr"
          className="order-3 sm:order-4 mr-auto sm:mr-0 text-xs sm:text-sm font-mono font-bold text-[#202B24] shrink-0 min-w-[78px] text-left tabular-nums"
          aria-live="off"
        >
          {formatDuration(currentTime)} / {formatDuration(duration)}
        </div>
      </div>

      {/* Accessible Seek Bar + Volume Controls */}
      {!loadError && isReady && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
          <div className="flex items-center gap-2 flex-1 min-w-0">
            <label
              htmlFor={`seek-${height}-${duration.toFixed(0)}`}
              className="sr-only"
            >
              شريط تقديم وتأخير الصوت
            </label>
            <input
              id={`seek-${height}-${duration.toFixed(0)}`}
              type="range"
              dir="ltr"
              min={0}
              max={Math.max(1, Math.floor(duration))}
              step={1}
              value={Math.min(Math.floor(currentTime), Math.max(1, Math.floor(duration)))}
              onChange={(e) => handleSeekInput(Number(e.target.value))}
              aria-label="شريط تقديم وتأخير الصوت"
              className="w-full h-2 accent-[#145B36] bg-[#DFDBD0] rounded-lg cursor-pointer"
            />
          </div>

          {!compact && (
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleToggleMute}
                aria-label={isMuted ? 'إلغاء كتم الصوت' : 'كتم الصوت'}
                className="w-9 h-9 rounded-lg bg-white border border-[#DFDBD0] text-[#526058] hover:text-[#145B36] flex items-center justify-center cursor-pointer"
              >
                {isMuted || volume === 0 ? (
                  <VolumeX className="w-4 h-4 text-[#C62828]" />
                ) : (
                  <Volume2 className="w-4 h-4" />
                )}
              </button>
              <input
                type="range"
                dir="ltr"
                min={0}
                max={1}
                step={0.05}
                value={isMuted ? 0 : volume}
                onChange={(e) => handleVolumeChange(Number(e.target.value))}
                aria-label="مستوى الصوت"
                className="w-20 h-2 accent-[#C6A334] bg-[#DFDBD0] rounded-lg cursor-pointer"
              />
            </div>
          )}
        </div>
      )}

      {onSelectTimestamp && isReady && (
        <p className="text-xs sm:text-sm text-[#526058] flex items-center gap-1.5">
          <MapPin className="w-4 h-4 text-[#C6A334] shrink-0" />
          انقر على أي موضع في الموجة الصوتية لالتقاط الثانية وإضافة ملاحظة دقيقة
        </p>
      )}

      {comments.length > 0 && (
        <div className="pt-2.5 border-t border-[#DFDBD0] space-y-2">
          <p className="text-sm font-bold text-[#202B24]">
            ملاحظات مرتبطة بالتوقيت (اضغط للانتقال الفوري):
          </p>
          <div className="flex flex-wrap gap-2">
            {comments.map((c, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => jumpToSecond(c.time)}
                className="inline-flex items-center flex-wrap gap-2 px-3 py-2 min-h-[40px] rounded-xl bg-white border border-amber-300 hover:border-[#145B36] text-xs sm:text-sm text-[#202B24] shadow-2xs transition-colors text-right cursor-pointer"
              >
                <span className="font-mono font-bold text-[#145B36] bg-emerald-50 px-2 py-0.5 rounded-lg border border-emerald-200">
                  {formatDuration(c.time)}
                </span>
                {c.category && (
                  <span className="text-xs font-bold text-[#8B6914] bg-amber-50 px-2 py-0.5 rounded-lg border border-amber-200">
                    {c.category}
                  </span>
                )}
                <span>{c.comment}</span>
                {c.author_name && (
                  <span className="text-xs text-[#526058]">({c.author_name})</span>
                )}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
