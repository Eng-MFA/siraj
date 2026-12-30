export interface QuranSurahMeta {
  number: number
  name: string
  englishName: string
  numberOfAyahs: number
}

interface AlQuranSurahListResponse {
  code: number
  data: QuranSurahMeta[]
}

interface AlQuranSurahAyahsResponse {
  code: number
  data: {
    number: number
    name: string
    numberOfAyahs: number
    ayahs: Array<{
      numberInSurah: number
      text: string
    }>
  }
}

const ARABIC_DIGITS = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩']

export function toArabicDigits(num: number): string {
  return String(num).replace(/\d/g, (d) => ARABIC_DIGITS[Number(d)] ?? d)
}

const TAJWEED_TAG_REGEX = /\[([a-z])(?::\d+)?\[([^\]]+)\]/g

export function hasTajweedMarkup(text: string): boolean {
  return /\[[a-z](?::\d+)?\[[^\]]+\]/.test(text)
}

export function stripTajweedMarkup(text: string): string {
  return text.replace(TAJWEED_TAG_REGEX, '$2')
}

let cachedSurahs: QuranSurahMeta[] | null = null
const cachedSurahTexts = new Map<number, AlQuranSurahAyahsResponse['data']>()

/**
 * Fetches the complete list of 114 Surahs from AlQuran Cloud API (free, CORS-enabled, no key required).
 */
export async function fetchSurahList(): Promise<QuranSurahMeta[]> {
  if (cachedSurahs) return cachedSurahs
  const res = await fetch('https://api.alquran.cloud/v1/surah')
  if (!res.ok) {
    throw new Error('تعذر تحميل قائمة السور من المصحف، تحقق من الاتصال بالإنترنت.')
  }
  const json = (await res.json()) as AlQuranSurahListResponse
  if (!Array.isArray(json.data) || json.data.length === 0) {
    throw new Error('تعذر قراءة قائمة السور حالياً.')
  }
  cachedSurahs = json.data
  return cachedSurahs
}

/**
 * Fetches 100% scholarly verified Tajweed-annotated Uthmani ayahs (quran-tajweed)
 * for a specific Surah and inclusive range [fromAyah, toAyah].
 */
export async function fetchAyahRange(
  surahNumber: number,
  fromAyah: number,
  toAyah: number
): Promise<{ surahName: string; formattedText: string }> {
  let surahData = cachedSurahTexts.get(surahNumber)
  if (!surahData) {
    const res = await fetch(
      `https://api.alquran.cloud/v1/surah/${surahNumber}/quran-tajweed`
    )
    if (!res.ok) {
      throw new Error('تعذر جلب الآيات بالتجويد من المصحف، حاول مرة أخرى.')
    }
    const json = (await res.json()) as AlQuranSurahAyahsResponse
    if (!json.data?.ayahs) {
      throw new Error('تعذر قراءة نص السورة من المصحف.')
    }
    surahData = json.data
    cachedSurahTexts.set(surahNumber, surahData)
  }

  const start = Math.max(1, Math.min(fromAyah, surahData.numberOfAyahs))
  const end = Math.max(start, Math.min(toAyah, surahData.numberOfAyahs))

  const selected = surahData.ayahs.filter(
    (a) => a.numberInSurah >= start && a.numberInSurah <= end
  )

  const formattedText = selected
    .map((a) => `${a.text.trim()} ﴿${toArabicDigits(a.numberInSurah)}﴾`)
    .join(' ')

  return {
    surahName: surahData.name,
    formattedText,
  }
}
