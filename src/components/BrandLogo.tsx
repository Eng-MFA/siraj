interface BrandLogoProps {
  size?: 'sm' | 'md' | 'lg'
  showSubtitle?: boolean
}

export function BrandLogo({ size = 'md', showSubtitle = false }: BrandLogoProps) {
  const iconDims =
    size === 'sm' ? 'w-9 h-9' : size === 'lg' ? 'w-14 h-14' : 'w-11 h-11'

  return (
    <div className="flex items-center gap-3 select-none">
      <svg
        viewBox="0 0 128 128"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={`${iconDims} shrink-0 drop-shadow-sm`}
        aria-hidden="true"
      >
        <rect width="128" height="128" rx="28" fill="#0F5132" />
        <rect
          x="8"
          y="8"
          width="112"
          height="112"
          rx="22"
          stroke="#C59B27"
          strokeOpacity="0.4"
          strokeWidth="1.8"
        />
        <path
          d="M64 16L74.5 38.5L99 35L91 58.5L110 74L87 82.5L90 107L64 96L38 107L41 82.5L18 74L37 58.5L29 35L53.5 38.5L64 16Z"
          stroke="#D4AF37"
          strokeOpacity="0.28"
          strokeWidth="1.5"
        />
        <circle cx="64" cy="27" r="4" stroke="#D4AF37" strokeWidth="2.5" />
        <path
          d="M54 36C54 32.5 58.5 30 64 30C69.5 30 74 32.5 74 36H54Z"
          fill="#D4AF37"
        />
        <path
          d="M49 38H79L83 68C83 75.5 74.5 81 64 81C53.5 81 45 75.5 45 68L49 38Z"
          fill="#145A32"
          stroke="#D4AF37"
          strokeWidth="2.5"
        />
        <path
          d="M64 46C64 46 71 54 71 60.5C71 64.6 67.8 68 64 68C60.2 68 57 64.6 57 60.5C57 54 64 46 64 46Z"
          fill="#FDE68A"
        />
        <path
          d="M64 52C64 52 67.5 56.8 67.5 60.5C67.5 62.7 65.9 64.5 64 64.5C62.1 64.5 60.5 62.7 60.5 60.5C60.5 56.8 64 52 64 52Z"
          fill="#FFFBEB"
        />
        <path
          d="M36 90C44 86 54 87 64 93C74 87 84 86 92 90V103C84 99 74 100 64 105C54 100 44 99 36 103V90Z"
          fill="#FAF8F5"
          stroke="#D4AF37"
          strokeWidth="2.2"
          strokeLinejoin="round"
        />
        <line x1="64" y1="93" x2="64" y2="105" stroke="#C59B27" strokeWidth="2" />
      </svg>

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
