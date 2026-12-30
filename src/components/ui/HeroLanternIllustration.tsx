/**
 * Animated 3D Paper-Cut Islamic Olive Vortex, Glowing Crescent, Twinkling Stars & "سراج" Banner
 * Faithfully inspired by the user's paper-cut artwork — responsive across mobile (360px+) and desktop (1440px+).
 */
export function HeroLanternIllustration({ className = '' }: { className?: string }) {
  const stars: Array<{
    cx: number
    cy: number
    r: number
    points: 5 | 6
    delay: string
    duration: string
  }> = [
    { cx: 344, cy: 158, r: 10, points: 6, delay: '0s', duration: '3.4s' },
    { cx: 262, cy: 214, r: 12, points: 6, delay: '0.7s', duration: '4.1s' },
    { cx: 238, cy: 256, r: 7, points: 5, delay: '1.3s', duration: '3.2s' },
    { cx: 162, cy: 282, r: 8, points: 5, delay: '0.4s', duration: '4.5s' },
    { cx: 242, cy: 332, r: 12, points: 5, delay: '1.1s', duration: '3.9s' },
    { cx: 328, cy: 210, r: 6, points: 5, delay: '1.8s', duration: '3.5s' },
    { cx: 346, cy: 268, r: 5.5, points: 5, delay: '0.3s', duration: '4.2s' },
    { cx: 562, cy: 162, r: 13, points: 6, delay: '0.5s', duration: '3.7s' },
    { cx: 544, cy: 224, r: 7.5, points: 5, delay: '1.4s', duration: '3.3s' },
    { cx: 618, cy: 246, r: 7, points: 5, delay: '0.9s', duration: '4.3s' },
    { cx: 678, cy: 204, r: 6.5, points: 5, delay: '1.6s', duration: '3.6s' },
    { cx: 718, cy: 248, r: 10.5, points: 6, delay: '0.2s', duration: '4.0s' },
    { cx: 640, cy: 314, r: 12.5, points: 6, delay: '1.2s', duration: '3.8s' },
    { cx: 582, cy: 346, r: 6.5, points: 5, delay: '0.8s', duration: '3.1s' },
    { cx: 690, cy: 356, r: 11, points: 5, delay: '1.5s', duration: '4.4s' },
    { cx: 558, cy: 292, r: 6, points: 5, delay: '0.6s', duration: '3.5s' },
  ]

  const buildStarPath = (cx: number, cy: number, outerR: number, points: 5 | 6) => {
    const innerR = outerR * 0.44
    const pts: string[] = []
    for (let i = 0; i < points * 2; i++) {
      const r = i % 2 === 0 ? outerR : innerR
      const angle = (Math.PI * i) / points - Math.PI / 2
      pts.push(
        `${(cx + r * Math.cos(angle)).toFixed(1)},${(cy + r * Math.sin(angle)).toFixed(1)}`
      )
    }
    return `M${pts.join(' L')} Z`
  }

  return (
    <div
      className={`siraj-hero-enter relative w-full overflow-hidden select-none bg-[#F6F1E3] ${className}`}
      role="img"
      aria-label="واجهة منصة سراج — تصميم ورقي ثلاثي الأبعاد بالهلال والنجوم المضيئة"
    >
      <svg
        viewBox="0 0 960 440"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="w-full h-[240px] sm:h-[310px] md:h-[370px] lg:h-[400px] block"
        preserveAspectRatio="xMidYMid slice"
      >
        <defs>
          {/* Realistic Soft 3D Paper-Cut Drop Shadows */}
          <filter id="paper-shadow" x="-15%" y="-15%" width="130%" height="140%">
            <feDropShadow
              dx="0"
              dy="7"
              stdDeviation="8"
              floodColor="#182412"
              floodOpacity="0.42"
            />
          </filter>
          <filter id="paper-shadow-deep" x="-15%" y="-15%" width="130%" height="140%">
            <feDropShadow
              dx="0"
              dy="10"
              stdDeviation="11"
              floodColor="#111A0D"
              floodOpacity="0.52"
            />
          </filter>
          <filter id="warm-glow" x="-40%" y="-40%" width="180%" height="180%">
            <feGaussianBlur stdDeviation="12" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>

          {/* Gradients matching the exact Olive / Sage / Cream / Peach Palette */}
          <radialGradient id="vortex-bg" cx="48%" cy="52%" r="55%">
            <stop offset="0%" stopColor="#657647" />
            <stop offset="45%" stopColor="#465832" />
            <stop offset="85%" stopColor="#2D3D22" />
            <stop offset="100%" stopColor="#1E2C17" />
          </radialGradient>

          <radialGradient id="moon-ambient" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#FFE9C7" stopOpacity="0.58" />
            <stop offset="45%" stopColor="#F2BE82" stopOpacity="0.22" />
            <stop offset="100%" stopColor="#F2BE82" stopOpacity="0" />
          </radialGradient>

          <linearGradient id="moon-fill" x1="395" y1="170" x2="475" y2="290" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FFF7E6" />
            <stop offset="50%" stopColor="#FAD2A0" />
            <stop offset="100%" stopColor="#E69E60" />
          </linearGradient>

          <linearGradient id="star-fill" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#FFF5DF" />
            <stop offset="60%" stopColor="#F2BE82" />
            <stop offset="100%" stopColor="#D99050" />
          </linearGradient>

          <linearGradient id="olive-ridge-light" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#A6B28B" />
            <stop offset="100%" stopColor="#7C8D5C" />
          </linearGradient>

          <linearGradient id="olive-ridge-mid" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#788857" />
            <stop offset="100%" stopColor="#526438" />
          </linearGradient>

          <linearGradient id="olive-ridge-dark" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#485A32" />
            <stop offset="100%" stopColor="#26371E" />
          </linearGradient>

          <linearGradient id="veil-top" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#F6F1E3" stopOpacity="0.95" />
            <stop offset="100%" stopColor="#D9D3BE" stopOpacity="0.55" />
          </linearGradient>
        </defs>

        {/* Cream Canvas Base */}
        <rect width="960" height="440" fill="#F6F1E3" />

        {/* Deep Sculpted Olive Vortex Backdrop */}
        <path
          d="M-40 120 Q240 28 480 60 T1000 130 V430 H-40 Z"
          fill="url(#vortex-bg)"
        />

        {/* Animated Concentric Paper-Cut Swirl Petals inside the center */}
        <g className="siraj-swirl">
          {/* Outer Swirl Ring */}
          <path
            d="M250 225 C250 118 355 72 485 78 C618 84 715 152 712 240 C708 334 606 392 476 388 C344 384 250 326 250 225 Z"
            fill="#4B5D36"
            filter="url(#paper-shadow)"
          />
          {/* Swirl Arc Petal 1 */}
          <path
            d="M295 232 C296 142 385 102 490 108 C595 114 672 174 666 248 C660 326 575 370 474 366 C374 362 294 316 295 232 Z"
            fill="#5E7040"
            filter="url(#paper-shadow)"
          />
          {/* Swirl Arc Petal 2 (Spiral Offset) */}
          <path
            d="M332 230 C338 156 410 122 494 130 C578 138 634 190 626 252 C618 316 544 352 468 346 C392 340 326 298 332 230 Z"
            fill="#4A5C35"
            filter="url(#paper-shadow)"
          />
          {/* Swirl Inner Heart */}
          <path
            d="M366 232 C372 174 428 148 492 154 C556 160 596 202 588 252 C580 302 526 330 468 326 C408 322 360 286 366 232 Z"
            fill="#5B6E3F"
            filter="url(#paper-shadow)"
          />
          {/* Innermost Swirl Shadow Curve */}
          <path
            d="M394 234 C400 192 442 172 488 178 C536 184 562 214 556 248 C550 284 510 304 468 300 C424 296 388 272 394 234 Z"
            fill="#4E6037"
            opacity="0.85"
          />
        </g>

        {/* Warm Ambient Glow in the Heart of the Vortex */}
        <circle cx="465" cy="236" r="145" fill="url(#moon-ambient)" />

        {/* Left & Right Sculpted Paper-Cut Side Ridges */}
        <g filter="url(#paper-shadow-deep)">
          <path
            d="M-30 215 Q115 245 205 320 Q290 385 450 405 L-30 430 Z"
            fill="url(#olive-ridge-dark)"
          />
          <path
            d="M990 190 Q830 245 735 330 Q640 398 480 412 L990 430 Z"
            fill="url(#olive-ridge-dark)"
          />
          <path
            d="M-30 285 Q140 315 265 395 L-30 435 Z"
            fill="#23331B"
          />
          <path
            d="M990 258 Q830 305 715 395 L990 435 Z"
            fill="#23331B"
          />
        </g>

        {/* Top Layered Paper-Cut Olive Canopy Waves (Subtle Drift Animation) */}
        <g className="siraj-wave-reverse" filter="url(#paper-shadow-deep)">
          <path
            d="M-40 162 Q155 150 290 95 Q420 42 565 82 Q715 124 995 162 V-20 H-40 Z"
            fill="url(#olive-ridge-mid)"
          />
        </g>

        <g className="siraj-wave-slow" filter="url(#paper-shadow)">
          <path
            d="M-40 132 Q150 112 295 66 Q435 22 585 66 Q735 110 995 116 V-20 H-40 Z"
            fill="url(#olive-ridge-light)"
          />
        </g>

        {/* Translucent Cream-Sage Mist Veils at the Very Top */}
        <g className="siraj-wave-reverse">
          <path
            d="M-40 105 Q170 72 340 42 Q495 16 665 62 Q820 102 1000 72 V-20 H-40 Z"
            fill="url(#veil-top)"
            opacity="0.72"
          />
        </g>
        <g className="siraj-wave-slow">
          <path
            d="M-40 82 Q210 38 415 26 Q620 14 1000 84 V-20 H-40 Z"
            fill="#F6F1E3"
            opacity="0.88"
          />
        </g>

        {/* Twinkling Peach-Gold Paper-Cut Stars */}
        <g>
          {stars.map((s, idx) => (
            <path
              key={idx}
              d={buildStarPath(s.cx, s.cy, s.r, s.points)}
              fill="url(#star-fill)"
              className="siraj-star"
              style={{
                animationDelay: s.delay,
                animationDuration: s.duration,
              }}
            />
          ))}
        </g>

        {/* Glowing Warm Peach Crescent Moon (Floating Gently) */}
        <g className="siraj-crescent" filter="url(#warm-glow)">
          <path
            d="M442 180 C406 188 386 226 398 262 C410 298 448 314 484 298 C456 296 432 276 426 248 C420 220 428 196 442 180 Z"
            fill="url(#moon-fill)"
          />
        </g>

        {/* Animated "سراج" Calligraphy Inside the Illuminated Vortex Heart */}
        <g className="siraj-title-reveal">
          <text
            x="512"
            y="258"
            textAnchor="middle"
            fill="#FFF7E6"
            filter="url(#warm-glow)"
            style={{
              fontFamily: '"El Messiri", "IBM Plex Sans Arabic", serif',
              fontWeight: 700,
              fontSize: '58px',
              letterSpacing: '0.02em',
            }}
          >
            سراج
          </text>
          <text
            x="512"
            y="286"
            textAnchor="middle"
            fill="#F2BE82"
            style={{
              fontFamily: '"IBM Plex Sans Arabic", sans-serif',
              fontWeight: 600,
              fontSize: '15px',
            }}
          >
            نورٌ لتلاوة القرآن وأحكام التجويد
          </text>
        </g>

        {/* Bottom Sculpted Cream Paper-Cut Edge blending seamlessly into #F6F1E3 */}
        <path
          d="M-20 440 L-20 398 Q95 362 205 426 Q320 390 465 438 Q625 385 785 422 Q880 375 980 368 L980 440 Z"
          fill="#F6F1E3"
        />
      </svg>
    </div>
  )
}
