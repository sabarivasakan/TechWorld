import { assetUrl } from '../../lib/format'

/**
 * Riko avatar rendered from the locally stored 3D chatbot portrait.
 */
export function RikoLogo({
  size = 22,
  className,
}: {
  size?: number
  className?: string
}) {
  return (
    <img
      src={assetUrl('/media/riko-avatar.png')}
      alt=""
      width={size}
      height={size}
      className={className}
      aria-hidden="true"
      style={{
        width: size,
        height: size,
        objectFit: 'contain',
        display: 'block',
        flexShrink: 0,
      }}
    />
  )
}
