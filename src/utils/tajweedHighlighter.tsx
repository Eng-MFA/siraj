import type { ReactNode } from 'react'

/**
 * Applies gentle, non-destructive color-coded Tajweed hints for common markers
 * (verse numbers, Ghunnah/Shaddah on Noon/Meem, Madd tilde, Qalqalah sukoon)
 * while preserving every Arabic letter and diacritic intact.
 */
export function renderTajweedQuranText(text: string, enableColors: boolean): ReactNode {
  if (!enableColors) {
    return text.split('\n').map((line, i) => (
      <p key={i} className={i === 0 && line.includes('بِسْمِ') ? 'text-center text-[#0F5132] mb-3' : 'mb-2'}>
        {line}
      </p>
    ))
  }

  return text.split('\n').map((line, lineIdx) => {
    const isBasmalah = lineIdx === 0 && line.includes('بِسْمِ')
    // Split by verse markers ﴿١﴾ or Tajweed tokens (Madd ٓ , Noon/Meem mushaddadah نّ/مّ, Qalqalah + sukoon)
    const tokenRegex = /(﴿[^﴾]+﴾|[نم]ّ[\u064B-\u0652]?|[\u0621-\u064A]ٰ|[\u0621-\u064A]ٓ|[قطبجد]ْ)/g
    const parts = line.split(tokenRegex)

    return (
      <p
        key={lineIdx}
        className={isBasmalah ? 'text-center text-[#0F5132] mb-4 font-bold' : 'mb-2'}
      >
        {parts.map((part, idx) => {
          if (!part) return null
          if (part.startsWith('﴿')) {
            return (
              <span key={idx} className="text-[#C59B27] font-bold mx-1 select-none">
                {part}
              </span>
            )
          }
          if (/^[نم]ّ/.test(part)) {
            return (
              <span
                key={idx}
                title="غنة مشددة (حركتان)"
                className="text-emerald-700 underline decoration-emerald-400/60 decoration-2 underline-offset-8"
              >
                {part}
              </span>
            )
          }
          if (part.includes('ٓ') || part.includes('ٰ')) {
            return (
              <span key={idx} title="مد" className="text-amber-700">
                {part}
              </span>
            )
          }
          if (/^[قطبجد]ْ$/.test(part)) {
            return (
              <span key={idx} title="قلقلة" className="text-sky-700 font-semibold">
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
