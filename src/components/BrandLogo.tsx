interface BrandLogoProps {
  size?: 'sm' | 'md' | 'lg'
  showSubtitle?: boolean
}

export function BrandLogo({ size = 'md', showSubtitle = false }: BrandLogoProps) {
  const iconDims =
    size === 'sm' ? 'w-10 h-10' : size === 'lg' ? 'w-16 h-16' : 'w-12 h-12'

  return (
    <div className="flex items-center gap-3 select-none">
      <img
        src="/siraj-logo.png"
        alt="شعار منصة سراج"
        className={`${iconDims} shrink-0 object-contain drop-shadow-xs rounded-xl`}
      />

      <div className="flex flex-col">
        <span className="text-xl sm:text-2xl font-extrabold tracking-tight text-[#0F5132] leading-none">
          سراج
        </span>
        {showSubtitle && (
          <span className="text-xs text-slate-600 mt-1 font-medium">
            لتعليم أحكام التجويد ومراجعة التلاوات
          </span>
        )}
      </div>
    </div>
  )
}
