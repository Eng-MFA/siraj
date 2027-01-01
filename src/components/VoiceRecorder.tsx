import { useEffect, useRef, useState } from 'react'
import {
  AlertCircle,
  Loader2,
  Mic,
  Pause,
  Play,
  RotateCcw,
  Send,
  Square,
  Trash2,
} from 'lucide-react'
import { formatDuration } from '../utils/formatters'
import { ConfirmDialog } from './ui/ConfirmDialog'
import { WaveformPlayer } from './WaveformPlayer'

interface VoiceRecorderProps {
  onSubmit?: (blob: Blob, durationSeconds: number) => Promise<void>
  onRecorded?: (blob: Blob | null, durationSeconds: number) => void
  onDirtyChange?: (isDirty: boolean) => void
  submitLabel?: string
  recipientGender?: 'male' | 'female'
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
    if (
      typeof MediaRecorder !== 'undefined' &&
      MediaRecorder.isTypeSupported(type)
    ) {
      return type
    }
  }
  return ''
}

export function VoiceRecorder({
  onSubmit,
  onRecorded,
  onDirtyChange,
  submitLabel = 'إرسال الواجب',
  recipientGender = 'male',
  compact = false,
  disabled = false,
}: VoiceRecorderProps) {
  const [isRecording, setIsRecording] = useState(false)
  const [isPaused, setIsPaused] = useState(false)
  const [supportsPause, setSupportsPause] = useState(false)
  const [seconds, setSeconds] = useState(0)
  const [recordedBlob, setRecordedBlob] = useState<Blob | null>(null)
  const [micError, setMicError] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [confirmDiscardOpen, setConfirmDiscardOpen] = useState(false)
  const [confirmSubmitOpen, setConfirmSubmitOpen] = useState(false)

  const mediaRecorderRef = useRef<MediaRecorder | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const chunksRef = useRef<BlobPart[]>([])
  const timerRef = useRef<number | null>(null)
  const secondsRef = useRef(0)

  const isDirty = isRecording || isPaused || recordedBlob !== null

  useEffect(() => {
    onDirtyChange?.(isDirty)
    if (typeof document !== 'undefined') {
      document.body.dataset.sirajRecording = isDirty ? 'true' : 'false'
    }
    return () => {
      if (typeof document !== 'undefined') {
        document.body.dataset.sirajRecording = 'false'
      }
    }
  }, [isDirty, onDirtyChange])

  // Prevent accidental tab close while recording or holding an unsaved audio clip
  useEffect(() => {
    if (!isDirty) return
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', handleBeforeUnload)
    return () => window.removeEventListener('beforeunload', handleBeforeUnload)
  }, [isDirty])

  const stopTimer = () => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current)
      timerRef.current = null
    }
  }

  const startTimer = () => {
    stopTimer()
    timerRef.current = window.setInterval(() => {
      secondsRef.current += 1
      setSeconds(secondsRef.current)
    }, 1000)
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
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === 'undefined'
    ) {
      setMicError(
        'متصفحك الحالي لا يدعم التسجيل الصوتي المباشر. يُنصح باستخدام متصفح حديث مثل Chrome أو Safari أو Edge.'
      )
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
      setSupportsPause(
        typeof recorder.pause === 'function' &&
          typeof recorder.resume === 'function'
      )
      chunksRef.current = []
      secondsRef.current = 0
      setSeconds(0)
      setIsPaused(false)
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
        setIsPaused(false)
        onRecorded?.(blob, dur)
      }

      recorder.start(500)
      setIsRecording(true)
      startTimer()
    } catch (err) {
      cleanupStream()
      const name = err instanceof Error ? err.name : ''
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        setMicError(
          'تم رفض إذن الميكروفون. اضغط على أيقونة القفل أو الإعدادات بجوار رابط الموقع واسمح باستخدام الميكروفون ثم أعد المحاولة.'
        )
      } else if (name === 'NotFoundError') {
        setMicError(
          'لم يتم العثور على ميكروفون متصل بهذا الجهاز. يرجى توصيل ميكروفون أو سماعة والمحاولة مجدداً.'
        )
      } else {
        setMicError(
          'تعذر بدء التسجيل الصوتي. يرجى التأكد من أن الميكروفون غير مستخدم في تطبيق آخر ثم المحاولة مجدداً.'
        )
      }
    }
  }

  const togglePauseRecording = () => {
    const recorder = mediaRecorderRef.current
    if (!recorder) return
    try {
      if (recorder.state === 'recording') {
        recorder.pause()
        stopTimer()
        setIsPaused(true)
      } else if (recorder.state === 'paused') {
        recorder.resume()
        startTimer()
        setIsPaused(false)
      }
    } catch {
      // Some older browsers fail pause/resume gracefully
      setSupportsPause(false)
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
    setIsPaused(false)
    setMicError(null)
    setConfirmDiscardOpen(false)
    onRecorded?.(null, 0)
  }

  const handleSubmit = async () => {
    if (!recordedBlob || !onSubmit || isSubmitting) return

    // Only verify connectivity with a real lightweight request if navigator.onLine reports false
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      const controller = new AbortController()
      const timeoutId = window.setTimeout(() => controller.abort(), 5000)
      try {
        await fetch(`/manifest.webmanifest?t=${Date.now()}`, {
          method: 'GET',
          cache: 'no-store',
          signal: controller.signal,
        })
      } catch {
        setMicError(
          'لا يوجد اتصال بالإنترنت حالياً. احتفظ بهذه الصفحة وحاول الإرسال عند عودة الاتصال.'
        )
        setConfirmSubmitOpen(false)
        return
      } finally {
        window.clearTimeout(timeoutId)
      }
    }

    setConfirmSubmitOpen(false)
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
      className={`rounded-[18px] border border-[#EADFC4] bg-[#FFFDF6] ${
        compact ? 'p-4 space-y-3' : 'p-5 sm:p-6 space-y-4'
      }`}
    >
      {micError && (
        <div
          role="alert"
          className="flex items-start gap-2.5 p-3.5 rounded-[16px] bg-[#5A2A12]/10 border border-[#5A2A12]/30 text-[#5A2A12] text-[14px] leading-relaxed"
        >
          <AlertCircle className="w-5 h-5 shrink-0 mt-0.5 text-[#5A2A12]" />
          <span>{micError}</span>
        </div>
      )}

      {!recordedBlob ? (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3 w-full sm:w-auto">
            <div className="relative flex items-center justify-center">
              {isRecording && !isPaused && (
                <span className="absolute inset-0 rounded-full bg-[#5A2A12] animate-pulse-ring" />
              )}
              <button
                type="button"
                disabled={disabled}
                onClick={isRecording ? stopRecording : () => void startRecording()}
                className={`relative z-10 flex items-center justify-center gap-2 px-6 min-h-[50px] rounded-[25px] font-semibold text-[15px] transition-opacity disabled:opacity-50 cursor-pointer ${
                  isRecording
                    ? 'bg-[#5A2A12] text-[#F6F1E3] hover:opacity-95'
                    : 'bg-[#35482A] text-[#F6F1E3] hover:opacity-95'
                }`}
              >
                {isRecording ? (
                  <>
                    <Square className="w-4 h-4 fill-current" />
                    إيقاف وإنهاء التسجيل
                  </>
                ) : (
                  <>
                    <Mic className="w-5 h-5 text-[#F2BE82]" />
                    {compact ? 'سجّل ملاحظة صوتية' : 'بدء تسجيل التلاوة'}
                  </>
                )}
              </button>
            </div>

            {isRecording && supportsPause && (
              <button
                type="button"
                onClick={togglePauseRecording}
                className="inline-flex items-center justify-center gap-2 px-4 min-h-[46px] rounded-[23px] bg-[#EADFC4] text-[#35482A] font-semibold text-[14px] hover:opacity-90 transition-opacity cursor-pointer"
              >
                {isPaused ? (
                  <>
                    <Play className="w-4 h-4" />
                    استئناف
                  </>
                ) : (
                  <>
                    <Pause className="w-4 h-4" />
                    إيقاف مؤقت
                  </>
                )}
              </button>
            )}

            <div className="flex flex-col">
              <span
                role="status"
                className={`text-[13px] font-semibold ${
                  isRecording ? 'text-[#5A2A12]' : 'text-[#5E7040]'
                }`}
              >
                {isRecording
                  ? isPaused
                    ? 'التسجيل متوقف مؤقتاً'
                    : 'جاري التسجيل الآن...'
                  : 'جاهز للتسجيل'}
              </span>
              <span
                dir="ltr"
                className="font-mono text-lg font-bold text-[#35482A] tabular-nums text-right"
              >
                {formatDuration(seconds)}
              </span>
            </div>
          </div>

          {!compact && (
            <span className="text-[13px] text-[#5E7040] bg-[#F6F1E3] px-3.5 py-2 rounded-[14px] border border-[#EADFC4]">
              تسجيل مضغوط تلقائياً لتوفير باقة الإنترنت
            </span>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <span className="text-[14px] font-bold text-[#35482A]">
              تم تسجيل الصوت — استمع إليه للتأكد قبل الإرسال
            </span>
            <span className="text-[13px] font-mono font-bold text-[#5E7040]">
              المدة: {formatDuration(seconds)}
            </span>
          </div>

          <WaveformPlayer
            audioSource={recordedBlob}
            label="معاينة التسجيل قبل الإرسال"
            height={compact ? 44 : 56}
            compact={compact}
          />

          <div className="flex flex-wrap items-center justify-end gap-2.5">
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => setConfirmDiscardOpen(true)}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[46px] rounded-[23px] bg-[#EADFC4] text-[#35482A] font-semibold text-[14px] hover:opacity-90 transition-opacity disabled:opacity-50 cursor-pointer"
            >
              {compact ? (
                <RotateCcw className="w-4 h-4" />
              ) : (
                <Trash2 className="w-4 h-4" />
              )}
              إعادة التسجيل
            </button>

            {onSubmit && (
              <button
                type="button"
                disabled={isSubmitting || disabled}
                onClick={() => setConfirmSubmitOpen(true)}
                className="inline-flex items-center justify-center gap-2 px-6 py-2.5 min-h-[46px] rounded-[23px] bg-[#35482A] text-[#F6F1E3] font-semibold text-[15px] hover:opacity-95 disabled:opacity-60 transition-opacity cursor-pointer"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    جاري رفع التسجيل وحفظ الواجب...
                  </>
                ) : (
                  <>
                    <Send className="w-4 h-4 text-[#F2BE82]" />
                    {submitLabel}
                  </>
                )}
              </button>
            )}
          </div>
        </div>
      )}

      <ConfirmDialog
        isOpen={confirmSubmitOpen}
        title={
          recipientGender === 'female'
            ? 'تأكيد إرسال الواجب للمعلمة'
            : 'تأكيد إرسال الواجب للشيخ'
        }
        description={
          recipientGender === 'female'
            ? `هل استمعتِ لتسجيلك (${formatDuration(seconds)}) وتريدين إرساله الآن للمعلمة للمراجعة والتصحيح؟`
            : `هل استمعت لتسجيلك (${formatDuration(seconds)}) وتريد إرساله الآن للشيخ للمراجعة والتصحيح؟`
        }
        confirmLabel={
          recipientGender === 'female'
            ? 'نعم، أرسل للمعلمة'
            : 'نعم، أرسل للشيخ'
        }
        cancelLabel="مراجعة التسجيل أولاً"
        variant="warning"
        isLoading={isSubmitting}
        onConfirm={() => void handleSubmit()}
        onCancel={() => setConfirmSubmitOpen(false)}
      />

      <ConfirmDialog
        isOpen={confirmDiscardOpen}
        title="تأكيد حذف التسجيل الحالي"
        description="هل أنت متأكد من حذف هذا التسجيل الصوتي؟ لا يمكن التراجع عن هذه الخطوة وسيتعيّن عليك إعادة التسجيل من البداية."
        confirmLabel="نعم، احذف وأعد التسجيل"
        cancelLabel="الاحتفاظ بالتسجيل"
        variant="danger"
        onConfirm={resetRecording}
        onCancel={() => setConfirmDiscardOpen(false)}
      />
    </div>
  )
}
