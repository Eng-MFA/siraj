import { createClient, type SupabaseClient } from '@supabase/supabase-js'

const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() ?? ''
const supabaseAnonKey =
  (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() ?? ''

export const isSupabaseConfigured =
  Boolean(supabaseUrl) &&
  Boolean(supabaseAnonKey) &&
  !supabaseUrl.includes('your-project-id') &&
  !supabaseAnonKey.includes('your-supabase-anon-key')

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: false,
      },
    })
  : null

/**
 * Secondary non-persisted Supabase client used by Admin to create Sheikh/Supervisor accounts
 * without replacing or logging out the Admin's active browser session.
 */
export function createEphemeralSupabaseClient(): SupabaseClient {
  if (!isSupabaseConfigured) {
    throw new Error('إعدادات Supabase غير مكتملة في ملف .env')
  }
  return createClient(supabaseUrl, supabaseAnonKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  })
}

export function getExtensionFromMime(mimeType: string): string {
  if (mimeType.includes('mpeg') || mimeType.includes('mp3')) return 'mp3'
  if (mimeType.includes('aac')) return 'aac'
  if (mimeType.includes('mp4') || mimeType.includes('m4a')) return 'm4a'
  if (mimeType.includes('ogg')) return 'ogg'
  if (mimeType.includes('wav')) return 'wav'
  return 'webm'
}

/**
 * Uploads an audio Blob to the private 'recitations' bucket and returns its storage path.
 */
export async function uploadAudioBlob(
  blob: Blob,
  folder: string,
  userId: string
): Promise<string> {
  if (!supabase) {
    throw new Error('عميل Supabase غير مهيأ')
  }
  const ext = getExtensionFromMime(blob.type)
  const uniqueName = `${folder}/${userId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`

  const { error } = await supabase.storage.from('recitations').upload(uniqueName, blob, {
    contentType: blob.type || 'audio/webm',
    cacheControl: '3600',
    upsert: false,
  })

  if (error) {
    throw new Error(`فشل رفع الملف الصوتي: ${error.message}`)
  }

  return uniqueName
}

/**
 * Resolves a stored audio path (or legacy URL) into a playable signed URL.
 */
export async function resolveAudioUrl(pathOrUrl: string | null): Promise<string | null> {
  if (!pathOrUrl) return null
  if (
    pathOrUrl.startsWith('http://') ||
    pathOrUrl.startsWith('https://') ||
    pathOrUrl.startsWith('blob:')
  ) {
    return pathOrUrl
  }
  if (!supabase) return null

  const cleanPath = pathOrUrl.replace(/^\/+/, '')
  const { data, error } = await supabase.storage
    .from('recitations')
    .createSignedUrl(cleanPath, 3600)

  if (error || !data?.signedUrl) {
    const { data: pub } = supabase.storage.from('recitations').getPublicUrl(cleanPath)
    return pub?.publicUrl ?? null
  }
  return data.signedUrl
}

/**
 * Uploads a Chapter or Lesson cover image from the user's device to the public 'covers' bucket.
 */
export async function uploadCoverImage(
  file: File,
  folder: 'chapters' | 'lessons'
): Promise<string> {
  if (!supabase) {
    throw new Error('عميل Supabase غير مهيأ')
  }
  if (!file.type.startsWith('image/')) {
    throw new Error('يرجى اختيار ملف صورة صالح (JPG, PNG, WEBP)')
  }
  if (file.size > 5 * 1024 * 1024) {
    throw new Error('حجم الصورة يجب أن لا يتجاوز 5 ميجابايت')
  }

  const ext = file.name.split('.').pop()?.toLowerCase() || 'jpg'
  const safeExt = ['jpg', 'jpeg', 'png', 'webp', 'gif'].includes(ext)
    ? ext
    : 'jpg'
  const filePath = `${folder}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${safeExt}`

  const { error } = await supabase.storage.from('covers').upload(filePath, file, {
    contentType: file.type,
    cacheControl: '86400',
    upsert: false,
  })

  if (error) {
    throw new Error(`فشل رفع الصورة: ${error.message}`)
  }

  const { data } = supabase.storage.from('covers').getPublicUrl(filePath)
  return data.publicUrl
}

/**
 * Deletes audio files from the 'recitations' bucket using the official Supabase Storage API.
 */
export async function removeRecitationFiles(
  paths: string[] | null | undefined
): Promise<void> {
  if (!supabase || !Array.isArray(paths) || paths.length === 0) return
  const cleanPaths = paths
    .map((p) => p.replace(/^.*\/recitations\//, '').replace(/^\/+/, '').trim())
    .filter(Boolean)
  if (cleanPaths.length === 0) return
  await supabase.storage.from('recitations').remove(cleanPaths)
}

/**
 * Uploads a lesson attachment (PDF or Image) to the public 'lesson_materials' bucket.
 */
export async function uploadLessonAttachment(file: File): Promise<string> {
  if (!supabase) {
    throw new Error('عميل Supabase غير مهيأ')
  }
  const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')
  const isImg = file.type.startsWith('image/')
  if (!isPdf && !isImg) {
    throw new Error('يرجى اختيار ملف PDF أو صورة صالحة')
  }
  if (file.size > 15 * 1024 * 1024) {
    throw new Error('حجم المرفق يجب أن لا يتجاوز 15 ميجابايت')
  }

  const ext = file.name.split('.').pop()?.toLowerCase() || (isPdf ? 'pdf' : 'jpg')
  const filePath = `materials/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`

  const { error } = await supabase.storage
    .from('lesson_materials')
    .upload(filePath, file, {
      contentType: file.type || (isPdf ? 'application/pdf' : 'image/jpeg'),
      cacheControl: '86400',
      upsert: false,
    })

  if (error) {
    throw new Error(`فشل رفع المرفق: ${error.message}`)
  }

  const { data } = supabase.storage.from('lesson_materials').getPublicUrl(filePath)
  return data.publicUrl
}

/**
 * Uploads an assignment model recitation audio clip (recorded Blob or uploaded File)
 * to the public 'lesson_materials' bucket and returns its public URL.
 */
export async function uploadAssignmentAudio(fileOrBlob: File | Blob): Promise<string> {
  if (!supabase) {
    throw new Error('عميل Supabase غير مهيأ')
  }
  if (fileOrBlob.size > 20 * 1024 * 1024) {
    throw new Error('حجم الملف الصوتي يجب أن لا يتجاوز 20 ميجابايت')
  }

  const rawMime = (fileOrBlob.type || 'audio/webm').split(';')[0].trim().toLowerCase()
  const baseMime =
    rawMime.startsWith('audio/')
      ? rawMime
      : 'audio/webm'

  let ext = getExtensionFromMime(baseMime)
  if (fileOrBlob instanceof File && fileOrBlob.name.includes('.')) {
    const fileExt = fileOrBlob.name.split('.').pop()?.toLowerCase()
    if (
      fileExt &&
      ['mp3', 'm4a', 'wav', 'ogg', 'webm', 'aac', 'mp4'].includes(fileExt)
    ) {
      ext = fileExt
    }
  }

  const filePath = `assignments/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`

  const { error } = await supabase.storage
    .from('lesson_materials')
    .upload(filePath, fileOrBlob, {
      contentType: baseMime,
      cacheControl: '86400',
      upsert: false,
    })

  if (error) {
    const msg = error.message?.toLowerCase() ?? ''
    if (msg.includes('mime') || msg.includes('not supported')) {
      throw new Error(
        'نوع الملف الصوتي غير مفعّل بعد في مخزن Supabase (lesson_materials). شغّل أمر SQL الخاص بدعم الصوت أو الصق رابطاً صوتياً مباشراً.'
      )
    }
    throw new Error(`فشل رفع المقطع الصوتي: ${error.message}`)
  }

  const { data } = supabase.storage.from('lesson_materials').getPublicUrl(filePath)
  return data.publicUrl
}
