import { useState, type ReactNode } from 'react'
import { Search, SlidersHorizontal, X } from 'lucide-react'

interface SearchFilterBarProps {
  searchQuery: string
  onSearchChange: (value: string) => void
  searchPlaceholder: string
  searchAriaLabel: string
  filterContent?: ReactNode
  activeFilterCount?: number
  activeFilterLabel?: string
  onClearFilters?: () => void
  embedded?: boolean
}

export function SearchFilterBar({
  searchQuery,
  onSearchChange,
  searchPlaceholder,
  searchAriaLabel,
  filterContent,
  activeFilterCount = 0,
  activeFilterLabel,
  onClearFilters,
  embedded = false,
}: SearchFilterBarProps) {
  const [filtersOpen, setFiltersOpen] = useState(false)
  const hasFilters = Boolean(filterContent)
  const isFilterActive = activeFilterCount > 0

  return (
    <div
      className={
        embedded
          ? 'space-y-2.5'
          : 'bg-[#FFFDF6] rounded-[18px] border border-[#EADFC4] p-3 sm:p-3.5 space-y-2.5'
      }
    >
      <div className="flex items-center gap-2 flex-wrap">
        {/* Compact Search Input */}
        <div
          className={`relative flex-1 min-w-[180px] ${
            embedded ? '' : 'max-w-xs sm:max-w-sm'
          }`}
        >
          <Search className="w-4 h-4 text-[#5E7040] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder={searchPlaceholder}
            aria-label={searchAriaLabel}
            className="w-full pr-10 pl-9 py-2 min-h-[44px] rounded-[16px] border border-[#EADFC4] bg-[#F6F1E3]/65 focus:bg-[#FFFDF6] focus:border-[#5E7040] outline-none text-[14px] text-[#35482A] placeholder:text-[#5E7040]/80 transition-colors"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => onSearchChange('')}
              aria-label="مسح البحث"
              className="absolute left-1.5 top-1/2 -translate-y-1/2 p-1.5 rounded-full text-[#5E7040] hover:bg-[#EADFC4]/60 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Familiar Filter Toggle Button */}
        {hasFilters && (
          <button
            type="button"
            onClick={() => setFiltersOpen((v) => !v)}
            aria-expanded={filtersOpen}
            aria-label={filtersOpen ? 'إخفاء الفلاتر' : 'إظهار الفلاتر'}
            title="تصفية النتائج"
            className={`relative inline-flex items-center justify-center gap-1.5 px-3.5 min-w-[44px] min-h-[44px] rounded-[22px] border text-[13px] font-semibold transition-colors cursor-pointer shrink-0 ${
              filtersOpen || isFilterActive
                ? 'bg-[#35482A] text-[#F6F1E3] border-[#35482A]'
                : 'bg-[#EADFC4] text-[#35482A] border-[#EADFC4] hover:border-[#9AA77C]'
            }`}
          >
            <SlidersHorizontal className="w-4 h-4 shrink-0" />
            <span className="hidden sm:inline">فلتر</span>
            {isFilterActive && (
              <span className="inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full bg-[#F2BE82] text-[#35482A] text-[12px] font-bold leading-none">
                {activeFilterCount}
              </span>
            )}
          </button>
        )}

        {/* Active filter chip when panel is closed */}
        {hasFilters && !filtersOpen && isFilterActive && activeFilterLabel && (
          <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[20px] bg-[#EADFC4]/60 border border-[#EADFC4] text-[13px] font-semibold text-[#35482A]">
            <span>{activeFilterLabel}</span>
            {onClearFilters && (
              <button
                type="button"
                onClick={onClearFilters}
                aria-label="إزالة الفلتر"
                className="p-0.5 rounded-full hover:bg-[#EADFC4] text-[#5A2A12] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        )}
      </div>

      {/* Collapsible Filter Panel */}
      {hasFilters && filtersOpen && (
        <div className="pt-2.5 border-t border-[#EADFC4] space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[13px] font-semibold text-[#5E7040]">
              خيارات التصفية:
            </span>
            {isFilterActive && onClearFilters && (
              <button
                type="button"
                onClick={onClearFilters}
                className="text-[13px] font-semibold text-[#5A2A12] hover:underline cursor-pointer"
              >
                إعادة تعيين الفلتر
              </button>
            )}
          </div>
          {filterContent}
        </div>
      )}
    </div>
  )
}
