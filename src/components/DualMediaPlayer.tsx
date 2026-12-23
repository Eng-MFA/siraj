import { useCallback, useEffect, useRef, useState } from 'react'
import { CheckCircle2, Film, Headphones, Video } from 'lucide-react'
import { getYouTubeEmbedUrl } from '../utils/youtube'

interface DualMediaPlayerProps {
  lessonId: string
  title: string
  videoUrl: string | null
  audioUrl: string | null
  initialProgress?: number
  initialCompleted?: boolean
  isLoggedIn?: boolean
  allowSpeedControl?: boolean
  onProgressChange?: (percent: number, completed: boolean) => void
}

export function DualMediaPlayer({
  lessonId,
  title,
  videoUrl,
  audioUrl,
  initialProgress = 0,
  initialCompleted = false,
  isLoggedIn = true,
  allowSpeedControl = false,
  onProgressChange,
}: DualMediaPlayerProps) {
  const hasVideo = Boolean(videoUrl?.trim())
  const hasAudio = Boolean(audioUrl?.trim())
  const baseYoutubeEmbed = getYouTubeEmbedUrl(videoUrl)
  const youtubeEmbed = baseYoutubeEmbed
    ? `${baseYoutubeEmbed}&enablejsapi=1`
    : null
  const isDirectVideo = hasVideo && !youtubeEmbed

  const [mode, setMode] = useState<'video' | 'audio'>(() =>
    hasVideo ? 'video' : 'audio'
  )
  const [progress, setProgress] = useState(initialProgress)
  const [completed, setCompleted] = useState(initialCompleted)

  const videoRef = useRef<HTMLVideoElement | null>(null)
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const ytIframeRef = useRef<HTMLIFrameElement | null>(null)
  const pendingSeekRef = useRef<{ time: number; shouldPlay: boolean } | null>(
    null
  )

  // Real watched-seconds accumulator (prevents skipping straight to 70% via seek slider)
  const watchedSecondsRef = useRef(0)
  const lastMediaTimeRef = useRef<number | null>(null)
  const seededFromInitialRef = useRef(false)
  const progressRef = useRef(initialProgress)
  const lastSavedPctRef = useRef(initialProgress)
  const completedFiredRef = useRef(initialCompleted)

  useEffect(() => {
    setMode(hasVideo ? 'video' : 'audio')
    setProgress(initialProgress)
    setCompleted(initialCompleted)
    progressRef.current = initialProgress
    lastSavedPctRef.current = initialProgress
    completedFiredRef.current = initialCompleted
    watchedSecondsRef.current = 0
    lastMediaTimeRef.current = null
    seededFromInitialRef.current = false
    pendingSeekRef.current = null
  }, [lessonId, hasVideo, initialProgress, initialCompleted])

  const commitWatchedProgress = useCallback(
    (currentTime: number, duration: number, flushSave = false) => {
      if (!duration || !Number.isFinite(duration) || duration <= 0) return

      if (!seededFromInitialRef.current) {
        seededFromInitialRef.current = true
        watchedSecondsRef.current = (progressRef.current / 100) * duration
      }

      if (lastMediaTimeRef.current !== null) {
        const delta = currentTime - lastMediaTimeRef.current
        // Count genuine playback ticks (<= 5s) so dragging slider to the end doesn't cheat 70%
        if (delta > 0 && delta <= 5) {
          watchedSecondsRef.current = Math.min(
            duration,
            watchedSecondsRef.current + delta
          )
        }
      }
      lastMediaTimeRef.current = currentTime

      const pct = Math.min(
        100,
        Math.round((watchedSecondsRef.current / duration) * 100)
      )
      const bestPct = Math.max(progressRef.current, pct)
      if (bestPct !== progressRef.current) {
        progressRef.current = bestPct
        setProgress(bestPct)
      }

      const reached70 = bestPct >= 70
      if (reached70 && !completedFiredRef.current) {
        completedFiredRef.current = true
        lastSavedPctRef.current = bestPct
        setCompleted(true)
        onProgressChange?.(bestPct, true)
        return
      }

      if (
        (flushSave && bestPct > lastSavedPctRef.current) ||
        bestPct - lastSavedPctRef.current >= 15
      ) {
        lastSavedPctRef.current = bestPct
        onProgressChange?.(bestPct, completedFiredRef.current)
      }
    },
    [onProgressChange]
  )

  // Listen to YouTube IFrame API infoDelivery messages for real 70% progress tracking on YouTube lessons
  useEffect(() => {
    if (mode !== 'video' || !youtubeEmbed) return

    const handleYtMessage = (event: MessageEvent) => {
      if (
        !event.origin.includes('youtube.com') &&
        !event.origin.includes('youtube-nocookie.com')
      ) {
        return
      }
      if (typeof event.data !== 'string') return
      try {
        const parsed = JSON.parse(event.data) as {
          event?: string
          info?: { currentTime?: number; duration?: number; playerState?: number }
        }
        if (
          parsed.event === 'infoDelivery' &&
          parsed.info &&
          typeof parsed.info.currentTime === 'number' &&
          typeof parsed.info.duration === 'number' &&
          parsed.info.duration > 0
        ) {
          const isPausedOrEnded =
            parsed.info.playerState === 2 || parsed.info.playerState === 0
          commitWatchedProgress(
            parsed.info.currentTime,
            parsed.info.duration,
            isPausedOrEnded
          )
        }
      } catch {
        // Ignore non-JSON messages
      }
    }

    window.addEventListener('message', handleYtMessage)
    const pollHandshake = window.setInterval(() => {
      ytIframeRef.current?.contentWindow?.postMessage(
        JSON.stringify({ event: 'listening', id: lessonId }),
        '*'
      )
    }, 2000)

    return () => {
      window.clearInterval(pollHandshake)
      window.removeEventListener('message', handleYtMessage)
    }
  }, [mode, youtubeEmbed, lessonId, commitWatchedProgress])

  const getActiveMediaEl = (): HTMLMediaElement | null => {
    if (mode === 'video' && isDirectVideo) return videoRef.current
    if (mode === 'audio' && hasAudio) return audioRef.current
    return null
  }

  const handleSwitchMode = (nextMode: 'video' | 'audio') => {
    if (nextMode === mode) return
    const currentEl = getActiveMediaEl()
    if (currentEl) {
      const time = currentEl.currentTime || 0
      const wasPlaying = !currentEl.paused && !currentEl.ended
      currentEl.pause()
      pendingSeekRef.current = { time, shouldPlay: wasPlaying }
    } else {
      pendingSeekRef.current = null
    }
    lastMediaTimeRef.current = null
    setMode(nextMode)
  }

  const applyPendingSeek = (el: HTMLMediaElement | null) => {
    const pending = pendingSeekRef.current
    if (!el || !pending) return
    pendingSeekRef.current = null
    try {
      if (Number.isFinite(pending.time) && pending.time > 0) {
        el.currentTime = pending.time
        lastMediaTimeRef.current = pending.time
      }
      if (pending.shouldPlay) {
        void el.play().catch(() => {
          // Autoplay may require user tap
        })
      }
    } catch {
      // Ignore seek error if metadata not ready
    }
  }

  if (!hasVideo && !hasAudio) {
    return (
      <div className="rounded-2xl bg-[#FAF8F5] border border-dashed border-slate-300 p-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-sm text-slate-600">
        <div className="flex items-center gap-2">
          <Video className="w-5 h-5 text-slate-400" />
          <span>هذا الدرس نصي — اقرأ الملخص والمرفقات بالأسفل</span>
        </div>
        {!completed && isLoggedIn && (
          <button
            type="button"
            onClick={() => {
              completedFiredRef.current = true
              setProgress(100)
              setCompleted(true)
              onProgressChange?.(100, true)
            }}
            className="px-4 py-2 min-h-[40px] rounded-xl bg-[#0F5132] text-white text-xs font-bold hover:bg-[#145A32]"
          >
            أتممت قراءة الدرس (فتح الدرس التالي)
          </button>
        )}
      </div>
    )
  }

  return (
    <div className="space-y-3">
      {/* Dual Mode Switcher (🎬 فيديو vs 🎧 صوت فقط - توفير الباقة) */}
      {hasVideo && hasAudio && (
        <div className="grid grid-cols-1 min-[360px]:grid-cols-2 gap-1.5 bg-[#FAF8F5] p-1.5 rounded-2xl border border-[#C59B27]/35">
          <button
            type="button"
            onClick={() => handleSwitchMode('video')}
            className={`inline-flex items-center justify-center gap-2 py-2.5 px-3 min-h-[44px] rounded-xl text-xs sm:text-sm font-bold transition-all ${
              mode === 'video'
                ? 'bg-[#0F5132] text-white shadow-xs'
                : 'text-slate-700 hover:bg-white'
            }`}
          >
            <Film className="w-4 h-4 text-[#D4AF37]" />
            <span>🎬 فيديو</span>
          </button>

          <button
            type="button"
            onClick={() => handleSwitchMode('audio')}
            className={`inline-flex items-center justify-center gap-2 py-2.5 px-3 min-h-[44px] rounded-xl text-xs sm:text-sm font-bold transition-all ${
              mode === 'audio'
                ? 'bg-[#0F5132] text-white shadow-xs'
                : 'text-slate-700 hover:bg-white'
            }`}
          >
            <Headphones className="w-4 h-4 text-[#D4AF37]" />
            <span>🎧 صوت فقط - توفير الباقة</span>
          </button>
        </div>
      )}

      {/* Media Surface */}
      {mode === 'video' && hasVideo ? (
        youtubeEmbed ? (
          <div className="aspect-video w-full rounded-2xl overflow-hidden bg-slate-900 border border-slate-200 shadow-inner">
            <iframe
              ref={ytIframeRef}
              src={youtubeEmbed}
              title={title}
              onLoad={() => {
                ytIframeRef.current?.contentWindow?.postMessage(
                  JSON.stringify({ event: 'listening', id: lessonId }),
                  '*'
                )
              }}
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              allowFullScreen
              className="w-full h-full"
            />
          </div>
        ) : (
          <div className="aspect-video w-full rounded-2xl overflow-hidden bg-black border border-slate-200 shadow-inner">
            <video
              key={`video-${lessonId}-${videoUrl}`}
              ref={videoRef}
              src={videoUrl ?? undefined}
              controls
              controlsList={!allowSpeedControl ? 'noplaybackrate' : undefined}
              preload="none"
              playsInline
              onRateChange={(e) => {
                if (!allowSpeedControl && e.currentTarget.playbackRate !== 1) {
                  e.currentTarget.playbackRate = 1
                }
              }}
              onLoadedMetadata={(e) => applyPendingSeek(e.currentTarget)}
              onSeeking={() => {
                lastMediaTimeRef.current = null
              }}
              onTimeUpdate={(e) =>
                commitWatchedProgress(
                  e.currentTarget.currentTime,
                  e.currentTarget.duration,
                  false
                )
              }
              onPause={(e) =>
                commitWatchedProgress(
                  e.currentTarget.currentTime,
                  e.currentTarget.duration,
                  true
                )
              }
              onEnded={(e) =>
                commitWatchedProgress(
                  e.currentTarget.currentTime,
                  e.currentTarget.duration,
                  true
                )
              }
              className="w-full h-full"
            />
          </div>
        )
      ) : (
        hasAudio && (
          <div className="rounded-2xl bg-gradient-to-l from-[#0F5132] to-[#145A32] p-5 sm:p-6 border border-[#D4AF37]/40 shadow-sm space-y-4 text-white">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-white/15 border border-[#D4AF37]/40 flex items-center justify-center shrink-0">
                <Headphones className="w-6 h-6 text-[#FDE68A]" />
              </div>
              <div>
                <p className="font-bold text-sm sm:text-base">
                  وضع الاستماع الصوتي (توفير الباقة)
                </p>
                <p className="text-xs text-emerald-100/90 mt-0.5">
                  يمكنك التبديل للفيديو في أي وقت مع استكمال التشغيل من نفس الثانية
                </p>
              </div>
            </div>

            <audio
              key={`audio-${lessonId}-${audioUrl}`}
              ref={audioRef}
              src={audioUrl ?? undefined}
              controls
              controlsList={!allowSpeedControl ? 'noplaybackrate' : undefined}
              preload="none"
              onRateChange={(e) => {
                if (!allowSpeedControl && e.currentTarget.playbackRate !== 1) {
                  e.currentTarget.playbackRate = 1
                }
              }}
              onLoadedMetadata={(e) => applyPendingSeek(e.currentTarget)}
              onSeeking={() => {
                lastMediaTimeRef.current = null
              }}
              onTimeUpdate={(e) =>
                commitWatchedProgress(
                  e.currentTarget.currentTime,
                  e.currentTarget.duration,
                  false
                )
              }
              onPause={(e) =>
                commitWatchedProgress(
                  e.currentTarget.currentTime,
                  e.currentTarget.duration,
                  true
                )
              }
              onEnded={(e) =>
                commitWatchedProgress(
                  e.currentTarget.currentTime,
                  e.currentTarget.duration,
                  true
                )
              }
              className="w-full"
            />
          </div>
        )
      )}

      {/* Progress Bar & 70% Completion Indicator */}
      {(hasVideo || hasAudio) && (
        <div className="rounded-2xl bg-[#FAF8F5] border border-slate-200/80 px-4 py-3 space-y-2">
          <div className="flex items-center justify-between flex-wrap gap-2 text-xs font-bold">
            <span className="text-slate-700">
              نسبة الاستماع/المشاهدة الفعلية: {progress}%
            </span>
            {completed ? (
              <span className="inline-flex items-center gap-1 text-[#0F5132]">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                مكتمل ٧٠٪+ (تم فتح الدرس التالي)
              </span>
            ) : !isLoggedIn ? (
              <span className="text-amber-800">
                سجّل دخولك لحفظ نسبة الـ ٧٠٪ وفتح الدرس التالي
              </span>
            ) : (
              <span className="text-slate-500">
                أكمل ٧٠٪ من المشاهدة أو الاستماع لفتح الدرس التالي تلقائياً
              </span>
            )}
          </div>
          <div className="h-2 w-full rounded-full bg-slate-200 overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-to-l from-[#0F5132] to-[#D4AF37] transition-all duration-300"
              style={{ width: `${progress}%` }}
            />
          </div>
        </div>
      )}
    </div>
  )
}
