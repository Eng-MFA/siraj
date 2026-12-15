import { useEffect, useRef, useState } from 'react'
import { Loader2, Mic, RotateCcw, Send, Square, AlertCircle } from 'lucide-react'
import { WaveformPlayer } from './WaveformPlayer'
import { formatDuration } from '../utils/formatters'

interface VoiceRecorderProps {
  onSubmit?: (blob: Blob, durationSeconds: number) => Promise<void>
  onRecorded?: (blob: Blob | null, durationSeconds: number) => void
  submitLabel?: string
  compact?: boolean
  disabled?: boolean
}

function getPreferredMimeType(): string {
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/ogg;codecs=opus',
    'audio/mp4',
  ]
  for (const type of candidates) {
    if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(type)) {
      return type
    }
  }
  return ''
}

export function VoiceRecorder({
  onSubmit,
  onRecorded,
  submitLabel = 'إرسال التلاوة',
  compact = false,
  disabled = false,
}: VoiceRecorderProps) {
  const [isRecording, setIsRecording] = useState(false)
  const [seconds, setSeconds] = useState(0)
  const [recordedBlob, setRecordedBlob] = useState<Blob | null>(null)
  const [micError, setMicError] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)

  const mediaRecorderRef = useRef<MediaRecorder | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const chunksRef = useRef<BlobPart[]>([])
  const timerRef = useRef<number | null>(null)
  const secondsRef = useRef(0)

  const stopTimer = () => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current)
      timerRef.current = null
    }
  }

  const cleanupStream = () => {
    streamRef.current?.getTracks().forEach((track) => track.stop())
    streamRef.current = null
  }

  useEffect(() => {
    return () => {
      stopTimer()
      cleanupStream()
    }
  }, [])

  const startRecording = async () => {
    setMicError(null)
    if (!navigator.mediaDevices?.getUserMedia) {
      setMicError('متصفحك الحالي لا يدعم تسجيل الصوت مباشرة.')
      return
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1, // Mono channel to minimize file size
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      })
      streamRef.current = stream

      const mimeType = getPreferredMimeType()
      const options: MediaRecorderOptions = {
        audioBitsPerSecond: 24000, // 24kbps Opus Mono compression
      }
      if (mimeType) {
        options.mimeType = mimeType
      }

      const recorder = new MediaRecorder(stream, options)
      mediaRecorderRef.current = recorder
      chunksRef.current = []
      secondsRef.current = 0
      setSeconds(0)
      setRecordedBlob(null)
      onRecorded?.(null, 0)

      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) {
          chunksRef.current.push(e.data)
        }
      }

      recorder.onstop = () => {
        stopTimer()
        cleanupStream()
        const finalType = recorder.mimeType || mimeType || 'audio/webm'
        const blob = new Blob(chunksRef.current, { type: finalType })
        const dur = Math.max(1, secondsRef.current)
        setRecordedBlob(blob)
        setIsRecording(false)
        onRecorded?.(blob, dur)
      }

      recorder.start(500)
      setIsRecording(true)
      timerRef.current = window.setInterval(() => {
        secondsRef.current += 1
        setSeconds(secondsRef.current)
      }, 1000)
    } catch (err) {
      cleanupStream()
      const name = err instanceof Error ? err.name : ''
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        setMicError(
          'تم رفض إذن الميكروفون. يرجى السماح بالوصول للميكروفون من إعدادات المتصفح ثم المحاولة مجدداً.'
        )
      } else if (name === 'NotFoundError') {
        setMicError('لم يتم العثور على ميكروفون متصل بهذا الجهاز.')
      } else {
        setMicError('تعذر بدء التسجيل الصوتي. يرجى التأكد من اتصال الميكروفون.')
      }
    }
  }

  const stopRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop()
    }
  }

  const resetRecording = () => {
    setRecordedBlob(null)
    setSeconds(0)
    secondsRef.current = 0
    setMicError(null)
    onRecorded?.(null, 0)
  }

  const handleSubmit = async () => {
    if (!recordedBlob || !onSubmit) return
    setIsSubmitting(true)
    try {
      await onSubmit(recordedBlob, Math.max(1, seconds))
      resetRecording()
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <div
      className={`rounded-2xl border border-[#0F5132]/20 bg-white ${
        compact ? 'p-3.5 space-y-3' : 'p-5 space-y-4 shadow-sm'
      }`}
    >
      {micError && (
        <div className="flex items-start gap-2.5 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs sm:text-sm">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{micError}</span>
        </div>
      )}

      {!recordedBlob ? (
        <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-3 w-full sm:w-auto">
            <div className="relative flex items-center justify-center">
              {isRecording && (
                <span className="absolute inset-0 rounded-full bg-rose-500 animate-pulse-ring" />
              )}
              <button
                type="button"
                disabled={disabled}
                onClick={isRecording ? stopRecording : () => void startRecording()}
                className={`relative z-10 flex items-center justify-center gap-2 px-5 min-h-[46px] rounded-full font-bold text-sm transition-all shadow-sm disabled:opacity-50 ${
                  isRecording
                    ? 'bg-rose-600 text-white hover:bg-rose-700'
                    : 'bg-[#0F5132] text-white hover:bg-[#145A32]'
                }`}
              >
                {isRecording ? (
                  <>
                    <Square className="w-4 h-4 fill-current" />
                    إيقاف التسجيل
                  </>
                ) : (
                  <>
                    <Mic className="w-4 h-4" />
                    {compact ? 'تسجيل رد صوتي' : 'بدء تسجيل التلاوة'}
                  </>
                )}
              </button>
            </div>

            <div className="flex flex-col">
              <span className="text-xs font-semibold text-slate-500">
                {isRecording
                  ? 'جاري التسجيل (Opus 24kbps Mono)...'
                  : 'جاهز للتسجيل'}
              </span>
              <span className="font-mono text-base font-bold text-[#1E293B]">
                {formatDuration(seconds)}
              </span>
            </div>
          </div>

          {!compact && (
            <span className="text-xs text-slate-500 bg-[#FAF8F5] px-3 py-1.5 rounded-xl border border-slate-200/70">
              يُحفظ التسجيل بصيغة مضغوطة لتوفير البيانات
            </span>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          <WaveformPlayer
            audioSource={recordedBlob}
            label={`معاينة التسجيل (${formatDuration(seconds)})`}
            height={compact ? 42 : 54}
            compact
          />

          <div className="flex flex-wrap items-center justify-end gap-2.5">
            <button
              type="button"
              disabled={isSubmitting}
              onClick={resetRecording}
              className="flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] rounded-xl border border-slate-300 text-slate-700 font-semibold text-sm hover:bg-slate-50 transition-colors"
            >
              <RotateCcw className="w-4 h-4" />
              إعادة التسجيل
            </button>

            {onSubmit && (
              <button
                type="button"
                disabled={isSubmitting || disabled}
                onClick={() => void handleSubmit()}
                className="flex items-center justify-center gap-2 px-5 py-2.5 min-h-[44px] rounded-xl bg-[#0F5132] text-white font-bold text-sm hover:bg-[#145A32] disabled:opacity-60 transition-colors shadow-sm"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    جاري الرفع...
                  </>
                ) : (
                  <>
                    <Send className="w-4 h-4" />
                    {submitLabel}
                  </>
                )}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
