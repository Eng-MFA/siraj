import type { ReactNode } from 'react'
import { hasTajweedMarkup, stripTajweedMarkup } from './quranApi'

interface TajweedRuleStyle {
  color: string
  label: string
}

/**
 * Official AlQuran Cloud `quran-tajweed` rule codes mapped to authentic Mushaf Tajweed colors.
 */
const TAJWEED_RULE_MAP: Record<string, TajweedRuleStyle> = {
  // Madd (Prolongation)
  m: { color: '#9B111E', label: 'مد لازم (٦ حركات)' },
  o: { color: '#D32F2F', label: 'مد واجب متصل (٤–٥ حركات)' },
  p: { color: '#D97706', label: 'مد جائز / عارض للسكون (٢–٤–٦ حركات)' },
  n: { color: '#B45309', label: 'مد طبيعي (حركتان)' },

  // Ghunnah & Idgham with Ghunnah
  g: { color: '#15803D', label: 'غنّة مشددة (حركتان)' },
  a: { color: '#15803D', label: 'إدغام بغنّة (حركتان)' },
  w: { color: '#15803D', label: 'إدغام شفوي (حركتان)' },

  // Ikhfa (Concealment)
  f: { color: '#BE185D', label: 'إخفاء حقيقي' },
  c: { color: '#BE185D', label: 'إخفاء شفوي' },

  // Qalqalah & Iqlab
  q: { color: '#0369A1', label: 'قلقلة' },
  i: { color: '#0284C7', label: 'إقلاب' },

  // Silent / Non-pronounced letters
  h: { color: '#9CA3AF', label: 'همزة وصل (لا تُنطق وصلاً)' },
  l: { color: '#9CA3AF', label: 'لام شمسية (لا تُنطق)' },
  s: { color: '#9CA3AF', label: 'حرف لا يُنطق' },
  u: { color: '#9CA3AF', label: 'إدغام بلا غنّة' },
  d: { color: '#9CA3AF', label: 'إدغام متجانسين' },
  b: { color: '#9CA3AF', label: 'إدغام متقاربين' },
}

export const TAJWEED_COLOR_LEGEND: ReadonlyArray<{
  color: string
  label: string
}> = [
  { color: '#9B111E', label: 'مد لازم (٦ حركات) ومد واجب' },
  { color: '#D97706', label: 'مد جائز وعارض للسكون' },
  { color: '#15803D', label: 'غنّة وإدغام بغنّة' },
  { color: '#BE185D', label: 'إخفاء حقيقي وشفوي' },
  { color: '#0369A1', label: 'قلقلة وإقلاب' },
  { color: '#9CA3AF', label: 'حروف لا تُنطق (همزة وصل / لام شمسية / إدغام بلا غنّة)' },
]

function renderAyahMarkers(plain: string, keyPrefix: string): ReactNode[] {
  const parts = plain.split(/(﴿[^﴾]+﴾)/g)
  return parts.map((seg, i) => {
    if (!seg) return null
    if (seg.startsWith('﴿')) {
      return (
        <span
          key={`${keyPrefix}-m-${i}`}
          className="text-[#8B6914] font-bold mx-1 select-none"
        >
          {seg}
        </span>
      )
    }
    return <span key={`${keyPrefix}-t-${i}`}>{seg}</span>
  })
}

/**
 * Renders Quranic verses with 100% scholarly Tajweed colors when `quran-tajweed` API markup is present,
 * or falls back gracefully to gentle Tajweed hints for manually-entered verses.
 */
export function renderTajweedQuranText(
  text: string,
  enableColors: boolean
): ReactNode {
  const usesApiTajweed = hasTajweedMarkup(text)

  if (!enableColors) {
    const cleanText = usesApiTajweed ? stripTajweedMarkup(text) : text
    return cleanText.split('\n').map((line, i) => (
      <p
        key={i}
        className={
          i === 0 && line.includes('بِسْمِ')
            ? 'text-center text-[#35482A] mb-3'
            : 'mb-2'
        }
      >
        {renderAyahMarkers(line, `plain-${i}`)}
      </p>
    ))
  }

  // 1. Official 100% Accurate `quran-tajweed` API Parser
  if (usesApiTajweed) {
    const tagRegex = /\[([a-z])(?::\d+)?\[([^\]]+)\]/g
    return text.split('\n').map((line, lineIdx) => {
      const nodes: ReactNode[] = []
      let lastIndex = 0
      let match: RegExpExecArray | null
      let segIdx = 0

      tagRegex.lastIndex = 0
      while ((match = tagRegex.exec(line)) !== null) {
        if (match.index > lastIndex) {
          const before = line.slice(lastIndex, match.index)
          nodes.push(
            ...renderAyahMarkers(before, `l${lineIdx}-b${segIdx}`)
          )
        }
        const code = match[1]
        const content = match[2]
        const rule = TAJWEED_RULE_MAP[code]

        if (rule) {
          nodes.push(
            <span
              key={`l${lineIdx}-r${segIdx}`}
              title={rule.label}
              style={{ color: rule.color }}
              className="cursor-help"
            >
              {content}
            </span>
          )
        } else {
          nodes.push(<span key={`l${lineIdx}-u${segIdx}`}>{content}</span>)
        }

        lastIndex = match.index + match[0].length
        segIdx += 1
      }

      if (lastIndex < line.length) {
        nodes.push(
          ...renderAyahMarkers(line.slice(lastIndex), `l${lineIdx}-end`)
        )
      }

      return (
        <p key={lineIdx} className="mb-2">
          {nodes}
        </p>
      )
    })
  }

  // 2. Legacy Fallback for Manually-Typed Verses
  return text.split('\n').map((line, lineIdx) => {
    const isBasmalah = lineIdx === 0 && line.includes('بِسْمِ')
    const tokenRegex =
      /(﴿[^﴾]+﴾|[نم]ّ[\u064B-\u0652]?|[\u0621-\u064A]ٰ|[\u0621-\u064A]ٓ|[قطبجد]ْ)/g
    const parts = line.split(tokenRegex)

    return (
      <p
        key={lineIdx}
        className={
          isBasmalah
            ? 'text-center text-[#35482A] mb-4 font-bold'
            : 'mb-2'
        }
      >
        {parts.map((part, idx) => {
          if (!part) return null
          if (part.startsWith('﴿')) {
            return (
              <span
                key={idx}
                className="text-[#8B6914] font-bold mx-1 select-none"
              >
                {part}
              </span>
            )
          }
          if (/^[نم]ّ/.test(part)) {
            return (
              <span
                key={idx}
                title="غنّة مشددة (حركتان)"
                style={{ color: '#15803D' }}
              >
                {part}
              </span>
            )
          }
          if (part.includes('ٓ') || part.includes('ٰ')) {
            return (
              <span key={idx} title="مد" style={{ color: '#D97706' }}>
                {part}
              </span>
            )
          }
          if (/^[قطبجد]ْ$/.test(part)) {
            return (
              <span key={idx} title="قلقلة" style={{ color: '#0369A1' }}>
                {part}
              </span>
            )
          }
          return <span key={idx}>{part}</span>
        })}
      </p>
    )
  })
}
