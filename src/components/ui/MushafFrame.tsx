import type { ReactNode } from 'react'
import { TAJWEED_COLOR_LEGEND } from '../../utils/tajweedHighlighter'

interface MushafFrameProps {
  /** Optional Surah or header title shown inside the ornate top Mushaf cartouche */
  headerTitle?: string
  /** Whether to display the authentic Tajweed color legend at the bottom of the Mushaf page */
  showTajweedLegend?: boolean
  /** Rendered Quranic verses (supports Tajweed color highlighting) */
  children: ReactNode
}

function CornerOrnament({ className = '' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 36 36"
      fill="none"
      aria-hidden="true"
      className={`w-7 h-7 sm:w-9 sm:h-9 pointer-events-none select-none ${className}`}
    >
      <path
        d="M2 2 H22 C14 2 10 6 10 14 V22 C10 14 6 10 2 10 Z"
        fill="#EADFC4"
        fillOpacity="0.65"
      />
      <path
        d="M2 2 H26 M2 2 V26"
        stroke="#5E7040"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
      <path
        d="M7 7 H18 M7 7 V18"
        stroke="#9AA77C"
        strokeWidth="1"
        strokeLinecap="round"
      />
      <circle cx="11" cy="11" r="2.2" fill="#5A2A12" fillOpacity="0.55" />
    </svg>
  )
}

export function MushafFrame({
  headerTitle,
  showTajweedLegend = false,
  children,
}: MushafFrameProps) {
  return (
    <div className="w-full max-w-3xl mx-auto">
      {/* Outer Mushaf Page Binding Frame */}
      <div className="relative rounded-[22px] bg-[#FAF3E0] p-2 sm:p-3 border-2 border-[#5E7040]/45 shadow-[0_8px_30px_rgba(53,72,42,0.08)]">
        {/* Inner Parchment Page with Classic Double Hairline Border */}
        <div className="relative rounded-[16px] bg-[#FFFDF6] border border-[#C9B992] px-4 py-6 sm:px-9 sm:py-8 shadow-[inset_0_0_40px_rgba(234,223,196,0.45)] overflow-hidden">
          {/* 4 Islamic Corner Ornaments */}
          <CornerOrnament className="absolute top-1.5 right-1.5" />
          <CornerOrnament className="absolute top-1.5 left-1.5 -scale-x-100" />
          <CornerOrnament className="absolute bottom-1.5 right-1.5 -scale-y-100" />
          <CornerOrnament className="absolute bottom-1.5 left-1.5 -scale-x-100 -scale-y-100" />

          {/* Ornate Top Mushaf Cartouche (Surah Banner) */}
          <div className="flex items-center justify-center mb-5 sm:mb-7">
            <div className="relative inline-flex items-center justify-center gap-3 px-6 sm:px-10 py-2 rounded-full bg-[#F6F1E3] border border-[#C9B992] shadow-[inset_0_1px_0_rgba(255,255,255,0.8)] max-w-full">
              <span
                aria-hidden="true"
                className="w-2 h-2 rotate-45 bg-[#5E7040] shrink-0"
              />
              <span className="font-display text-[15px] sm:text-[18px] font-bold text-[#5A2A12] truncate">
                {headerTitle || 'المصحف الشريف — الآيات المطلوبة'}
              </span>
              <span
                aria-hidden="true"
                className="w-2 h-2 rotate-45 bg-[#5E7040] shrink-0"
              />
            </div>
          </div>

          {/* Quranic Script Body — Centered Balanced Mushaf Lines */}
          <div
            dir="rtl"
            className="font-quran text-[23px] sm:text-[29px] md:text-[32px] leading-[2.55] sm:leading-[2.65] text-[#222D1C] text-center whitespace-pre-line break-words px-1 sm:px-4"
          >
            {children}
          </div>

          {/* Subtle Bottom Mushaf Page Flourish */}
          <div
            aria-hidden="true"
            className="mt-6 sm:mt-8 pt-3 flex items-center justify-center gap-3"
          >
            <span className="h-px w-12 sm:w-20 bg-gradient-to-l from-[#C9B992] to-transparent" />
            <svg viewBox="0 0 24 24" className="w-5 h-5 text-[#9AA77C]" fill="currentColor">
              <path d="M12 2L14.6 8.4L21 9L16.1 13.4L17.6 20L12 16.5L6.4 20L7.9 13.4L3 9L9.4 8.4L12 2Z" />
            </svg>
            <span className="h-px w-12 sm:w-20 bg-gradient-to-r from-[#C9B992] to-transparent" />
          </div>

          {/* Authentic Tajweed Color Key Legend */}
          {showTajweedLegend && (
            <div className="mt-5 pt-4 border-t border-[#EADFC4] space-y-2.5 text-right">
              <p className="text-[13px] font-bold text-[#5A2A12] text-center">
                دليل ألوان التجويد في المصحف
              </p>
              <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2 text-[13px] font-semibold text-[#35482A]">
                {TAJWEED_COLOR_LEGEND.map((item) => (
                  <span
                    key={item.label}
                    className="inline-flex items-center gap-1.5"
                  >
                    <span
                      className="w-3 h-3 rounded-full shrink-0 border border-black/10"
                      style={{ backgroundColor: item.color }}
                      aria-hidden="true"
                    />
                    <span>{item.label}</span>
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
