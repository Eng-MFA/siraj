import { useEffect, useRef, useState } from 'react'
import { CheckCircle2, Film, Headphones, Video } from 'lucide-react'
import { getYouTubeEmbedUrl } from '../utils/youtube'

interface DualMediaPlayerProps {
  lessonId: string
  title: string
  videoUrl: string | null
  audioUrl: string | null
  initialProgress?: number
  initialCompleted?: boolean
  onProgressChange?: (percent: number, completed: boolean) => void
}

export function DualMediaPlayer({
  lessonId,
  title,
  videoUrl,
  audioUrl,
  initialProgress = 0,
  initialCompleted = false,
  onProgressChange,
}: DualMediaPlayerProps) {
  const hasVideo = Boolean(videoUrl?.trim())
  const hasAudio = Boolean(audioUrl?.trim())
  const youtubeEmbed = getYouTubeEmbedUrl(videoUrl)
  const isDirectVideo = hasVideo && !youtubeEmbed

  const [mode, setMode] = useState<'video' | 'audio'>(() =>
    hasVideo ? 'video' : 'audio'
  )
  const [progress, setProgress] = useState(initialProgress)
  const [completed, setCompleted] = useState(initialCompleted)

  const videoRef = useRef<HTMLVideoElement | null>(null)
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const pendingSeekRef = useRef<{ time: number; shouldPlay: boolean } | null>(
    null
  )
  const lastSavedPctRef = useRef(initialProgress)
  const completedFiredRef = useRef(initialCompleted)

  // Reset when lesson changes
  useEffect(() => {
    setMode(hasVideo ? 'video' : 'audio')
    setProgress(initialProgress)
    setCompleted(initialCompleted)
    lastSavedPctRef.current = initialProgress
    completedFiredRef.current = initialCompleted
    pendingSeekRef.current = null
  }, [lessonId, hasVideo, initialProgress, initialCompleted])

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
    setMode(nextMode)
  }

  const applyPendingSeek = (el: HTMLMediaElement | null) => {
    const pending = pendingSeekRef.current
    if (!el || !pending) return
    pendingSeekRef.current = null
    try {
      if (Number.isFinite(pending.time) && pending.time > 0) {
        el.currentTime = pending.time
      }
      if (pending.shouldPlay) {
        void el.play().catch(() => {
          // Autoplay may be blocked by browser policy until user taps play
        })
      }
    } catch {
      // Ignore seek error if metadata not ready
    }
  }

  const handleTimeUpdate = (el: HTMLMediaElement) => {
    if (!el.duration || !Number.isFinite(el.duration) || el.duration <= 0) return
    const pct = Math.min(100, Math.round((el.currentTime / el.duration) * 100))
    const bestPct = Math.max(progress, pct)
    if (bestPct !== progress) {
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

    if (bestPct - lastSavedPctRef.current >= 15) {
      lastSavedPctRef.current = bestPct
      onProgressChange?.(bestPct, completedFiredRef.current)
    }
  }

  const handlePauseOrEnd = (el: HTMLMediaElement) => {
    if (!el.duration || !Number.isFinite(el.duration) || el.duration <= 0) return
    const pct = Math.min(100, Math.round((el.currentTime / el.duration) * 100))
    const bestPct = Math.max(progress, pct)
    const isNowComplete = completedFiredRef.current || bestPct >= 70
    if (isNowComplete) {
      completedFiredRef.current = true
      setCompleted(true)
    }
    if (bestPct > lastSavedPctRef.current || isNowComplete !== completed) {
      lastSavedPctRef.current = bestPct
      onProgressChange?.(bestPct, isNowComplete)
    }
  }

  if (!hasVideo && !hasAudio) {
    return (
      <div className="rounded-2xl bg-[#FAF8F5] border border-dashed border-slate-300 p-6 flex items-center justify-center gap-2 text-sm text-slate-500">
        <Video className="w-5 h-5 text-slate-400" />
        <span>الشرح النصي والآيات جاهزة بالأسفل</span>
      </div>
    )
  }

  return (
    <div className="space-y-3">
      {/* Dual Mode Switcher (🎬 فيديو vs 🎧 صوت فقط - توفير الباقة) */}
      {hasVideo && hasAudio && (
        <div className="grid grid-cols-2 gap-1.5 bg-[#FAF8F5] p-1.5 rounded-2xl border border-[#C59B27]/35">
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
              src={youtubeEmbed}
              title={title}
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
              preload="none"
              playsInline
              onLoadedMetadata={(e) => applyPendingSeek(e.currentTarget)}
              onTimeUpdate={(e) => handleTimeUpdate(e.currentTarget)}
              onPause={(e) => handlePauseOrEnd(e.currentTarget)}
              onEnded={(e) => handlePauseOrEnd(e.currentTarget)}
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
              preload="none"
              onLoadedMetadata={(e) => applyPendingSeek(e.currentTarget)}
              onTimeUpdate={(e) => handleTimeUpdate(e.currentTarget)}
              onPause={(e) => handlePauseOrEnd(e.currentTarget)}
              onEnded={(e) => handlePauseOrEnd(e.currentTarget)}
              className="w-full"
            />
          </div>
        )
      )}

      {/* Progress Bar & 70% Completion Indicator */}
      {(isDirectVideo || hasAudio) && (
        <div className="rounded-2xl bg-[#FAF8F5] border border-slate-200/80 px-4 py-3 space-y-2">
          <div className="flex items-center justify-between text-xs font-bold">
            <span className="text-slate-700">
              تقدمك في شرح الدرس: {progress}%
            </span>
            {completed ? (
              <span className="inline-flex items-center gap-1 text-[#0F5132]">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                مكتمل (الدرس التالي مفتوح)
              </span>
            ) : (
              <span className="text-slate-500">
                أكمل ٧٠٪ لفتح الدرس التالي تلقائياً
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
