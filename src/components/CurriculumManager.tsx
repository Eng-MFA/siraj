import { useState, type ChangeEvent, type FormEvent } from 'react'
import {
  BookOpen,
  Edit3,
  FileText,
  ImagePlus,
  Layers,
  Link2,
  Loader2,
  Mic,
  Paperclip,
  Plus,
  Trash2,
  X,
} from 'lucide-react'
import {
  supabase,
  uploadCoverImage,
  uploadLessonAttachment,
} from '../lib/supabase'
import type {
  Chapter,
  Lesson,
  LessonAttachment,
  LessonAttachmentType,
} from '../types/database'
import { useToast } from './ToastProvider'

interface CurriculumManagerProps {
  chapters: Chapter[]
  lessons: Lesson[]
  initialMode?: 'chapters' | 'lessons'
  onChaptersUpdated: () => Promise<void>
  onLessonsUpdated: () => Promise<void>
}

export function CurriculumManager({
  chapters,
  lessons,
  initialMode = 'chapters',
  onChaptersUpdated,
  onLessonsUpdated,
}: CurriculumManagerProps) {
  const { showToast } = useToast()
  const [mode, setMode] = useState<'chapters' | 'lessons'>(initialMode)

  // Chapters state
  const [editingChapterId, setEditingChapterId] = useState<string | null>(null)
  const [chapterOrder, setChapterOrder] = useState(chapters.length + 1)
  const [chapterTitle, setChapterTitle] = useState('')
  const [chapterDesc, setChapterDesc] = useState('')
  const [chapterThumb, setChapterThumb] = useState('')
  const [isUploadingChapterImg, setIsUploadingChapterImg] = useState(false)
  const [isSavingChapter, setIsSavingChapter] = useState(false)

  // Lessons state
  const [editingLessonId, setEditingLessonId] = useState<string | null>(null)
  const [lessonChapterId, setLessonChapterId] = useState(chapters[0]?.id ?? '')
  const [lessonOrder, setLessonOrder] = useState(lessons.length + 1)
  const [lessonTitle, setLessonTitle] = useState('')
  const [lessonDesc, setLessonDesc] = useState('')
  const [lessonVideo, setLessonVideo] = useState('')
  const [lessonAudio, setLessonAudio] = useState('')
  const [lessonThumb, setLessonThumb] = useState('')
  const [lessonQuran, setLessonQuran] = useState('')
  const [lessonRules, setLessonRules] = useState('')
  const [hasAssignment, setHasAssignment] = useState(false)
  const [attachments, setAttachments] = useState<LessonAttachment[]>([])
  const [attType, setAttType] = useState<LessonAttachmentType>('pdf')
  const [attTitle, setAttTitle] = useState('')
  const [attUrl, setAttUrl] = useState('')
  const [isUploadingAtt, setIsUploadingAtt] = useState(false)
  const [isUploadingLessonImg, setIsUploadingLessonImg] = useState(false)
  const [isSavingLesson, setIsSavingLesson] = useState(false)

  const handleUploadChapterFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return

    setIsUploadingChapterImg(true)
    try {
      const publicUrl = await uploadCoverImage(file, 'chapters')
      setChapterThumb(publicUrl)
      showToast('تم رفع صورة الباب من جهازك بنجاح', 'success')
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'تعذر رفع الصورة',
        'error'
      )
    } finally {
      setIsUploadingChapterImg(false)
    }
  }

  const handleUploadLessonFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return

    setIsUploadingLessonImg(true)
    try {
      const publicUrl = await uploadCoverImage(file, 'lessons')
      setLessonThumb(publicUrl)
      showToast('تم رفع الصورة المصغرة للدرس بنجاح', 'success')
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'تعذر رفع الصورة',
        'error'
      )
    } finally {
      setIsUploadingLessonImg(false)
    }
  }

  const resetChapterForm = () => {
    setEditingChapterId(null)
    setChapterOrder(chapters.length + 1)
    setChapterTitle('')
    setChapterDesc('')
    setChapterThumb('')
  }

  const startEditChapter = (ch: Chapter) => {
    setMode('chapters')
    setEditingChapterId(ch.id)
    setChapterOrder(ch.sort_order)
    setChapterTitle(ch.title)
    setChapterDesc(ch.description)
    setChapterThumb(ch.thumbnail_url ?? '')
  }

  const handleSaveChapter = async (e: FormEvent) => {
    e.preventDefault()
    if (!supabase) return
    if (!chapterTitle.trim()) {
      showToast('يرجى إدخال اسم الباب', 'warning')
      return
    }

    setIsSavingChapter(true)
    try {
      const payload = {
        sort_order: Number(chapterOrder) || 1,
        title: chapterTitle.trim(),
        description: chapterDesc.trim(),
        thumbnail_url: chapterThumb.trim() || null,
      }

      if (editingChapterId) {
        const { error } = await supabase
          .from('chapters')
          .update(payload)
          .eq('id', editingChapterId)
        if (error) {
          showToast(`تعذر تعديل الباب: ${error.message}`, 'error')
          return
        }
        showToast('تم تحديث الباب بنجاح', 'success')
      } else {
        const { error } = await supabase.from('chapters').insert(payload)
        if (error) {
          showToast(`تعذر إضافة الباب: ${error.message}`, 'error')
          return
        }
        showToast('تمت إضافة الباب الجديد بنجاح', 'success')
      }

      resetChapterForm()
      await onChaptersUpdated()
    } finally {
      setIsSavingChapter(false)
    }
  }

  const handleDeleteChapter = async (chapterId: string) => {
    if (!supabase) return
    const { error } = await supabase.from('chapters').delete().eq('id', chapterId)
    if (error) {
      showToast(`تعذر حذف الباب: ${error.message}`, 'error')
      return
    }
    showToast('تم حذف الباب', 'info')
    if (editingChapterId === chapterId) resetChapterForm()
    await onChaptersUpdated()
    await onLessonsUpdated()
  }

  const resetLessonForm = () => {
    setEditingLessonId(null)
    setLessonChapterId(chapters[0]?.id ?? '')
    setLessonOrder(lessons.length + 1)
    setLessonTitle('')
    setLessonDesc('')
    setLessonVideo('')
    setLessonAudio('')
    setLessonThumb('')
    setLessonQuran('')
    setLessonRules('')
    setHasAssignment(false)
    setAttachments([])
    setAttTitle('')
    setAttUrl('')
  }

  const startEditLesson = (lesson: Lesson) => {
    setMode('lessons')
    setEditingLessonId(lesson.id)
    setLessonChapterId(lesson.chapter_id ?? chapters[0]?.id ?? '')
    setLessonOrder(lesson.order_index || lesson.level_order)
    setLessonTitle(lesson.title)
    setLessonDesc(lesson.description)
    setLessonVideo(lesson.video_url ?? '')
    setLessonAudio(lesson.audio_url ?? '')
    setLessonThumb(lesson.thumbnail_url ?? '')
    setLessonQuran(lesson.quran_text)
    setLessonRules(lesson.tajweed_rules_summary)
    setHasAssignment(Boolean(lesson.has_assignment))
    setAttachments(lesson.attachments ?? [])
  }

  const handleUploadAttachmentFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return

    setIsUploadingAtt(true)
    try {
      const publicUrl = await uploadLessonAttachment(file)
      const isPdf =
        file.type === 'application/pdf' ||
        file.name.toLowerCase().endsWith('.pdf')
      const detectedType: LessonAttachmentType = isPdf ? 'pdf' : 'image'
      const newAtt: LessonAttachment = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        title: attTitle.trim() || file.name,
        type: detectedType,
        url: publicUrl,
      }
      setAttachments((prev) => [...prev, newAtt])
      setAttTitle('')
      setAttUrl('')
      showToast('تم رفع الملحق وإضافته للدرس', 'success')
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'تعذر رفع الملحق',
        'error'
      )
    } finally {
      setIsUploadingAtt(false)
    }
  }

  const handleAddUrlAttachment = () => {
    if (!attTitle.trim() || !attUrl.trim()) {
      showToast('يرجى إدخال عنوان الملحق والرابط', 'warning')
      return
    }
    const newAtt: LessonAttachment = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title: attTitle.trim(),
      type: attType,
      url: attUrl.trim(),
    }
    setAttachments((prev) => [...prev, newAtt])
    setAttTitle('')
    setAttUrl('')
  }

  const handleRemoveAttachment = (attId: string) => {
    setAttachments((prev) => prev.filter((a) => a.id !== attId))
  }

  const handleSaveLesson = async (e: FormEvent) => {
    e.preventDefault()
    if (!supabase) return
    if (!lessonTitle.trim()) {
      showToast('يرجى إدخال عنوان الدرس', 'warning')
      return
    }
    if (hasAssignment && !lessonQuran.trim()) {
      showToast('يرجى إدخال الآيات القرآنية المطلوبة للواجب', 'warning')
      return
    }

    setIsSavingLesson(true)
    try {
      const orderNum = Number(lessonOrder) || 1
      const payload = {
        chapter_id: lessonChapterId || null,
        level_order: orderNum,
        order_index: orderNum,
        title: lessonTitle.trim(),
        description: lessonDesc.trim(),
        video_url: lessonVideo.trim() || null,
        audio_url: lessonAudio.trim() || null,
        thumbnail_url: lessonThumb.trim() || null,
        has_assignment: hasAssignment,
        requires_recitation: hasAssignment,
        attachments,
        quran_text: hasAssignment ? lessonQuran.trim() : '',
        tajweed_rules_summary: lessonRules.trim(),
      }

      if (editingLessonId) {
        const { error } = await supabase
          .from('lessons')
          .update(payload)
          .eq('id', editingLessonId)
        if (error) {
          showToast(`تعذر تعديل الدرس: ${error.message}`, 'error')
          return
        }
        showToast('تم تحديث الدرس بنجاح', 'success')
      } else {
        const { error } = await supabase.from('lessons').insert(payload)
        if (error) {
          showToast(`تعذر إضافة الدرس: ${error.message}`, 'error')
          return
        }
        showToast(
          'تمت إضافة الدرس الجديد وإرسال إشعار لجميع المشتركين في الباب',
          'success'
        )
      }

      resetLessonForm()
      await onLessonsUpdated()
    } finally {
      setIsSavingLesson(false)
    }
  }

  const handleDeleteLesson = async (lessonId: string) => {
    if (!supabase) return
    const { error } = await supabase.from('lessons').delete().eq('id', lessonId)
    if (error) {
      showToast(`تعذر حذف الدرس: ${error.message}`, 'error')
      return
    }
    showToast('تم حذف الدرس', 'info')
    if (editingLessonId === lessonId) resetLessonForm()
    await onLessonsUpdated()
  }

  return (
    <div className="space-y-5">
      {/* Mode Switcher */}
      <div className="flex flex-wrap items-center gap-2 bg-white p-2 rounded-2xl border border-slate-200 shadow-xs w-fit">
        <button
          type="button"
          onClick={() => setMode('chapters')}
          className={`inline-flex items-center gap-2 px-4 py-2 min-h-[42px] rounded-xl text-xs sm:text-sm font-bold transition-colors ${
            mode === 'chapters'
              ? 'bg-[#0F5132] text-white'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <Layers className="w-4 h-4" />
          إدارة الأبواب ({chapters.length})
        </button>

        <button
          type="button"
          onClick={() => setMode('lessons')}
          className={`inline-flex items-center gap-2 px-4 py-2 min-h-[42px] rounded-xl text-xs sm:text-sm font-bold transition-colors ${
            mode === 'lessons'
              ? 'bg-[#0F5132] text-white'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <BookOpen className="w-4 h-4" />
          إدارة الدروس ({lessons.length})
        </button>
      </div>

      {/* Chapters Manager */}
      {mode === 'chapters' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-6 bg-white rounded-3xl border border-slate-200 shadow-xs p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="text-lg font-bold text-[#1E293B]">
                {editingChapterId ? 'تعديل الباب' : 'إضافة باب دراسي جديد'}
              </h2>
              {editingChapterId && (
                <button
                  type="button"
                  onClick={resetChapterForm}
                  className="text-xs font-bold text-slate-500 hover:text-slate-800"
                >
                  إلغاء التعديل
                </button>
              )}
            </div>

            <form
              onSubmit={(e) => void handleSaveChapter(e)}
              className="space-y-3.5"
            >
              <div className="grid grid-cols-4 gap-3">
                <div className="col-span-1 space-y-1">
                  <label className="block text-xs font-bold text-slate-700">
                    الترتيب
                  </label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={chapterOrder}
                    onChange={(e) =>
                      setChapterOrder(Number(e.target.value) || 1)
                    }
                    className="w-full px-3 py-2.5 min-h-[44px] rounded-xl border border-slate-300 text-sm text-center"
                  />
                </div>
                <div className="col-span-3 space-y-1">
                  <label className="block text-xs font-bold text-slate-700">
                    اسم الباب (مثال: التجويد)
                  </label>
                  <input
                    type="text"
                    required
                    value={chapterTitle}
                    onChange={(e) => setChapterTitle(e.target.value)}
                    placeholder="مثال: التجويد"
                    className="w-full px-3.5 py-2.5 min-h-[44px] rounded-xl border border-slate-300 text-sm"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-bold text-slate-700">
                  وصف الباب
                </label>
                <textarea
                  rows={2}
                  value={chapterDesc}
                  onChange={(e) => setChapterDesc(e.target.value)}
                  placeholder="نبذة مختصرة عن موضوعات الباب..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
                />
              </div>

              {/* Upload Chapter Image from Device */}
              <div className="space-y-2">
                <label className="block text-xs font-bold text-slate-700">
                  صورة غلاف الباب (رفع من الجهاز أو رابط)
                </label>

                <div className="flex flex-wrap items-center gap-2.5">
                  <label className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] rounded-xl bg-amber-50 border border-[#C59B27]/60 text-[#8B6914] font-bold text-xs cursor-pointer hover:bg-amber-100 transition-colors">
                    {isUploadingChapterImg ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <ImagePlus className="w-4 h-4" />
                    )}
                    <span>
                      {isUploadingChapterImg
                        ? 'جاري رفع الصورة...'
                        : 'رفع صورة من الجهاز'}
                    </span>
                    <input
                      type="file"
                      accept="image/*"
                      disabled={isUploadingChapterImg}
                      onChange={(e) => void handleUploadChapterFile(e)}
                      className="hidden"
                    />
                  </label>

                  <input
                    type="url"
                    dir="ltr"
                    value={chapterThumb}
                    onChange={(e) => setChapterThumb(e.target.value)}
                    placeholder="أو الصق رابط صورة (اختياري)"
                    className="flex-1 min-w-[180px] px-3.5 py-2.5 min-h-[44px] rounded-xl border border-slate-300 text-xs text-right"
                  />
                </div>

                {chapterThumb && (
                  <div className="relative w-full h-36 rounded-2xl overflow-hidden border border-slate-200 bg-slate-50">
                    <img
                      src={chapterThumb}
                      alt="معاينة غلاف الباب"
                      className="w-full h-full object-cover"
                    />
                    <button
                      type="button"
                      onClick={() => setChapterThumb('')}
                      className="absolute top-2 left-2 p-1.5 rounded-full bg-black/60 text-white hover:bg-black/80"
                      aria-label="إزالة الصورة"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                )}
              </div>

              <button
                type="submit"
                disabled={isSavingChapter || isUploadingChapterImg}
                className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 min-h-[46px] rounded-xl bg-[#0F5132] text-white font-bold text-sm hover:bg-[#145A32] disabled:opacity-60 transition-colors"
              >
                {isSavingChapter ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Plus className="w-4 h-4" />
                )}
                {editingChapterId ? 'حفظ تعديلات الباب' : 'إضافة الباب للمنصة'}
              </button>
            </form>
          </div>

          <div className="lg:col-span-6 bg-white rounded-3xl border border-slate-200 shadow-xs p-5 sm:p-6 space-y-4">
            <h3 className="text-base font-bold text-[#1E293B]">
              الأبواب الحالية ({chapters.length})
            </h3>
            <div className="space-y-3">
              {chapters.map((ch) => (
                <div
                  key={ch.id}
                  className="p-4 rounded-2xl border border-slate-200 bg-[#FAF8F5] flex items-start justify-between gap-3"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    {ch.thumbnail_url && (
                      <img
                        src={ch.thumbnail_url}
                        alt={ch.title}
                        className="w-14 h-14 rounded-xl object-cover border border-slate-200 shrink-0"
                      />
                    )}
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="px-2 py-0.5 rounded-lg bg-[#0F5132] text-white text-xs font-bold">
                          {ch.sort_order}
                        </span>
                        <h4 className="font-bold text-sm text-[#1E293B] truncate">
                          باب {ch.title}
                        </h4>
                      </div>
                      <p className="text-xs text-slate-600 line-clamp-2">
                        {ch.description}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => startEditChapter(ch)}
                      className="p-2 min-h-[38px] min-w-[38px] rounded-xl bg-white border border-slate-300 text-slate-700 hover:bg-slate-100 flex items-center justify-center"
                      aria-label="تعديل الباب"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDeleteChapter(ch.id)}
                      className="p-2 min-h-[38px] min-w-[38px] rounded-xl bg-rose-50 border border-rose-200 text-rose-700 hover:bg-rose-100 flex items-center justify-center"
                      aria-label="حذف الباب"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Lessons Manager */}
      {mode === 'lessons' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-6 bg-white rounded-3xl border border-slate-200 shadow-xs p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="text-lg font-bold text-[#1E293B]">
                {editingLessonId ? 'تعديل الدرس' : 'إضافة درس تجويد جديد'}
              </h2>
              {editingLessonId && (
                <button
                  type="button"
                  onClick={resetLessonForm}
                  className="text-xs font-bold text-slate-500 hover:text-slate-800"
                >
                  إلغاء التعديل
                </button>
              )}
            </div>

            <form
              onSubmit={(e) => void handleSaveLesson(e)}
              className="space-y-3.5"
            >
              <div className="space-y-1">
                <label className="block text-xs font-bold text-slate-700">
                  الباب التابع له الدرس
                </label>
                <select
                  value={lessonChapterId}
                  onChange={(e) => setLessonChapterId(e.target.value)}
                  className="w-full px-3.5 py-2.5 min-h-[44px] rounded-xl border border-slate-300 bg-white text-sm"
                >
                  <option value="">-- عام (بدون باب) --</option>
                  {chapters.map((ch) => (
                    <option key={ch.id} value={ch.id}>
                      باب {ch.title}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-4 gap-3">
                <div className="col-span-1 space-y-1">
                  <label className="block text-xs font-bold text-slate-700">
                    الترتيب
                  </label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={lessonOrder}
                    onChange={(e) =>
                      setLessonOrder(Number(e.target.value) || 1)
                    }
                    className="w-full px-3 py-2.5 min-h-[44px] rounded-xl border border-slate-300 text-sm text-center"
                  />
                </div>
                <div className="col-span-3 space-y-1">
                  <label className="block text-xs font-bold text-slate-700">
                    عنوان الدرس
                  </label>
                  <input
                    type="text"
                    required
                    value={lessonTitle}
                    onChange={(e) => setLessonTitle(e.target.value)}
                    placeholder="مثال: أحكام المد الفرعي"
                    className="w-full px-3.5 py-2.5 min-h-[44px] rounded-xl border border-slate-300 text-sm"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-bold text-slate-700">
                  وصف مختصر
                </label>
                <input
                  type="text"
                  value={lessonDesc}
                  onChange={(e) => setLessonDesc(e.target.value)}
                  placeholder="وصف مبسط لأهداف الدرس"
                  className="w-full px-3.5 py-2.5 min-h-[44px] rounded-xl border border-slate-300 text-sm"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="block text-xs font-bold text-slate-700">
                    رابط الفيديو المباشر (Cloudflare R2 أو YouTube)
                  </label>
                  <input
                    type="url"
                    dir="ltr"
                    value={lessonVideo}
                    onChange={(e) => setLessonVideo(e.target.value)}
                    placeholder="https://pub-xxx.r2.dev/lesson.mp4"
                    className="w-full px-3.5 py-2.5 min-h-[44px] rounded-xl border border-slate-300 text-sm text-right"
                  />
                </div>

                <div className="space-y-1">
                  <label className="block text-xs font-bold text-slate-700">
                    رابط الصوت لتوفير الباقة (Cloudflare R2)
                  </label>
                  <input
                    type="url"
                    dir="ltr"
                    value={lessonAudio}
                    onChange={(e) => setLessonAudio(e.target.value)}
                    placeholder="https://pub-xxx.r2.dev/lesson.mp3"
                    className="w-full px-3.5 py-2.5 min-h-[44px] rounded-xl border border-slate-300 text-sm text-right"
                  />
                </div>
              </div>

              {/* Upload Lesson Thumbnail from Device */}
              <div className="space-y-2">
                <label className="block text-xs font-bold text-slate-700">
                  الصورة المصغرة للدرس (رفع من الجهاز أو رابط — اختياري)
                </label>
                <div className="flex flex-wrap items-center gap-2.5">
                  <label className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] rounded-xl bg-amber-50 border border-[#C59B27]/60 text-[#8B6914] font-bold text-xs cursor-pointer hover:bg-amber-100 transition-colors">
                    {isUploadingLessonImg ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <ImagePlus className="w-4 h-4" />
                    )}
                    <span>
                      {isUploadingLessonImg
                        ? 'جاري رفع الصورة...'
                        : 'رفع صورة من الجهاز'}
                    </span>
                    <input
                      type="file"
                      accept="image/*"
                      disabled={isUploadingLessonImg}
                      onChange={(e) => void handleUploadLessonFile(e)}
                      className="hidden"
                    />
                  </label>

                  <input
                    type="url"
                    dir="ltr"
                    value={lessonThumb}
                    onChange={(e) => setLessonThumb(e.target.value)}
                    placeholder="يُستخدم غلاف اليوتيوب تلقائياً إن تُرك فارغاً"
                    className="flex-1 min-w-[180px] px-3.5 py-2.5 min-h-[44px] rounded-xl border border-slate-300 text-xs text-right"
                  />
                </div>

                {lessonThumb && (
                  <div className="relative w-full h-32 rounded-2xl overflow-hidden border border-slate-200 bg-slate-50">
                    <img
                      src={lessonThumb}
                      alt="معاينة صورة الدرس"
                      className="w-full h-full object-cover"
                    />
                    <button
                      type="button"
                      onClick={() => setLessonThumb('')}
                      className="absolute top-2 left-2 p-1.5 rounded-full bg-black/60 text-white hover:bg-black/80"
                      aria-label="إزالة الصورة"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                )}
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-bold text-slate-700">
                  ملخص أحكام التجويد
                </label>
                <textarea
                  rows={4}
                  value={lessonRules}
                  onChange={(e) => setLessonRules(e.target.value)}
                  placeholder="نقاط واضحة تشرح أحكام الدرس..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
                />
              </div>

              {/* Has Assignment Toggle */}
              <label className="flex items-center justify-between gap-3 p-3.5 rounded-2xl bg-[#FAF8F5] border border-[#C59B27]/40 cursor-pointer">
                <div className="flex items-center gap-2.5">
                  <Mic className="w-4 h-4 text-[#0F5132]" />
                  <div>
                    <p className="text-xs sm:text-sm font-bold text-[#1E293B]">
                      تفعيل واجب / تسجيل تلاوة لهذا الدرس
                    </p>
                    <p className="text-[11px] text-slate-500">
                      عند الإلغاء يختفي مستطيل الآيات المطلوبة ومسجل الصوت تماماً من صفحة الطالب
                    </p>
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={hasAssignment}
                  onChange={(e) => setHasAssignment(e.target.checked)}
                  className="w-5 h-5 accent-[#0F5132] rounded cursor-pointer shrink-0"
                />
              </label>

              {hasAssignment && (
                <div className="space-y-1">
                  <label className="block text-xs font-bold text-slate-700">
                    الآيات القرآنية المطلوبة للواجب
                  </label>
                  <textarea
                    rows={4}
                    required
                    value={lessonQuran}
                    onChange={(e) => setLessonQuran(e.target.value)}
                    placeholder="اكتب الآيات بالتشكيل..."
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-base font-quran leading-loose"
                  />
                </div>
              )}

              {/* Lesson Attachments (PDF / Image / Link) */}
              <div className="rounded-2xl bg-[#FAF8F5] border border-slate-200 p-4 space-y-3">
                <div className="flex items-center gap-2 text-xs font-bold text-[#0F5132]">
                  <Paperclip className="w-4 h-4 text-[#C59B27]" />
                  <span>ملحقات الدرس (PDF / صور / روابط إضافية)</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <select
                    value={attType}
                    onChange={(e) =>
                      setAttType(e.target.value as LessonAttachmentType)
                    }
                    className="px-3 py-2 min-h-[40px] rounded-xl border border-slate-300 bg-white text-xs font-bold"
                  >
                    <option value="pdf">ملف PDF</option>
                    <option value="image">صورة</option>
                    <option value="link">رابط إضافي</option>
                  </select>

                  <input
                    type="text"
                    value={attTitle}
                    onChange={(e) => setAttTitle(e.target.value)}
                    placeholder="اسم الملحق (مثال: ملخص PDF)"
                    className="sm:col-span-2 px-3 py-2 min-h-[40px] rounded-xl border border-slate-300 bg-white text-xs"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {attType !== 'link' && (
                    <label className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] rounded-xl bg-amber-50 border border-[#C59B27]/60 text-[#8B6914] text-xs font-bold cursor-pointer hover:bg-amber-100">
                      {isUploadingAtt ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <FileText className="w-3.5 h-3.5" />
                      )}
                      <span>
                        {isUploadingAtt
                          ? 'جاري الرفع...'
                          : attType === 'pdf'
                            ? 'رفع ملف PDF من الجهاز'
                            : 'رفع صورة من الجهاز'}
                      </span>
                      <input
                        type="file"
                        accept={attType === 'pdf' ? 'application/pdf' : 'image/*'}
                        disabled={isUploadingAtt}
                        onChange={(e) => void handleUploadAttachmentFile(e)}
                        className="hidden"
                      />
                    </label>
                  )}

                  <input
                    type="url"
                    dir="ltr"
                    value={attUrl}
                    onChange={(e) => setAttUrl(e.target.value)}
                    placeholder="أو الصق الرابط هنا https://..."
                    className="flex-1 min-w-[160px] px-3 py-2 min-h-[40px] rounded-xl border border-slate-300 bg-white text-xs text-right"
                  />

                  <button
                    type="button"
                    onClick={handleAddUrlAttachment}
                    className="inline-flex items-center gap-1 px-3 py-2 min-h-[40px] rounded-xl bg-[#0F5132] text-white text-xs font-bold hover:bg-[#145A32]"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    إضافة
                  </button>
                </div>

                {attachments.length > 0 && (
                  <div className="space-y-1.5 pt-1">
                    {attachments.map((att) => (
                      <div
                        key={att.id}
                        className="flex items-center justify-between gap-2 bg-white px-3 py-2 rounded-xl border border-slate-200 text-xs"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          {att.type === 'pdf' ? (
                            <FileText className="w-4 h-4 text-rose-600 shrink-0" />
                          ) : att.type === 'image' ? (
                            <ImagePlus className="w-4 h-4 text-emerald-600 shrink-0" />
                          ) : (
                            <Link2 className="w-4 h-4 text-sky-600 shrink-0" />
                          )}
                          <span className="font-bold truncate">{att.title}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleRemoveAttachment(att.id)}
                          className="text-rose-500 hover:text-rose-700 p-1"
                          aria-label="حذف الملحق"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <button
                type="submit"
                disabled={isSavingLesson || isUploadingLessonImg}
                className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 min-h-[46px] rounded-xl bg-[#0F5132] text-white font-bold text-sm hover:bg-[#145A32] disabled:opacity-60 transition-colors"
              >
                {isSavingLesson ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Plus className="w-4 h-4" />
                )}
                {editingLessonId
                  ? 'حفظ التعديلات'
                  : 'إضافة الدرس وإشعار المشتركين'}
              </button>
            </form>
          </div>

          <div className="lg:col-span-6 bg-white rounded-3xl border border-slate-200 shadow-xs p-5 sm:p-6 space-y-4">
            <h3 className="text-base font-bold text-[#1E293B]">
              الدروس الحالية ({lessons.length})
            </h3>
            <div className="space-y-3">
              {lessons.map((lesson) => {
                const chapterTitleName = chapters.find(
                  (c) => c.id === lesson.chapter_id
                )?.title
                return (
                  <div
                    key={lesson.id}
                    className="p-4 rounded-2xl border border-slate-200 bg-[#FAF8F5] flex items-start justify-between gap-3"
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      {lesson.thumbnail_url && (
                        <img
                          src={lesson.thumbnail_url}
                          alt={lesson.title}
                          className="w-14 h-14 rounded-xl object-cover border border-slate-200 shrink-0"
                        />
                      )}
                      <div className="space-y-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="px-2 py-0.5 rounded-lg bg-[#0F5132] text-white text-xs font-bold">
                            {lesson.level_order}
                          </span>
                          {chapterTitleName && (
                            <span className="px-2 py-0.5 rounded-lg bg-amber-100 text-amber-900 text-[11px] font-bold">
                              باب {chapterTitleName}
                            </span>
                          )}
                          <h4 className="font-bold text-sm text-[#1E293B]">
                            {lesson.title}
                          </h4>
                        </div>
                        <p className="text-xs text-slate-600 line-clamp-2">
                          {lesson.description}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => startEditLesson(lesson)}
                        className="p-2 min-h-[38px] min-w-[38px] rounded-xl bg-white border border-slate-300 text-slate-700 hover:bg-slate-100 flex items-center justify-center"
                        aria-label="تعديل الدرس"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteLesson(lesson.id)}
                        className="p-2 min-h-[38px] min-w-[38px] rounded-xl bg-rose-50 border border-rose-200 text-rose-700 hover:bg-rose-100 flex items-center justify-center"
                        aria-label="حذف الدرس"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
