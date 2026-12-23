import { useState, type ReactNode } from 'react'
import { Search, SlidersHorizontal, X } from 'lucide-react'

interface SearchFilterBarProps {
  searchQuery: string
  onSearchChange: (value: string) => void
  searchPlaceholder: string
  searchAriaLabel: string
  /** Optional filter controls rendered inside the collapsible panel */
  filterContent?: ReactNode
  /** Number of currently active non-default filters (shown as badge on the filter icon) */
  activeFilterCount?: number
  /** Label of the active filter (optional chip shown when panel is collapsed) */
  activeFilterLabel?: string
  /** Callback to clear active filters */
  onClearFilters?: () => void
  /** Compact container styling (no outer card border when embedded inside an existing panel) */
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
          : 'bg-white rounded-2xl border border-[#E5E2D9] p-3 sm:p-3.5 space-y-2.5'
      }
    >
      <div className="flex items-center gap-2 flex-wrap">
        {/* Compact Search Input */}
        <div
          className={`relative flex-1 min-w-[180px] ${
            embedded ? '' : 'max-w-xs sm:max-w-sm'
          }`}
        >
          <Search className="w-4 h-4 text-[#526058] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder={searchPlaceholder}
            aria-label={searchAriaLabel}
            className="w-full pr-9 pl-9 py-2 min-h-[42px] rounded-xl border border-[#CFCBC0] bg-[#F8F7F3]/70 focus:bg-white focus:border-[#145B36] outline-none text-sm text-[#202B24] transition-colors"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => onSearchChange('')}
              aria-label="مسح البحث"
              className="absolute left-1.5 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-[#526058] hover:bg-slate-200 cursor-pointer"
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
            className={`relative inline-flex items-center justify-center gap-1.5 px-3 min-w-[42px] min-h-[42px] rounded-xl border text-xs sm:text-sm font-bold transition-colors cursor-pointer shrink-0 ${
              filtersOpen || isFilterActive
                ? 'bg-[#145B36] text-white border-[#145B36] shadow-2xs'
                : 'bg-[#F8F7F3] text-[#202B24] border-[#CFCBC0] hover:border-[#145B36] hover:text-[#145B36]'
            }`}
          >
            <SlidersHorizontal className="w-4 h-4 shrink-0" />
            <span className="hidden sm:inline">فلتر</span>
            {isFilterActive && (
              <span className="inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full bg-[#C6A334] text-[#202B24] text-[11px] font-extrabold leading-none">
                {activeFilterCount}
              </span>
            )}
          </button>
        )}

        {/* Active filter chip when panel is closed */}
        {hasFilters && !filtersOpen && isFilterActive && activeFilterLabel && (
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-bold text-[#145B36]">
            <span>{activeFilterLabel}</span>
            {onClearFilters && (
              <button
                type="button"
                onClick={onClearFilters}
                aria-label="إزالة الفلتر"
                className="p-0.5 rounded-md hover:bg-emerald-200/70 text-[#145B36] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        )}
      </div>

      {/* Collapsible Filter Panel */}
      {hasFilters && filtersOpen && (
        <div className="pt-2.5 border-t border-[#EFECE4] space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-[#526058]">
              خيارات التصفية:
            </span>
            {isFilterActive && onClearFilters && (
              <button
                type="button"
                onClick={onClearFilters}
                className="text-xs font-bold text-[#C62828] hover:underline cursor-pointer"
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
