interface BrandLogoProps {
  size?: 'sm' | 'md' | 'lg'
  showSubtitle?: boolean
}

export function BrandLogo({ size = 'md', showSubtitle = false }: BrandLogoProps) {
  const iconDims =
    size === 'sm'
      ? 'w-9 h-9 sm:w-10 sm:h-10'
      : size === 'lg'
        ? 'w-14 h-14'
        : 'w-11 h-11'

  return (
    <div className="flex items-center gap-2.5 select-none">
      <img
        src="/siraj-logo.png"
        alt="شعار منصة سراج"
        className={`${iconDims} shrink-0 object-contain`}
      />

      <div className="flex flex-col">
        <span className="font-display text-xl sm:text-[23px] font-bold tracking-tight text-[#35482A] leading-none">
          سراج
        </span>
        {showSubtitle && (
          <span className="hidden sm:block text-[13px] text-[#5E7040] mt-1 font-medium">
            لتعليم التجويد ومراجعة التلاوات
          </span>
        )}
      </div>
    </div>
  )
}
