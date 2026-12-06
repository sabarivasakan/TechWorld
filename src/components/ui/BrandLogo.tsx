import { useId } from 'react'

export function BrandLogo({ className }: { className?: string }) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '')
  const barId = `tw-bar-${uid}`
  const screenId = `tw-screen-${uid}`
  const shadowId = `tw-shadow-${uid}`
  const swooshId = `tw-swoosh-${uid}`
  const tailId = `tw-tail-${uid}`
  const baseId = `tw-base-${uid}`
  const screenClipId = `tw-screen-clip-${uid}`
  const laptopMaskId = `tw-laptop-mask-${uid}`
  const swooshMaskId = `tw-swoosh-mask-${uid}`

  return (
    <svg
      className={className}
      viewBox="0 0 728 432"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={barId} x1="11" y1="247" x2="211" y2="247" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#003BB8" />
          <stop offset="45%" stopColor="#007BFF" />
          <stop offset="100%" stopColor="#4EE2FF" />
        </linearGradient>

        <linearGradient id={screenId} x1="230" y1="220" x2="485" y2="75" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#002370" />
          <stop offset="52%" stopColor="#005CE6" />
          <stop offset="100%" stopColor="#22B8FF" />
        </linearGradient>

        <linearGradient id={shadowId} x1="270" y1="225" x2="505" y2="120" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#00164A" stopOpacity="0.92" />
          <stop offset="65%" stopColor="#002C8A" stopOpacity="0.72" />
          <stop offset="100%" stopColor="#0044B8" stopOpacity="0.45" />
        </linearGradient>

        <linearGradient id={swooshId} x1="265" y1="288" x2="705" y2="40" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#002F8F" />
          <stop offset="42%" stopColor="#0078F8" />
          <stop offset="78%" stopColor="#2AC5FF" />
          <stop offset="100%" stopColor="#005AD6" />
        </linearGradient>

        <linearGradient id={tailId} x1="230" y1="305" x2="295" y2="406" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#002578" />
          <stop offset="55%" stopColor="#0076F2" />
          <stop offset="100%" stopColor="#24C0FF" />
        </linearGradient>

        <linearGradient id={baseId} x1="260" y1="230" x2="450" y2="265" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#003299" />
          <stop offset="100%" stopColor="#00174D" />
        </linearGradient>

        <clipPath id={screenClipId}>
          <path d="M 231 80 L 470 72 C 475 72 478 75 480 80 L 504 166 C 505 171 502 175 497 177 L 270 225 C 264 226 261 223 259 217 L 225 88 C 224 83 226 80 231 80 Z" />
        </clipPath>

        <mask id={laptopMaskId}>
          <rect width="728" height="432" fill="#fff" />
          <path
            d="M 622 92 C 580 144, 514 192, 438 228 C 372 260, 308 274, 264 278 C 338 285, 434 268, 526 218 C 584 186, 632 146, 666 102 Z"
            fill="#000"
            stroke="#000"
            strokeWidth="20"
            strokeLinejoin="round"
          />
          <path
            d="M 206 168 L 245 256"
            stroke="#000"
            strokeWidth="18"
            strokeLinecap="round"
            fill="none"
          />
        </mask>

        <mask id={swooshMaskId}>
          <rect width="728" height="432" fill="#fff" />
          <path
            d="M 218 64 L 481 56 C 490 56 495 62 498 72 L 516 142 L 256 218 Z"
            fill="#000"
          />
          <path
            d="M 608 202 C 626 195, 643 187, 653 182 C 660 179, 664 185, 659 194 L 591 308 C 586 315, 579 318, 569 318 H 532 L 550 282 Z"
            fill="#000"
            stroke="#000"
            strokeWidth="16"
            strokeLinejoin="round"
          />
        </mask>
      </defs>

      <rect x="56" y="206" width="124" height="17" rx="8.5" fill={`url(#${barId})`} />
      <rect x="11" y="237" width="185" height="20" rx="10" fill={`url(#${barId})`} />
      <rect x="71" y="273" width="140" height="20" rx="10" fill={`url(#${barId})`} />

      <path
        d="M 232 299 C 194 328, 184 358, 206 382 C 224 401, 260 408, 301 403 C 254 419, 194 415, 174 385 C 154 355, 178 318, 232 299 Z"
        fill={`url(#${tailId})`}
      />

      <path
        d="M 262 232 L 500 180 L 438 242 L 278 271 Z"
        fill={`url(#${baseId})`}
        mask={`url(#${laptopMaskId})`}
      />

      <g mask={`url(#${laptopMaskId})`}>
        <path
          d="M 219 65 L 478 57 C 488 57 494 62 497 72 L 524 172 C 527 182 522 189 512 192 L 265 244 C 255 246 248 240 245 230 L 208 79 C 206 70 210 65 219 65 Z"
          fill="currentColor"
        />
        <g clipPath={`url(#${screenClipId})`}>
          <rect x="220" y="68" width="290" height="165" fill={`url(#${screenId})`} />
          <path
            d="M 255 228 C 325 160, 415 118, 498 112 L 512 182 L 262 234 Z"
            fill={`url(#${shadowId})`}
          />
        </g>
      </g>

      <path
        d="M 426 52 C 528 8, 668 -2, 706 38 C 736 70, 686 142, 576 206 C 480 264, 366 286, 264 278 C 350 266, 456 220, 538 154 C 618 92, 658 50, 628 31 C 596 11, 512 22, 426 52 Z"
        fill={`url(#${swooshId})`}
        mask={`url(#${swooshMaskId})`}
      />

      <path
        d="M 122 152 H 206 C 214 152, 220 156, 223 165 L 264 297 H 565 C 571 297, 575 294, 579 288 L 622 212 C 618 206, 610 202, 608 201 C 626 196, 642 187, 653 182 C 660 179, 664 185, 659 194 L 592 306 C 587 314, 580 318, 569 318 H 272 L 281 341 H 536 C 543 341, 548 345, 548 351 C 548 357, 543 361, 536 361 H 272 C 264 361, 259 356, 256 347 L 202 175 H 122 C 114 175, 109 170, 109 163.5 C 109 157, 114 152, 122 152 Z"
        fill="currentColor"
      />
      <circle cx="353.5" cy="393" r="26" fill="currentColor" />
      <circle cx="492" cy="393" r="26" fill="currentColor" />
    </svg>
  )
}
