import { useId } from 'react'

/**
 * Custom geometric emblem for Riko, the TechWorld admin operations assistant.
 */
export function RikoLogo({
  size = 22,
  className,
}: {
  size?: number
  className?: string
}) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '')
  const gradId = `riko-grad-${uid}`

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={gradId} x1="4" y1="3" x2="28" y2="29" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#F5CF7E" />
          <stop offset="55%" stopColor="#E9A319" />
          <stop offset="100%" stopColor="#B87400" />
        </linearGradient>
      </defs>
      <path
        d="M16 2.5L27.5 9.1V22.9L16 29.5L4.5 22.9V9.1L16 2.5Z"
        fill="#15181B"
        stroke={`url(#${gradId})`}
        strokeWidth="1.9"
      />
      <path
        d="M10.5 21.5V10.5H17.1C19.8 10.5 21.5 11.9 21.5 14.3C21.5 16.2 20.4 17.4 18.5 17.9L21.8 21.5H18.4L15.4 18.1H13.3V21.5H10.5ZM13.3 15.7H16.8C18.1 15.7 18.8 15.1 18.8 14.2C18.8 13.3 18.1 12.8 16.8 12.8H13.3V15.7Z"
        fill={`url(#${gradId})`}
      />
      <circle cx="23.5" cy="9.5" r="2.1" fill="#F5CF7E" />
    </svg>
  )
}
