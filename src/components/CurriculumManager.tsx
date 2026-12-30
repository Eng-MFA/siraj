import {
  useEffect,
  useMemo,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react'
import {
  BookOpen,
  CheckCircle2,
  Edit3,
  FileText,
  Headphones,
  ImagePlus,
  Layers,
  Link2,
  Loader2,
  Lock,
  Mic,
  Paperclip,
  Plus,
  Search,
  Trash2,
  Unlock,
  Upload,
  X,
} from 'lucide-react'
import {
  supabase,
  uploadAssignmentAudio,
  uploadCoverImage,
  uploadLessonAttachment,
} from '../lib/supabase'
import type {
  Chapter,
  Lesson,
  LessonAttachment,
  LessonAttachmentType,
} from '../types/database'
import {
  encodeAssignmentMetaAttachment,
  getRequiredLessonIds,
  getVisibleAttachments,
  isAssignmentItem,
  isEducationalLesson,
} from '../utils/formatters'
import {
  fetchAyahRange,
  fetchSurahList,
  hasTajweedMarkup,
  toArabicDigits,
  type QuranSurahMeta,
} from '../utils/quranApi'
import { renderTajweedQuranText } from '../utils/tajweedHighlighter'
import { useToast } from './ToastProvider'
import { ConfirmDialog } from './ui/ConfirmDialog'
import { MushafFrame } from './ui/MushafFrame'
import { VoiceRecorder } from './VoiceRecorder'
import { WaveformPlayer } from './WaveformPlayer'

interface CurriculumManagerProps {
  chapters: Chapter[]
  lessons: Lesson[]
  initialMode?: 'chapters' | 'lessons' | 'assignments'
  onChaptersUpdated: () => Promise<void>
  onLessonsUpdated: () => Promise<void>
}

/**
 * Inserts/updates a row in public.lessons with automatic fallback if the remote
 * database has not yet run the ALTER TABLE adding item_type / required_lesson_ids.
 * Prerequisite metadata is always mirrored inside attachments JSONB as well so
 * everything works seamlessly before and after applying the SQL upgrade.
 */
async function saveLessonTableRow(
  payload: Record<string, unknown>,
  editingId: string | null
) {
  if (!supabase) {
    return { error: new Error('عميل Supabase غير مهيأ') }
  }

  const execute = (body: Record<string, unknown>) =>
    editingId
      ? supabase!.from('lessons').update(body).eq('id', editingId)
      : supabase!.from('lessons').insert(body)

  const first = await execute(payload)
  if (!first.error) return first

  const errMsg = `${first.error.message ?? ''} ${first.error.details ?? ''}`
  const isMissingColumn =
    first.error.code === 'PGRST204' ||
    errMsg.includes('item_type') ||
    errMsg.includes('required_lesson_ids') ||
    errMsg.includes('schema cache')

  if (!isMissingColumn) return first

  const fallbackPayload = { ...payload }
  delete fallbackPayload.item_type
  delete fallbackPayload.required_lesson_ids
  return execute(fallbackPayload)
}

export function CurriculumManager({
  chapters,
  lessons,
  initialMode = 'chapters',
  onChaptersUpdated,
  onLessonsUpdated,
}: CurriculumManagerProps) {
  const { showToast } = useToast()
  const [mode, setMode] = useState<'chapters' | 'lessons' | 'assignments'>(
    initialMode
  )
  const [subView, setSubView] = useState<'form' | 'list'>('form')
  const [lessonFormStep, setLessonFormStep] = useState<1 | 2>(1)

  const educationalLessons = useMemo(
    () =>
      lessons
        .filter(isEducationalLesson)
        .slice()
        .sort(
          (a, b) =>
            (a.order_index || a.level_order) - (b.order_index || b.level_order)
        ),
    [lessons]
  )

  const assignmentItems = useMemo(
    () =>
      lessons
        .filter(isAssignmentItem)
        .slice()
        .sort(
          (a, b) =>
            (a.order_index || a.level_order) - (b.order_index || b.level_order)
        ),
    [lessons]
  )

  // Chapters state
  const [editingChapterId, setEditingChapterId] = useState<string | null>(null)
  const [chapterOrder, setChapterOrder] = useState(chapters.length + 1)
  const [chapterTitle, setChapterTitle] = useState('')
  const [chapterDesc, setChapterDesc] = useState('')
  const [chapterThumb, setChapterThumb] = useState('')
  const [isUploadingChapterImg, setIsUploadingChapterImg] = useState(false)
  const [isSavingChapter, setIsSavingChapter] = useState(false)

  // Pure Educational Lessons state
  const [editingLessonId, setEditingLessonId] = useState<string | null>(null)
  const [lessonChapterId, setLessonChapterId] = useState(chapters[0]?.id ?? '')
  const [lessonOrder, setLessonOrder] = useState(educationalLessons.length + 1)
  const [lessonTitle, setLessonTitle] = useState('')
  const [lessonDesc, setLessonDesc] = useState('')
  const [lessonVideo, setLessonVideo] = useState('')
  const [lessonAudio, setLessonAudio] = useState('')
  const [lessonThumb, setLessonThumb] = useState('')
  const [lessonRules, setLessonRules] = useState('')
  const [attachments, setAttachments] = useState<LessonAttachment[]>([])
  const [attType, setAttType] = useState<LessonAttachmentType>('pdf')
  const [attTitle, setAttTitle] = useState('')
  const [attUrl, setAttUrl] = useState('')
  const [isUploadingAtt, setIsUploadingAtt] = useState(false)
  const [isUploadingLessonImg, setIsUploadingLessonImg] = useState(false)
  const [isSavingLesson, setIsSavingLesson] = useState(false)
  const [lessonListSearch, setLessonListSearch] = useState('')

  // Independent Assignments state
  const [editingAssignmentId, setEditingAssignmentId] = useState<string | null>(
    null
  )
  const [assignmentChapterId, setAssignmentChapterId] = useState(
    chapters[0]?.id ?? ''
  )
  const [assignmentOrder, setAssignmentOrder] = useState(
    assignmentItems.length + 1
  )
  const [assignmentTitle, setAssignmentTitle] = useState('')
  const [assignmentDesc, setAssignmentDesc] = useState('')
  const [assignmentQuran, setAssignmentQuran] = useState('')
  const [assignmentAudioUrl, setAssignmentAudioUrl] = useState('')
  const [isUploadingAssAudio, setIsUploadingAssAudio] = useState(false)
  const [showAssRecorder, setShowAssRecorder] = useState(false)
  const [requiredLessonIds, setRequiredLessonIds] = useState<string[]>([])
  const [prereqChapterFilter, setPrereqChapterFilter] = useState<string>('all')
  const [assignmentAttachments, setAssignmentAttachments] = useState<
    LessonAttachment[]
  >([])
  const [assAttType, setAssAttType] = useState<LessonAttachmentType>('pdf')
  const [assAttTitle, setAssAttTitle] = useState('')
  const [assAttUrl, setAssAttUrl] = useState('')
  const [isUploadingAssAtt, setIsUploadingAssAtt] = useState(false)
  const [isSavingAssignment, setIsSavingAssignment] = useState(false)
  const [assignmentListSearch, setAssignmentListSearch] = useState('')

  // Quran Mushaf API Surah & Ayah Range Picker State
  const [surahList, setSurahList] = useState<QuranSurahMeta[]>([])
  const [surahLoadDone, setSurahLoadDone] = useState(false)
  const [selectedSurahNum, setSelectedSurahNum] = useState<number>(1)
  const [fromAyah, setFromAyah] = useState<number>(1)
  const [toAyah, setToAyah] = useState<number>(7)
  const [isFetchingAyahs, setIsFetchingAyahs] = useState(false)

  const isLoadingSurahs =
    mode === 'assignments' && surahList.length === 0 && !surahLoadDone

  useEffect(() => {
    if (mode !== 'assignments' || surahList.length > 0) return
    let cancelled = false
    void fetchSurahList()
      .then((list) => {
        if (!cancelled) setSurahList(list)
      })
      .catch(() => {
        // Fallback: user can still type manually if offline
      })
      .finally(() => {
        if (!cancelled) setSurahLoadDone(true)
      })
    return () => {
      cancelled = true
    }
  }, [mode, surahList.length])

  const selectedSurahMeta = useMemo(
    () => surahList.find((s) => s.number === selectedSurahNum) ?? null,
    [surahList, selectedSurahNum]
  )

  const handleFetchQuranVerses = async () => {
    const maxAyahs = selectedSurahMeta?.numberOfAyahs ?? 286
    const safeFrom = Math.max(1, Math.min(fromAyah, maxAyahs))
    const safeTo = Math.max(safeFrom, Math.min(toAyah, maxAyahs))
    setFromAyah(safeFrom)
    setToAyah(safeTo)
    setIsFetchingAyahs(true)
    try {
      const { surahName, formattedText } = await fetchAyahRange(
        selectedSurahNum,
        safeFrom,
        safeTo
      )
      setAssignmentQuran(formattedText)
      showToast(
        `تم جلب الآيات (${toArabicDigits(safeFrom)} - ${toArabicDigits(safeTo)}) من ${surahName} بنجاح`,
        'success'
      )
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'تعذر جلب الآيات من المصحف',
        'error'
      )
    } finally {
      setIsFetchingAyahs(false)
    }
  }

  const [confirmDelete, setConfirmDelete] = useState<{
    kind: 'chapter' | 'lesson' | 'assignment'
    id: string
    title: string
  } | null>(null)
  const [isDeletingItem, setIsDeletingItem] = useState(false)

  // --- Image & Attachment Upload Handlers ---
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

  const handleUploadAttachmentFile = async (
    e: ChangeEvent<HTMLInputElement>,
    target: 'lesson' | 'assignment'
  ) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return

    if (target === 'lesson') setIsUploadingAtt(true)
    else setIsUploadingAssAtt(true)

    try {
      const publicUrl = await uploadLessonAttachment(file)
      const isPdf =
        file.type === 'application/pdf' ||
        file.name.toLowerCase().endsWith('.pdf')
      const detectedType: LessonAttachmentType = isPdf ? 'pdf' : 'image'
      const newAtt: LessonAttachment = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        title:
          (target === 'lesson' ? attTitle.trim() : assAttTitle.trim()) ||
          file.name,
        type: detectedType,
        url: publicUrl,
      }
      if (target === 'lesson') {
        setAttachments((prev) => [...prev, newAtt])
        setAttTitle('')
        setAttUrl('')
      } else {
        setAssignmentAttachments((prev) => [...prev, newAtt])
        setAssAttTitle('')
        setAssAttUrl('')
      }
      showToast('تم رفع الملحق بنجاح', 'success')
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'تعذر رفع الملحق',
        'error'
      )
    } finally {
      if (target === 'lesson') setIsUploadingAtt(false)
      else setIsUploadingAssAtt(false)
    }
  }

  // --- Chapters CRUD ---
  const resetChapterForm = () => {
    setEditingChapterId(null)
    setChapterOrder(chapters.length + 1)
    setChapterTitle('')
    setChapterDesc('')
    setChapterThumb('')
  }

  const startEditChapter = (ch: Chapter) => {
    setMode('chapters')
    setSubView('form')
    setEditingChapterId(ch.id)
    setChapterOrder(ch.sort_order)
    setChapterTitle(ch.title)
    setChapterDesc(ch.description)
    setChapterThumb(ch.thumbnail_url ?? '')
    window.scrollTo({ top: 0, behavior: 'smooth' })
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

  // --- Pure Educational Lessons CRUD ---
  const resetLessonForm = () => {
    setEditingLessonId(null)
    setLessonChapterId(chapters[0]?.id ?? '')
    setLessonOrder(educationalLessons.length + 1)
    setLessonTitle('')
    setLessonDesc('')
    setLessonVideo('')
    setLessonAudio('')
    setLessonThumb('')
    setLessonRules('')
    setAttachments([])
    setAttTitle('')
    setAttUrl('')
  }

  const startEditLesson = (lesson: Lesson) => {
    setMode('lessons')
    setSubView('form')
    setLessonFormStep(1)
    setEditingLessonId(lesson.id)
    setLessonChapterId(lesson.chapter_id ?? chapters[0]?.id ?? '')
    setLessonOrder(lesson.order_index || lesson.level_order)
    setLessonTitle(lesson.title)
    setLessonDesc(lesson.description)
    setLessonVideo(lesson.video_url ?? '')
    setLessonAudio(lesson.audio_url ?? '')
    setLessonThumb(lesson.thumbnail_url ?? '')
    setLessonRules(lesson.tajweed_rules_summary)
    setAttachments(getVisibleAttachments(lesson))
    window.scrollTo({ top: 0, behavior: 'smooth' })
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

  const handleSaveLesson = async (e: FormEvent) => {
    e.preventDefault()
    if (!supabase) return
    if (!lessonTitle.trim()) {
      showToast('يرجى إدخال عنوان الدرس', 'warning')
      return
    }

    setIsSavingLesson(true)
    try {
      const orderNum = Number(lessonOrder) || 1
      const visibleAtts = getVisibleAttachments({ attachments })
      const payload: Record<string, unknown> = {
        chapter_id: lessonChapterId || null,
        level_order: orderNum,
        order_index: orderNum,
        title: lessonTitle.trim(),
        description: lessonDesc.trim(),
        video_url: lessonVideo.trim() || null,
        audio_url: lessonAudio.trim() || null,
        thumbnail_url: lessonThumb.trim() || null,
        item_type: 'lesson',
        required_lesson_ids: [],
        has_assignment: false,
        requires_recitation: false,
        attachments: visibleAtts,
        quran_text: '',
        tajweed_rules_summary: lessonRules.trim(),
      }

      const { error } = await saveLessonTableRow(payload, editingLessonId)
      if (error) {
        showToast(
          editingLessonId
            ? `تعذر تعديل الدرس: ${error.message}`
            : `تعذر إضافة الدرس: ${error.message}`,
          'error'
        )
        return
      }

      showToast(
        editingLessonId
          ? 'تم تحديث الدرس بنجاح'
          : 'تم نشر الدرس في خانة «الدروس» وإشعار المشتركين',
        'success'
      )
      resetLessonForm()
      await onLessonsUpdated()
    } finally {
      setIsSavingLesson(false)
    }
  }

  // --- Independent Assignments CRUD ---
  const resetAssignmentForm = () => {
    setEditingAssignmentId(null)
    setAssignmentChapterId(chapters[0]?.id ?? '')
    setAssignmentOrder(assignmentItems.length + 1)
    setAssignmentTitle('')
    setAssignmentDesc('')
    setAssignmentQuran('')
    setAssignmentAudioUrl('')
    setShowAssRecorder(false)
    setRequiredLessonIds([])
    setPrereqChapterFilter('all')
    setAssignmentAttachments([])
    setAssAttTitle('')
    setAssAttUrl('')
  }

  const startEditAssignment = (item: Lesson) => {
    setMode('assignments')
    setSubView('form')
    setEditingAssignmentId(item.id)
    setAssignmentChapterId(item.chapter_id ?? '')
    setAssignmentOrder(item.order_index || item.level_order)
    setAssignmentTitle(item.title)
    setAssignmentDesc(item.description)
    setAssignmentQuran(item.quran_text)
    setAssignmentAudioUrl(item.audio_url ?? '')
    setShowAssRecorder(false)
    setRequiredLessonIds(getRequiredLessonIds(item))
    setAssignmentAttachments(getVisibleAttachments(item))
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const handleUploadAssignmentAudioFile = async (
    e: ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return

    setIsUploadingAssAudio(true)
    try {
      const publicUrl = await uploadAssignmentAudio(file)
      setAssignmentAudioUrl(publicUrl)
      setShowAssRecorder(false)
      showToast('تم رفع المقطع الصوتي النموذجي للواجب بنجاح', 'success')
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'تعذر رفع المقطع الصوتي',
        'error'
      )
    } finally {
      setIsUploadingAssAudio(false)
    }
  }

  const handleRecordAssignmentAudio = async (blob: Blob) => {
    setIsUploadingAssAudio(true)
    try {
      const publicUrl = await uploadAssignmentAudio(blob)
      setAssignmentAudioUrl(publicUrl)
      setShowAssRecorder(false)
      showToast('تم تسجيل وحفظ المقطع الصوتي النموذجي للواجب بنجاح', 'success')
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'تعذر حفظ التسجيل الصوتي',
        'error'
      )
    } finally {
      setIsUploadingAssAudio(false)
    }
  }

  const handleAddAssUrlAttachment = () => {
    if (!assAttTitle.trim() || !assAttUrl.trim()) {
      showToast('يرجى إدخال عنوان الملحق والرابط', 'warning')
      return
    }
    const newAtt: LessonAttachment = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title: assAttTitle.trim(),
      type: assAttType,
      url: assAttUrl.trim(),
    }
    setAssignmentAttachments((prev) => [...prev, newAtt])
    setAssAttTitle('')
    setAssAttUrl('')
  }

  const togglePrereqLesson = (lessonId: string) => {
    setRequiredLessonIds((prev) =>
      prev.includes(lessonId)
        ? prev.filter((id) => id !== lessonId)
        : [...prev, lessonId]
    )
  }

  const filteredPrereqChoices = useMemo(() => {
    if (prereqChapterFilter === 'all') return educationalLessons
    return educationalLessons.filter((l) => l.chapter_id === prereqChapterFilter)
  }, [educationalLessons, prereqChapterFilter])

  const handleSaveAssignment = async (e: FormEvent) => {
    e.preventDefault()
    if (!supabase) return
    if (!assignmentTitle.trim()) {
      showToast('يرجى إدخال عنوان الواجب', 'warning')
      return
    }
    if (!assignmentQuran.trim() && !assignmentDesc.trim()) {
      showToast(
        'يرجى إدخال تعليمات الواجب أو الآيات القرآنية المطلوبة للتلاوة',
        'warning'
      )
      return
    }

    setIsSavingAssignment(true)
    try {
      const orderNum = Number(assignmentOrder) || 1
      const cleanReqIds = Array.from(new Set(requiredLessonIds.filter(Boolean)))
      const storedAttachments: LessonAttachment[] = [
        ...getVisibleAttachments({ attachments: assignmentAttachments }),
        encodeAssignmentMetaAttachment(cleanReqIds),
      ]

      const payload: Record<string, unknown> = {
        chapter_id: assignmentChapterId || null,
        level_order: orderNum,
        order_index: orderNum,
        title: assignmentTitle.trim(),
        description: assignmentDesc.trim(),
        video_url: null,
        audio_url: assignmentAudioUrl.trim() || null,
        thumbnail_url: null,
        item_type: 'assignment',
        required_lesson_ids: cleanReqIds,
        has_assignment: true,
        requires_recitation: true,
        attachments: storedAttachments,
        quran_text: assignmentQuran.trim(),
        tajweed_rules_summary: '',
      }

      const { error } = await saveLessonTableRow(payload, editingAssignmentId)
      if (error) {
        showToast(
          editingAssignmentId
            ? `تعذر تعديل الواجب: ${error.message}`
            : `تعذر إضافة الواجب: ${error.message}`,
          'error'
        )
        return
      }

      showToast(
        editingAssignmentId
          ? 'تم تحديث الواجب وشروط فتحه بنجاح'
          : 'تم نشر الواجب في خانة «الواجبات» بنجاح',
        'success'
      )
      resetAssignmentForm()
      await onLessonsUpdated()
    } finally {
      setIsSavingAssignment(false)
    }
  }

  // --- Shared Delete Confirmation ---
  const handleConfirmDelete = async () => {
    if (!supabase || !confirmDelete) return
    setIsDeletingItem(true)
    try {
      if (confirmDelete.kind === 'chapter') {
        const { error } = await supabase
          .from('chapters')
          .delete()
          .eq('id', confirmDelete.id)
        if (error) {
          showToast(`تعذر حذف الباب: ${error.message}`, 'error')
          return
        }
        showToast('تم حذف الباب بنجاح', 'info')
        if (editingChapterId === confirmDelete.id) resetChapterForm()
        await onChaptersUpdated()
        await onLessonsUpdated()
      } else {
        const { error } = await supabase
          .from('lessons')
          .delete()
          .eq('id', confirmDelete.id)
        if (error) {
          showToast(`تعذر الحذف: ${error.message}`, 'error')
          return
        }
        showToast(
          confirmDelete.kind === 'assignment'
            ? 'تم حذف الواجب بنجاح'
            : 'تم حذف الدرس بنجاح',
          'info'
        )
        if (editingLessonId === confirmDelete.id) resetLessonForm()
        if (editingAssignmentId === confirmDelete.id) resetAssignmentForm()
        await onLessonsUpdated()
      }
      setConfirmDelete(null)
    } finally {
      setIsDeletingItem(false)
    }
  }

  const visibleManagedLessons = educationalLessons.filter((l) => {
    const q = lessonListSearch.trim().toLowerCase()
    if (!q) return true
    const chTitle = chapters.find((c) => c.id === l.chapter_id)?.title ?? ''
    return (
      l.title.toLowerCase().includes(q) ||
      (l.description ?? '').toLowerCase().includes(q) ||
      chTitle.toLowerCase().includes(q)
    )
  })

  const visibleManagedAssignments = assignmentItems.filter((a) => {
    const q = assignmentListSearch.trim().toLowerCase()
    if (!q) return true
    const chTitle = chapters.find((c) => c.id === a.chapter_id)?.title ?? ''
    return (
      a.title.toLowerCase().includes(q) ||
      (a.description ?? '').toLowerCase().includes(q) ||
      chTitle.toLowerCase().includes(q)
    )
  })

  return (
    <div className="space-y-5">
      {/* Main Mode Switcher: Chapters / Pure Lessons / Independent Assignments */}
      <div className="flex flex-wrap items-center gap-2 bg-[#FFFDF6] p-2 rounded-[22px] border border-[#EADFC4] w-full sm:w-fit">
        <button
          type="button"
          onClick={() => setMode('chapters')}
          className={`inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] rounded-[18px] text-[13px] sm:text-[14px] font-semibold transition-colors cursor-pointer ${mode === 'chapters'
            ? 'bg-[#35482A] text-[#F6F1E3]'
            : 'text-[#35482A] hover:bg-[#EADFC4]/55'
            }`}
        >
          <Layers className="w-4 h-4" />
          إدارة الأبواب ({chapters.length})
        </button>

        <button
          type="button"
          onClick={() => setMode('lessons')}
          className={`inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] rounded-[18px] text-[13px] sm:text-[14px] font-semibold transition-colors cursor-pointer ${mode === 'lessons'
            ? 'bg-[#35482A] text-[#F6F1E3]'
            : 'text-[#35482A] hover:bg-[#EADFC4]/55'
            }`}
        >
          <BookOpen className="w-4 h-4" />
          إدارة الدروس ({educationalLessons.length})
        </button>

        <button
          type="button"
          onClick={() => setMode('assignments')}
          className={`inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] rounded-[18px] text-[13px] sm:text-[14px] font-semibold transition-colors cursor-pointer ${mode === 'assignments'
            ? 'bg-[#35482A] text-[#F6F1E3]'
            : 'text-[#35482A] hover:bg-[#EADFC4]/55'
            }`}
        >
          <Mic className="w-4 h-4 text-[#F2BE82]" />
          إدارة الواجبات ({assignmentItems.length})
        </button>
      </div>

      {/* Sub-View Switcher: Option 1 (Add / Edit) vs Option 2 (Existing Items) */}
      <div
        role="tablist"
        aria-label="اختيار الإضافة أو عرض الموجود"
        className="grid grid-cols-2 gap-2 bg-[#FFFDF6] p-1.5 rounded-[22px] border border-[#EADFC4] max-w-md"
      >
        <button
          type="button"
          role="tab"
          aria-selected={subView === 'form'}
          onClick={() => setSubView('form')}
          className={`inline-flex items-center justify-center gap-1.5 py-2.5 px-3 min-h-[44px] rounded-[18px] text-[13px] sm:text-[14px] font-semibold transition-colors cursor-pointer ${subView === 'form'
            ? 'bg-[#35482A] text-[#F6F1E3]'
            : 'text-[#35482A] hover:bg-[#EADFC4]/50'
            }`}
        >
          <Plus className="w-4 h-4" />
          <span>
            {mode === 'chapters'
              ? editingChapterId
                ? 'تعديل الباب'
                : 'إضافة باب جديد'
              : mode === 'lessons'
                ? editingLessonId
                  ? 'تعديل الدرس'
                  : 'إضافة درس جديد'
                : editingAssignmentId
                  ? 'تعديل الواجب'
                  : 'إضافة واجب جديد'}
          </span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={subView === 'list'}
          onClick={() => setSubView('list')}
          className={`inline-flex items-center justify-center gap-1.5 py-2.5 px-3 min-h-[44px] rounded-[18px] text-[13px] sm:text-[14px] font-semibold transition-colors cursor-pointer ${subView === 'list'
            ? 'bg-[#35482A] text-[#F6F1E3]'
            : 'text-[#35482A] hover:bg-[#EADFC4]/50'
            }`}
        >
          <Edit3 className="w-4 h-4" />
          <span>
            {mode === 'chapters'
              ? `الأبواب الموجودة (${chapters.length})`
              : mode === 'lessons'
                ? `الدروس الموجودة (${educationalLessons.length})`
                : `الواجبات الموجودة (${assignmentItems.length})`}
          </span>
        </button>
      </div>

      {/* 1. CHAPTERS MANAGER */}
      {mode === 'chapters' && (
        <div className="max-w-3xl">
          <div
            className={`${subView === 'form' ? 'block' : 'hidden'
              } bg-[#FFFDF6] rounded-[20px] border border-[#EADFC4] p-5 sm:p-6 space-y-4`}
          >
            <div className="flex items-center justify-between border-b border-[#EFECE4] pb-3">
              <h2 className="text-lg font-extrabold text-[#202B24]">
                {editingChapterId ? 'تعديل الباب' : 'إضافة باب دراسي جديد'}
              </h2>
              {editingChapterId && (
                <button
                  type="button"
                  onClick={resetChapterForm}
                  className="text-xs font-bold text-[#526058] hover:text-[#202B24] cursor-pointer"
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
                  <label className="block text-xs font-bold text-[#202B24]">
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
                    className="w-full px-3 py-2.5 min-h-[44px] rounded-xl border border-[#CFCBC0] text-sm text-center"
                  />
                </div>
                <div className="col-span-3 space-y-1">
                  <label className="block text-xs font-bold text-[#202B24]">
                    اسم الباب (مثال: التجويد)
                  </label>
                  <input
                    type="text"
                    required
                    value={chapterTitle}
                    onChange={(e) => setChapterTitle(e.target.value)}
                    placeholder="مثال: التجويد"
                    className="w-full px-3.5 py-2.5 min-h-[44px] rounded-xl border border-[#CFCBC0] text-sm"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-bold text-[#202B24]">
                  وصف الباب
                </label>
                <textarea
                  rows={2}
                  value={chapterDesc}
                  onChange={(e) => setChapterDesc(e.target.value)}
                  placeholder="نبذة مختصرة عن موضوعات الباب..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#CFCBC0] text-sm"
                />
              </div>

              <div className="space-y-2">
                <label className="block text-xs font-bold text-[#202B24]">
                  صورة غلاف الباب (رفع من الجهاز أو رابط)
                </label>
                <div className="flex flex-wrap items-center gap-2.5">
                  <label className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] rounded-xl bg-amber-50 border border-[#C6A334]/60 text-[#8B6914] font-bold text-xs cursor-pointer hover:bg-amber-100">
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
                    className="flex-1 min-w-[180px] px-3.5 py-2.5 min-h-[44px] rounded-xl border border-[#CFCBC0] text-xs text-right"
                  />
                </div>

                {chapterThumb && (
                  <div className="relative w-full rounded-2xl overflow-hidden border border-[#E5E2D9] bg-[#F8F7F3]">
                    <img
                      src={chapterThumb}
                      alt="معاينة غلاف الباب"
                      className="w-full h-auto max-h-60 object-contain mx-auto block"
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
                className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 min-h-[46px] rounded-xl bg-[#145B36] text-white font-bold text-sm hover:bg-[#1D7548] disabled:opacity-60 cursor-pointer"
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

          <div
            className={`${subView === 'list' ? 'block' : 'hidden'
              } bg-[#FFFDF6] rounded-[20px] border border-[#EADFC4] p-5 sm:p-6 space-y-4`}
          >
            <h3 className="text-base font-extrabold text-[#5A2A12]">
              الأبواب الحالية ({chapters.length})
            </h3>
            <div className="space-y-3">
              {chapters.map((ch) => (
                <div
                  key={ch.id}
                  className="p-4 rounded-2xl border border-[#E5E2D9] bg-[#F8F7F3] flex items-start justify-between gap-3"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    {ch.thumbnail_url && (
                      <img
                        src={ch.thumbnail_url}
                        alt={ch.title}
                        className="w-16 h-16 rounded-xl object-contain bg-white p-0.5 border border-[#E5E2D9] shrink-0"
                      />
                    )}
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="px-2 py-0.5 rounded-lg bg-[#145B36] text-white text-xs font-bold">
                          {ch.sort_order}
                        </span>
                        <h4 className="font-bold text-sm text-[#202B24] truncate">
                          باب {ch.title}
                        </h4>
                      </div>
                      <p className="text-xs text-[#526058] line-clamp-2">
                        {ch.description}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => startEditChapter(ch)}
                      className="p-2 min-h-[42px] min-w-[42px] rounded-xl bg-white border border-[#CFCBC0] text-[#202B24] hover:bg-slate-100 flex items-center justify-center cursor-pointer"
                      aria-label={`تعديل باب ${ch.title}`}
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setConfirmDelete({
                          kind: 'chapter',
                          id: ch.id,
                          title: `باب ${ch.title}`,
                        })
                      }
                      className="p-2 min-h-[42px] min-w-[42px] rounded-xl bg-rose-50 border border-rose-200 text-[#C62828] hover:bg-rose-100 flex items-center justify-center cursor-pointer"
                      aria-label={`حذف باب ${ch.title}`}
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

      {/* 2. PURE EDUCATIONAL LESSONS MANAGER (NO assignment toggle inside!) */}
      {mode === 'lessons' && (
        <div className="max-w-3xl">
          <div
            className={`${subView === 'form' ? 'block' : 'hidden'
              } bg-[#FFFDF6] rounded-[20px] border border-[#EADFC4] p-5 sm:p-6 space-y-4`}
          >
            <div className="flex items-center justify-between border-b border-[#EFECE4] pb-3">
              <div>
                <h2 className="text-lg font-extrabold text-[#202B24]">
                  {editingLessonId ? 'تعديل الدرس التعليمي' : 'إضافة درس جديد'}
                </h2>
                <p className="text-xs text-[#526058] mt-0.5">
                  يظهر هذا الدرس في خانة «الدروس» فقط. لإضافة واجب استخدم تبويب «إدارة الواجبات».
                </p>
              </div>
              {editingLessonId && (
                <button
                  type="button"
                  onClick={resetLessonForm}
                  className="text-xs font-bold text-[#526058] hover:text-[#202B24] shrink-0 cursor-pointer"
                >
                  إلغاء التعديل
                </button>
              )}
            </div>

            <form
              onSubmit={(e) => void handleSaveLesson(e)}
              className="space-y-4"
            >
              {/* Two-Step Progress Indicator (Part 16: Step 1 الأساسيات → Step 2 الملفات والمرفقات) */}
              <div className="grid grid-cols-2 gap-2 bg-[#F6F1E3] p-1.5 rounded-[20px] border border-[#EADFC4]">
                <button
                  type="button"
                  onClick={() => setLessonFormStep(1)}
                  className={`py-2 px-3 min-h-[42px] rounded-[16px] text-[13px] font-semibold transition-colors cursor-pointer ${lessonFormStep === 1
                    ? 'bg-[#35482A] text-[#F6F1E3]'
                    : 'text-[#35482A] hover:bg-[#EADFC4]/60'
                    }`}
                >
                  ١. الأساسيات
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (!lessonTitle.trim()) {
                      showToast('يرجى إدخال عنوان الدرس أولاً في الخطوة الأولى', 'warning')
                      return
                    }
                    setLessonFormStep(2)
                  }}
                  className={`py-2 px-3 min-h-[42px] rounded-[16px] text-[13px] font-semibold transition-colors cursor-pointer ${lessonFormStep === 2
                    ? 'bg-[#35482A] text-[#F6F1E3]'
                    : 'text-[#35482A] hover:bg-[#EADFC4]/60'
                    }`}
                >
                  ٢. الملفات والمرفقات
                </button>
              </div>

              {lessonFormStep === 1 ? (
                <div className="space-y-3.5">
                  <div className="space-y-1">
                    <label className="block text-[13px] font-semibold text-[#35482A]">
                      الباب التابع له الدرس
                    </label>
                    <select
                      value={lessonChapterId}
                      onChange={(e) => setLessonChapterId(e.target.value)}
                      className="w-full px-3.5 py-2.5 min-h-[46px] rounded-[16px] border border-[#EADFC4] bg-[#FFFDF6] text-[14px] text-[#35482A]"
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
                      <label className="block text-[13px] font-semibold text-[#35482A]">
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
                        className="w-full px-3 py-2.5 min-h-[46px] rounded-[16px] border border-[#EADFC4] bg-[#FFFDF6] text-[14px] text-center text-[#35482A]"
                      />
                    </div>
                    <div className="col-span-3 space-y-1">
                      <label className="block text-[13px] font-semibold text-[#35482A]">
                        عنوان الدرس *
                      </label>
                      <input
                        type="text"
                        required
                        value={lessonTitle}
                        onChange={(e) => setLessonTitle(e.target.value)}
                        placeholder="مثال: أحكام النون الساكنة والتنوين"
                        className="w-full px-3.5 py-2.5 min-h-[46px] rounded-[16px] border border-[#EADFC4] bg-[#FFFDF6] text-[14px] text-[#35482A]"
                      />
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label className="block text-[13px] font-semibold text-[#35482A]">
                      وصف مختصر (اختياري)
                    </label>
                    <input
                      type="text"
                      value={lessonDesc}
                      onChange={(e) => setLessonDesc(e.target.value)}
                      placeholder="وصف مبسط لأهداف الدرس"
                      className="w-full px-3.5 py-2.5 min-h-[46px] rounded-[16px] border border-[#EADFC4] bg-[#FFFDF6] text-[14px] text-[#35482A]"
                    />
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      if (!lessonTitle.trim()) {
                        showToast('يرجى إدخال عنوان الدرس أولاً', 'warning')
                        return
                      }
                      setLessonFormStep(2)
                    }}
                    className="w-full py-3 min-h-[46px] rounded-[23px] bg-[#35482A] text-[#F6F1E3] font-semibold text-[15px] hover:opacity-95 transition-opacity cursor-pointer"
                  >
                    التالي: الملفات والمرفقات
                  </button>
                </div>
              ) : (
                <div className="space-y-3.5">

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label className="block text-xs font-bold text-[#202B24]">
                        رابط الفيديو (Cloudflare R2 أو YouTube)
                      </label>
                      <input
                        type="url"
                        dir="ltr"
                        value={lessonVideo}
                        onChange={(e) => setLessonVideo(e.target.value)}
                        placeholder="https://pub-xxx.r2.dev/lesson.mp4"
                        className="w-full px-3.5 py-2.5 min-h-[44px] rounded-xl border border-[#CFCBC0] text-sm text-right"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="block text-xs font-bold text-[#202B24]">
                        رابط الصوت لتوفير الباقة (R2 / MP3)
                      </label>
                      <input
                        type="url"
                        dir="ltr"
                        value={lessonAudio}
                        onChange={(e) => setLessonAudio(e.target.value)}
                        placeholder="https://pub-xxx.r2.dev/lesson.mp3"
                        className="w-full px-3.5 py-2.5 min-h-[44px] rounded-xl border border-[#CFCBC0] text-sm text-right"
                      />
                    </div>
                  </div>

                  <div className="space-y-2">
                    <label className="block text-xs font-bold text-[#202B24]">
                      الصورة المصغرة للدرس (اختياري)
                    </label>
                    <div className="flex flex-wrap items-center gap-2.5">
                      <label className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] rounded-xl bg-amber-50 border border-[#C6A334]/60 text-[#8B6914] font-bold text-xs cursor-pointer hover:bg-amber-100">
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
                        className="flex-1 min-w-[180px] px-3.5 py-2.5 min-h-[44px] rounded-xl border border-[#CFCBC0] text-xs text-right"
                      />
                    </div>

                    {lessonThumb && (
                      <div className="relative w-full rounded-2xl overflow-hidden border border-[#E5E2D9] bg-[#F8F7F3]">
                        <img
                          src={lessonThumb}
                          alt="معاينة صورة الدرس"
                          className="w-full h-auto max-h-60 object-contain mx-auto block"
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
                    <label className="block text-xs font-bold text-[#202B24]">
                      ملخص أحكام التجويد
                    </label>
                    <textarea
                      rows={4}
                      value={lessonRules}
                      onChange={(e) => setLessonRules(e.target.value)}
                      placeholder="نقاط واضحة تشرح أحكام الدرس..."
                      className="w-full px-3.5 py-2.5 rounded-xl border border-[#CFCBC0] text-sm"
                    />
                  </div>

                  {/* Lesson Attachments */}
                  <div className="rounded-2xl bg-[#F8F7F3] border border-[#E5E2D9] p-4 space-y-3">
                    <div className="flex items-center gap-2 text-xs font-bold text-[#145B36]">
                      <Paperclip className="w-4 h-4 text-[#C6A334]" />
                      <span>ملحقات الدرس (PDF / صور / روابط إضافية)</span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <select
                        value={attType}
                        onChange={(e) =>
                          setAttType(e.target.value as LessonAttachmentType)
                        }
                        className="px-3 py-2 min-h-[40px] rounded-xl border border-[#CFCBC0] bg-white text-xs font-bold"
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
                        className="sm:col-span-2 px-3 py-2 min-h-[40px] rounded-xl border border-[#CFCBC0] bg-white text-xs"
                      />
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {attType !== 'link' && (
                        <label className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] rounded-xl bg-amber-50 border border-[#C6A334]/60 text-[#8B6914] text-xs font-bold cursor-pointer hover:bg-amber-100">
                          {isUploadingAtt ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <FileText className="w-3.5 h-3.5" />
                          )}
                          <span>
                            {isUploadingAtt
                              ? 'جاري الرفع...'
                              : attType === 'pdf'
                                ? 'رفع PDF من الجهاز'
                                : 'رفع صورة من الجهاز'}
                          </span>
                          <input
                            type="file"
                            accept={attType === 'pdf' ? 'application/pdf' : 'image/*'}
                            disabled={isUploadingAtt}
                            onChange={(e) =>
                              void handleUploadAttachmentFile(e, 'lesson')
                            }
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
                        className="flex-1 min-w-[160px] px-3 py-2 min-h-[40px] rounded-xl border border-[#CFCBC0] bg-white text-xs text-right"
                      />

                      <button
                        type="button"
                        onClick={handleAddUrlAttachment}
                        className="inline-flex items-center gap-1 px-3 py-2 min-h-[40px] rounded-xl bg-[#145B36] text-white text-xs font-bold hover:bg-[#1D7548] cursor-pointer"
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
                            className="flex items-center justify-between gap-2 bg-white px-3 py-2 rounded-xl border border-[#E5E2D9] text-xs"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              {att.type === 'pdf' ? (
                                <FileText className="w-4 h-4 text-[#C62828] shrink-0" />
                              ) : att.type === 'image' ? (
                                <ImagePlus className="w-4 h-4 text-[#16804A] shrink-0" />
                              ) : (
                                <Link2 className="w-4 h-4 text-sky-600 shrink-0" />
                              )}
                              <span className="font-bold truncate">{att.title}</span>
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                setAttachments((prev) =>
                                  prev.filter((a) => a.id !== att.id)
                                )
                              }
                              className="text-[#C62828] hover:bg-rose-50 p-1 rounded-lg cursor-pointer"
                              aria-label="حذف الملحق"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5 pt-2">
                    <button
                      type="button"
                      onClick={() => setLessonFormStep(1)}
                      className="px-5 py-3 min-h-[46px] rounded-[23px] bg-[#EADFC4] text-[#35482A] font-semibold text-[14px] hover:opacity-90 cursor-pointer"
                    >
                      السابق
                    </button>
                    <button
                      type="submit"
                      disabled={isSavingLesson || isUploadingLessonImg}
                      className="flex-1 inline-flex items-center justify-center gap-2 px-5 py-3 min-h-[46px] rounded-[23px] bg-[#35482A] text-[#F6F1E3] font-semibold text-[14px] hover:opacity-95 disabled:opacity-60 cursor-pointer"
                    >
                      {isSavingLesson ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Plus className="w-4 h-4 text-[#F2BE82]" />
                      )}
                      {editingLessonId
                        ? 'حفظ تعديلات الدرس'
                        : 'نشر الدرس في خانة «الدروس»'}
                    </button>
                  </div>
                </div>
              )}
            </form>
          </div>

          <div
            className={`${subView === 'list' ? 'block' : 'hidden'
              } bg-[#FFFDF6] rounded-[20px] border border-[#EADFC4] p-5 sm:p-6 space-y-4`}
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <h3 className="text-base font-extrabold text-[#5A2A12]">
                الدروس الحالية ({visibleManagedLessons.length})
              </h3>
              {educationalLessons.length > 4 && (
                <div className="relative w-full sm:w-56">
                  <Search className="w-4 h-4 text-[#526058] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    value={lessonListSearch}
                    onChange={(e) => setLessonListSearch(e.target.value)}
                    placeholder="ابحث في الدروس..."
                    aria-label="ابحث في قائمة الدروس"
                    className="w-full pr-9 pl-3 py-2 min-h-[40px] rounded-xl border border-[#CFCBC0] text-xs outline-none focus:border-[#145B36]"
                  />
                </div>
              )}
            </div>

            {visibleManagedLessons.length === 0 ? (
              <p className="text-center py-8 text-sm text-[#526058] bg-[#F8F7F3] rounded-2xl">
                لا توجد دروس تعليمية مضافة بعد.
              </p>
            ) : (
              <div className="space-y-3">
                {visibleManagedLessons.map((lesson) => {
                  const chapterTitleName = chapters.find(
                    (c) => c.id === lesson.chapter_id
                  )?.title
                  return (
                    <div
                      key={lesson.id}
                      className="p-4 rounded-2xl border border-[#E5E2D9] bg-[#F8F7F3] flex items-start justify-between gap-3"
                    >
                      <div className="flex items-start gap-3 min-w-0">
                        {lesson.thumbnail_url && (
                          <img
                            src={lesson.thumbnail_url}
                            alt={lesson.title}
                            className="w-16 h-16 rounded-xl object-contain bg-white p-0.5 border border-[#E5E2D9] shrink-0"
                          />
                        )}
                        <div className="space-y-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="px-2 py-0.5 rounded-lg bg-[#145B36] text-white text-xs font-bold">
                              {lesson.order_index || lesson.level_order}
                            </span>
                            {chapterTitleName && (
                              <span className="px-2 py-0.5 rounded-lg bg-amber-100 text-amber-950 text-[11px] font-bold">
                                باب {chapterTitleName}
                              </span>
                            )}
                            <h4 className="font-bold text-sm text-[#202B24]">
                              {lesson.title}
                            </h4>
                          </div>
                          {lesson.description && (
                            <p className="text-xs text-[#526058] line-clamp-2">
                              {lesson.description}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => startEditLesson(lesson)}
                          className="p-2 min-h-[42px] min-w-[42px] rounded-xl bg-white border border-[#CFCBC0] text-[#202B24] hover:bg-slate-100 flex items-center justify-center cursor-pointer"
                          aria-label={`تعديل درس ${lesson.title}`}
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setConfirmDelete({
                              kind: 'lesson',
                              id: lesson.id,
                              title: lesson.title,
                            })
                          }
                          className="p-2 min-h-[42px] min-w-[42px] rounded-xl bg-rose-50 border border-rose-200 text-[#C62828] hover:bg-rose-100 flex items-center justify-center cursor-pointer"
                          aria-label={`حذف درس ${lesson.title}`}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 3. INDEPENDENT ASSIGNMENTS MANAGER (WITH PREREQUISITE LESSONS LOCKING) */}
      {mode === 'assignments' && (
        <div className="max-w-3xl">
          <div
            className={`${subView === 'form' ? 'block' : 'hidden'
              } bg-[#FFFDF6] rounded-[20px] border border-[#EADFC4] p-5 sm:p-6 space-y-4`}
          >
            <div className="flex items-center justify-between border-b border-[#EFECE4] pb-3">
              <div>
                <h2 className="text-lg font-extrabold text-[#145B36]">
                  {editingAssignmentId
                    ? 'تعديل الواجب'
                    : 'إضافة واجب مستقل جديد'}
                </h2>
                <p className="text-xs text-[#526058] mt-0.5">
                  يظهر هذا الواجب في خانة «الواجبات» فقط، ويمكنك ربطه بدروس معينة يظل مغلقاً حتى يسمعها الطالب.
                </p>
              </div>
              {editingAssignmentId && (
                <button
                  type="button"
                  onClick={resetAssignmentForm}
                  className="text-xs font-bold text-[#526058] hover:text-[#202B24] shrink-0 cursor-pointer"
                >
                  إلغاء التعديل
                </button>
              )}
            </div>

            <form
              onSubmit={(e) => void handleSaveAssignment(e)}
              className="space-y-4"
            >
              <div className="space-y-1">
                <label className="block text-xs font-bold text-[#202B24]">
                  الباب المرتبط (اختياري)
                </label>
                <select
                  value={assignmentChapterId}
                  onChange={(e) => setAssignmentChapterId(e.target.value)}
                  className="w-full px-3.5 py-2.5 min-h-[44px] rounded-xl border border-[#CFCBC0] bg-white text-sm"
                >
                  <option value="">-- عام (غير مرتبط بباب محدد) --</option>
                  {chapters.map((ch) => (
                    <option key={ch.id} value={ch.id}>
                      باب {ch.title}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-4 gap-3">
                <div className="col-span-1 space-y-1">
                  <label className="block text-xs font-bold text-[#202B24]">
                    الترتيب
                  </label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={assignmentOrder}
                    onChange={(e) =>
                      setAssignmentOrder(Number(e.target.value) || 1)
                    }
                    className="w-full px-3 py-2.5 min-h-[44px] rounded-xl border border-[#CFCBC0] text-sm text-center"
                  />
                </div>
                <div className="col-span-3 space-y-1">
                  <label className="block text-xs font-bold text-[#202B24]">
                    عنوان الواجب *
                  </label>
                  <input
                    type="text"
                    required
                    value={assignmentTitle}
                    onChange={(e) => setAssignmentTitle(e.target.value)}
                    placeholder="مثال: واجب تطبيق أحكام الإظهار والإدغام"
                    className="w-full px-3.5 py-2.5 min-h-[44px] rounded-xl border border-[#CFCBC0] text-sm"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-bold text-[#202B24]">
                  تعليمات الواجب المطلوبة من الطالب
                </label>
                <textarea
                  rows={2}
                  value={assignmentDesc}
                  onChange={(e) => setAssignmentDesc(e.target.value)}
                  placeholder="مثال: اقرأ الآيات بتأنٍّ وطبق أحكام الغنة والإخفاء ثم أرسل التسجيل."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#CFCBC0] text-sm"
                />
              </div>

              {/* QURAN MUSHAF API SURAH & AYAH RANGE PICKER */}
              <div className="rounded-[18px] bg-[#F6F1E3] border border-[#EADFC4] p-4 space-y-3">
                <div className="space-y-0.5">
                  <label className="block text-[14px] font-bold text-[#5A2A12] flex items-center gap-1.5">
                    <BookOpen className="w-4 h-4 text-[#5E7040]" />
                    اختيار الآيات من المصحف الشريف (تلقائياً)
                  </label>
                  <p className="text-[13px] text-[#5E7040]">
                    اختر اسم السورة وحدد رقم الآية من البداية للنهاية وسيتم جلب النص العثماني من المصحف مباشرة.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                  <div className="sm:col-span-6 space-y-1">
                    <label
                      htmlFor="quran-surah-select"
                      className="block text-[13px] font-semibold text-[#35482A]"
                    >
                      اسم السورة
                    </label>
                    <select
                      id="quran-surah-select"
                      disabled={isLoadingSurahs}
                      value={selectedSurahNum}
                      onChange={(e) => {
                        const num = Number(e.target.value) || 1
                        setSelectedSurahNum(num)
                        const meta = surahList.find((s) => s.number === num)
                        setFromAyah(1)
                        setToAyah(Math.min(7, meta?.numberOfAyahs ?? 7))
                      }}
                      className="w-full px-3 py-2.5 min-h-[44px] rounded-[14px] border border-[#EADFC4] bg-[#FFFDF6] text-[14px] text-[#35482A]"
                    >
                      {isLoadingSurahs ? (
                        <option value={1}>جاري تحميل السور...</option>
                      ) : surahList.length === 0 ? (
                        <option value={1}>١. سورة الفاتحة</option>
                      ) : (
                        surahList.map((s) => (
                          <option key={s.number} value={s.number}>
                            {toArabicDigits(s.number)}. {s.name} ({toArabicDigits(s.numberOfAyahs)} آية)
                          </option>
                        ))
                      )}
                    </select>
                  </div>

                  <div className="sm:col-span-3 space-y-1">
                    <label
                      htmlFor="quran-from-ayah"
                      className="block text-[13px] font-semibold text-[#35482A]"
                    >
                      من آية
                    </label>
                    <input
                      id="quran-from-ayah"
                      type="number"
                      min={1}
                      max={selectedSurahMeta?.numberOfAyahs ?? 286}
                      value={fromAyah}
                      onChange={(e) => {
                        const val = Math.max(1, Number(e.target.value) || 1)
                        setFromAyah(val)
                        if (val > toAyah) setToAyah(val)
                      }}
                      className="w-full px-3 py-2.5 min-h-[44px] rounded-[14px] border border-[#EADFC4] bg-[#FFFDF6] text-[14px] text-center font-mono text-[#35482A]"
                    />
                  </div>

                  <div className="sm:col-span-3 space-y-1">
                    <label
                      htmlFor="quran-to-ayah"
                      className="block text-[13px] font-semibold text-[#35482A]"
                    >
                      إلى آية
                    </label>
                    <input
                      id="quran-to-ayah"
                      type="number"
                      min={fromAyah}
                      max={selectedSurahMeta?.numberOfAyahs ?? 286}
                      value={toAyah}
                      onChange={(e) =>
                        setToAyah(Math.max(fromAyah, Number(e.target.value) || fromAyah))
                      }
                      className="w-full px-3 py-2.5 min-h-[44px] rounded-[14px] border border-[#EADFC4] bg-[#FFFDF6] text-[14px] text-center font-mono text-[#35482A]"
                    />
                  </div>
                </div>

                <button
                  type="button"
                  disabled={isFetchingAyahs}
                  onClick={() => void handleFetchQuranVerses()}
                  className="inline-flex items-center justify-center gap-2 px-5 py-2.5 min-h-[44px] rounded-[22px] bg-[#35482A] text-[#F6F1E3] text-[14px] font-semibold hover:opacity-95 disabled:opacity-60 transition-opacity cursor-pointer"
                >
                  {isFetchingAyahs ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <BookOpen className="w-4 h-4 text-[#F2BE82]" />
                  )}
                  <span>
                    {isFetchingAyahs
                      ? 'جاري جلب الآيات من المصحف...'
                      : 'جلب الآيات من المصحف'}
                  </span>
                </button>

                {assignmentQuran.trim() && hasTajweedMarkup(assignmentQuran) ? (
                  <div className="space-y-2.5 pt-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[13px] font-bold text-[#35482A]">
                        معاينة الآيات بألوان التجويد (كما ستظهر للطالب):
                      </span>
                      <button
                        type="button"
                        onClick={() => setAssignmentQuran('')}
                        className="text-[13px] font-semibold text-[#5A2A12] hover:underline cursor-pointer"
                      >
                        مسح الآيات
                      </button>
                    </div>
                    <MushafFrame
                      headerTitle={
                        selectedSurahMeta?.name || assignmentTitle || 'معاينة المصحف'
                      }
                      showTajweedLegend
                    >
                      {renderTajweedQuranText(assignmentQuran, true)}
                    </MushafFrame>
                  </div>
                ) : (
                  <div className="space-y-1 pt-1">
                    <label className="block text-[13px] font-semibold text-[#5E7040]">
                      معاينة نص الآيات (أو اكتبها يدوياً)
                    </label>
                    <textarea
                      rows={4}
                      value={assignmentQuran}
                      onChange={(e) => setAssignmentQuran(e.target.value)}
                      placeholder="ستظهر الآيات هنا بألوان التجويد فور الضغط على «جلب الآيات من المصحف»..."
                      className="w-full px-3.5 py-2.5 rounded-[14px] border border-[#EADFC4] bg-[#FFFDF6] text-base font-quran leading-loose text-[#35482A]"
                    />
                  </div>
                )}
              </div>

              {/* MODEL RECITATION AUDIO CLIP FOR THE ASSIGNMENT */}
              <div className="rounded-2xl bg-emerald-50/50 border-2 border-[#145B36]/25 p-4 space-y-3">
                <div className="space-y-0.5">
                  <p className="text-sm font-extrabold text-[#145B36] flex items-center gap-1.5">
                    <Headphones className="w-4 h-4 text-[#C6A334]" />
                    المقطع الصوتي النموذجي للواجب (اختياري)
                  </p>
                  <p className="text-xs text-[#526058]">
                    سجّل التلاوة بصوتك أو ارفع ملفاً صوتياً ليسمعه الطالب أولاً ثم يقرأ الآيات ويسجّل مثله.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={isUploadingAssAudio}
                    onClick={() => setShowAssRecorder((v) => !v)}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[42px] rounded-xl text-xs font-bold border transition-colors cursor-pointer disabled:opacity-50 ${showAssRecorder
                      ? 'bg-[#145B36] text-white border-[#145B36]'
                      : 'bg-white border-[#145B36]/40 text-[#145B36] hover:bg-emerald-50'
                      }`}
                  >
                    <Mic className="w-4 h-4" />
                    {showAssRecorder ? 'إخفاء المسجل' : 'تسجيل بصوتك الآن'}
                  </button>

                  <label className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[42px] rounded-xl bg-amber-50 border border-[#C6A334]/60 text-[#8B6914] text-xs font-bold cursor-pointer hover:bg-amber-100">
                    {isUploadingAssAudio ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Upload className="w-4 h-4" />
                    )}
                    <span>
                      {isUploadingAssAudio
                        ? 'جاري رفع الصوت...'
                        : 'رفع ملف صوتي من الجهاز'}
                    </span>
                    <input
                      type="file"
                      accept="audio/*"
                      disabled={isUploadingAssAudio}
                      onChange={(e) => void handleUploadAssignmentAudioFile(e)}
                      className="hidden"
                    />
                  </label>
                </div>

                {showAssRecorder && (
                  <VoiceRecorder
                    compact
                    disabled={isUploadingAssAudio}
                    submitLabel="اعتماد التسجيل للواجب"
                    onSubmit={async (blob) => {
                      await handleRecordAssignmentAudio(blob)
                    }}
                  />
                )}

                <input
                  type="url"
                  dir="ltr"
                  value={assignmentAudioUrl}
                  onChange={(e) => setAssignmentAudioUrl(e.target.value)}
                  placeholder="أو الصق رابط صوتي مباشر https://... (MP3 / M4A / R2)"
                  className="w-full px-3.5 py-2.5 min-h-[42px] rounded-xl border border-[#CFCBC0] bg-white text-xs text-right"
                />

                {assignmentAudioUrl.trim() && (
                  <div className="space-y-2 pt-1">
                    <WaveformPlayer
                      audioSource={assignmentAudioUrl.trim()}
                      label="معاينة التلاوة النموذجية للواجب"
                      height={44}
                      compact
                      allowSpeedControl
                    />
                    <button
                      type="button"
                      onClick={() => setAssignmentAudioUrl('')}
                      className="inline-flex items-center gap-1 text-xs font-bold text-[#C62828] hover:underline cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      إزالة المقطع الصوتي من الواجب
                    </button>
                  </div>
                )}
              </div>

              {/* PREREQUISITE LESSONS CHECKLIST */}
              <div className="rounded-2xl bg-[#F8F7F3] border-2 border-[#145B36]/25 p-4 space-y-3">
                <div className="flex items-start justify-between gap-2 flex-wrap">
                  <div className="space-y-0.5">
                    <p className="text-sm font-extrabold text-[#145B36] flex items-center gap-1.5">
                      <Lock className="w-4 h-4 text-[#C6A334]" />
                      ربط الواجب بدروس معينة (شرط فتح الواجب)
                    </p>
                    <p className="text-xs text-[#526058]">
                      حدد الدروس التي يجب أن يسمعها الطالب بنسبة ٧٠٪+ ليُفتح له هذا الواجب.
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={prereqChapterFilter}
                    aria-label="تصفية الدروس المطلوبة حسب الباب"
                    onChange={(e) => setPrereqChapterFilter(e.target.value)}
                    className="px-3 py-1.5 min-h-[38px] rounded-xl border border-[#CFCBC0] bg-white text-xs font-bold"
                  >
                    <option value="all">كل الأبواب</option>
                    {chapters.map((ch) => (
                      <option key={ch.id} value={ch.id}>
                        باب {ch.title}
                      </option>
                    ))}
                  </select>

                  {filteredPrereqChoices.length > 0 && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          const allIds = filteredPrereqChoices.map((l) => l.id)
                          setRequiredLessonIds((prev) =>
                            Array.from(new Set([...prev, ...allIds]))
                          )
                        }}
                        className="px-2.5 py-1.5 min-h-[36px] rounded-lg bg-white border border-[#CFCBC0] text-xs font-bold text-[#145B36] hover:bg-emerald-50 cursor-pointer"
                      >
                        تحديد المعروض
                      </button>
                      {requiredLessonIds.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setRequiredLessonIds([])}
                          className="px-2.5 py-1.5 min-h-[36px] rounded-lg bg-white border border-rose-200 text-xs font-bold text-[#C62828] hover:bg-rose-50 cursor-pointer"
                        >
                          إلغاء التحديد
                        </button>
                      )}
                    </>
                  )}
                </div>

                {educationalLessons.length === 0 ? (
                  <p className="text-xs text-[#526058] py-3 text-center bg-white rounded-xl border border-[#E5E2D9]">
                    أضف دروساً في تبويب «إدارة الدروس» أولاً لتتمكن من ربط الواجب بها.
                  </p>
                ) : (
                  <div className="max-h-60 overflow-y-auto space-y-1.5 pl-1">
                    {filteredPrereqChoices.map((lesson) => {
                      const checked = requiredLessonIds.includes(lesson.id)
                      const chTitle = chapters.find(
                        (c) => c.id === lesson.chapter_id
                      )?.title
                      return (
                        <label
                          key={lesson.id}
                          className={`flex items-center justify-between gap-2.5 p-2.5 rounded-xl border cursor-pointer transition-colors ${checked
                            ? 'bg-emerald-50/90 border-[#145B36]'
                            : 'bg-white border-[#E5E2D9] hover:border-[#C6A334]'
                            }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => togglePrereqLesson(lesson.id)}
                              className="w-4 h-4 accent-[#145B36] shrink-0 cursor-pointer"
                            />
                            <span className="text-xs sm:text-sm font-bold text-[#202B24] truncate">
                              الدرس {lesson.order_index || lesson.level_order}:{' '}
                              {lesson.title}
                            </span>
                          </div>
                          {chTitle && (
                            <span className="text-[11px] font-bold text-[#8B6914] bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-md shrink-0">
                              {chTitle}
                            </span>
                          )}
                        </label>
                      )
                    })}
                  </div>
                )}

                <div
                  className={`px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-2 ${requiredLessonIds.length > 0
                    ? 'bg-amber-50 border border-amber-300 text-amber-950'
                    : 'bg-emerald-50 border border-emerald-200 text-[#145B36]'
                    }`}
                >
                  {requiredLessonIds.length > 0 ? (
                    <>
                      <Lock className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        سيظل الواجب مغلقاً حتى يُكمل الطالب سماع ({requiredLessonIds.length}) دروس محددة بنسبة ٧٠٪+.
                      </span>
                    </>
                  ) : (
                    <>
                      <Unlock className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        الواجب مفتوح مباشرة للطلاب فور نشره (لم يتم اشتراط دروس معينة).
                      </span>
                    </>
                  )}
                </div>
              </div>

              {/* Assignment Attachments (Optional) */}
              <div className="rounded-2xl bg-[#F8F7F3] border border-[#E5E2D9] p-4 space-y-3">
                <div className="flex items-center gap-2 text-xs font-bold text-[#145B36]">
                  <Paperclip className="w-4 h-4 text-[#C6A334]" />
                  <span>ملحقات الواجب (اختياري — PDF / صور / روابط)</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <select
                    value={assAttType}
                    onChange={(e) =>
                      setAssAttType(e.target.value as LessonAttachmentType)
                    }
                    className="px-3 py-2 min-h-[40px] rounded-xl border border-[#CFCBC0] bg-white text-xs font-bold"
                  >
                    <option value="pdf">ملف PDF</option>
                    <option value="image">صورة</option>
                    <option value="link">رابط إضافي</option>
                  </select>
                  <input
                    type="text"
                    value={assAttTitle}
                    onChange={(e) => setAssAttTitle(e.target.value)}
                    placeholder="اسم الملحق (مثال: ورقة التدريب)"
                    className="sm:col-span-2 px-3 py-2 min-h-[40px] rounded-xl border border-[#CFCBC0] bg-white text-xs"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {assAttType !== 'link' && (
                    <label className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] rounded-xl bg-amber-50 border border-[#C6A334]/60 text-[#8B6914] text-xs font-bold cursor-pointer hover:bg-amber-100">
                      {isUploadingAssAtt ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <FileText className="w-3.5 h-3.5" />
                      )}
                      <span>
                        {isUploadingAssAtt ? 'جاري الرفع...' : 'رفع ملف'}
                      </span>
                      <input
                        type="file"
                        accept={assAttType === 'pdf' ? 'application/pdf' : 'image/*'}
                        disabled={isUploadingAssAtt}
                        onChange={(e) =>
                          void handleUploadAttachmentFile(e, 'assignment')
                        }
                        className="hidden"
                      />
                    </label>
                  )}

                  <input
                    type="url"
                    dir="ltr"
                    value={assAttUrl}
                    onChange={(e) => setAssAttUrl(e.target.value)}
                    placeholder="أو الصق الرابط https://..."
                    className="flex-1 min-w-[160px] px-3 py-2 min-h-[40px] rounded-xl border border-[#CFCBC0] bg-white text-xs text-right"
                  />

                  <button
                    type="button"
                    onClick={handleAddAssUrlAttachment}
                    className="inline-flex items-center gap-1 px-3 py-2 min-h-[40px] rounded-xl bg-[#145B36] text-white text-xs font-bold hover:bg-[#1D7548] cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    إضافة
                  </button>
                </div>

                {assignmentAttachments.length > 0 && (
                  <div className="space-y-1.5 pt-1">
                    {assignmentAttachments.map((att) => (
                      <div
                        key={att.id}
                        className="flex items-center justify-between gap-2 bg-white px-3 py-2 rounded-xl border border-[#E5E2D9] text-xs"
                      >
                        <span className="font-bold truncate">{att.title}</span>
                        <button
                          type="button"
                          onClick={() =>
                            setAssignmentAttachments((prev) =>
                              prev.filter((a) => a.id !== att.id)
                            )
                          }
                          className="text-[#C62828] hover:bg-rose-50 p-1 rounded-lg cursor-pointer"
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
                disabled={isSavingAssignment}
                className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 min-h-[48px] rounded-xl bg-[#145B36] text-white font-bold text-sm hover:bg-[#1D7548] disabled:opacity-60 cursor-pointer"
              >
                {isSavingAssignment ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Mic className="w-4 h-4 text-[#FDE68A]" />
                )}
                {editingAssignmentId
                  ? 'حفظ تعديلات الواجب'
                  : 'نشر الواجب في خانة «الواجبات»'}
              </button>
            </form>
          </div>

          <div
            className={`${subView === 'list' ? 'block' : 'hidden'
              } bg-[#FFFDF6] rounded-[20px] border border-[#EADFC4] p-5 sm:p-6 space-y-4`}
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <h3 className="text-base font-extrabold text-[#5A2A12]">
                الواجبات الحالية ({visibleManagedAssignments.length})
              </h3>
              {assignmentItems.length > 4 && (
                <div className="relative w-full sm:w-56">
                  <Search className="w-4 h-4 text-[#526058] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    value={assignmentListSearch}
                    onChange={(e) => setAssignmentListSearch(e.target.value)}
                    placeholder="ابحث في الواجبات..."
                    aria-label="ابحث في قائمة الواجبات"
                    className="w-full pr-9 pl-3 py-2 min-h-[40px] rounded-xl border border-[#CFCBC0] text-xs outline-none focus:border-[#145B36]"
                  />
                </div>
              )}
            </div>

            {visibleManagedAssignments.length === 0 ? (
              <p className="text-center py-8 text-sm text-[#526058] bg-[#F8F7F3] rounded-2xl">
                لم تتم إضافة واجبات مستقلة بعد. أضف أول واجب من النموذج المجاور.
              </p>
            ) : (
              <div className="space-y-3">
                {visibleManagedAssignments.map((item) => {
                  const chapterTitleName = chapters.find(
                    (c) => c.id === item.chapter_id
                  )?.title
                  const reqIds = getRequiredLessonIds(item)
                  const reqLessons = educationalLessons.filter((l) =>
                    reqIds.includes(l.id)
                  )

                  return (
                    <div
                      key={item.id}
                      className="p-4 rounded-2xl border border-[#E5E2D9] bg-[#F8F7F3] flex items-start justify-between gap-3"
                    >
                      <div className="space-y-2 min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="px-2 py-0.5 rounded-lg bg-[#C6A334] text-[#202B24] text-xs font-extrabold">
                            واجب {item.order_index || item.level_order}
                          </span>
                          {chapterTitleName && (
                            <span className="px-2 py-0.5 rounded-lg bg-white border border-[#E5E2D9] text-[#526058] text-[11px] font-bold">
                              باب {chapterTitleName}
                            </span>
                          )}
                          {item.audio_url && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-emerald-50 border border-emerald-200 text-[#145B36] text-[11px] font-bold">
                              <Headphones className="w-3 h-3" />
                              تلاوة نموذجية صوتية
                            </span>
                          )}
                        </div>
                        <h4 className="font-bold text-sm sm:text-base text-[#202B24]">
                          {item.title}
                        </h4>
                        {item.description && (
                          <p className="text-xs text-[#526058] line-clamp-2">
                            {item.description}
                          </p>
                        )}

                        {reqLessons.length > 0 ? (
                          <div className="space-y-1 pt-1">
                            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#145B36]">
                              <Lock className="w-3 h-3 text-[#C6A334]" />
                              مغلق حتى إتمام سماع ({reqLessons.length}):
                            </span>
                            <div className="flex flex-wrap gap-1.5">
                              {reqLessons.map((rl) => (
                                <span
                                  key={rl.id}
                                  className="px-2 py-0.5 rounded-md bg-white border border-[#E5E2D9] text-[11px] font-semibold text-[#202B24]"
                                >
                                  الدرس {rl.order_index || rl.level_order}:{' '}
                                  {rl.title}
                                </span>
                              ))}
                            </div>
                          </div>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#16804A]">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            مفتوح مباشرة للطلاب
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => startEditAssignment(item)}
                          className="p-2 min-h-[42px] min-w-[42px] rounded-xl bg-white border border-[#CFCBC0] text-[#202B24] hover:bg-slate-100 flex items-center justify-center cursor-pointer"
                          aria-label={`تعديل واجب ${item.title}`}
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setConfirmDelete({
                              kind: 'assignment',
                              id: item.id,
                              title: item.title,
                            })
                          }
                          className="p-2 min-h-[42px] min-w-[42px] rounded-xl bg-rose-50 border border-rose-200 text-[#C62828] hover:bg-rose-100 flex items-center justify-center cursor-pointer"
                          aria-label={`حذف واجب ${item.title}`}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        </div>
      )}

      <ConfirmDialog
        isOpen={Boolean(confirmDelete)}
        title={
          confirmDelete?.kind === 'chapter'
            ? 'تأكيد حذف الباب الدراسي'
            : confirmDelete?.kind === 'assignment'
              ? 'تأكيد حذف الواجب'
              : 'تأكيد حذف الدرس'
        }
        description={
          confirmDelete?.kind === 'chapter'
            ? `هل أنت متأكد من حذف «${confirmDelete.title}»؟ قد يؤثر ذلك على عرض الدروس المرتبطة بهذا الباب.`
            : confirmDelete?.kind === 'assignment'
              ? `هل أنت متأكد من حذف واجب «${confirmDelete?.title ?? ''}»؟ لا يمكن التراجع عن هذا الإجراء.`
              : `هل أنت متأكد من حذف درس «${confirmDelete?.title ?? ''}»؟ لا يمكن التراجع عن هذا الإجراء.`
        }
        confirmLabel="نعم، احذف نهائياً"
        cancelLabel="إلغاء"
        variant="danger"
        isLoading={isDeletingItem}
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setConfirmDelete(null)}
      />
    </div>
  )
}
