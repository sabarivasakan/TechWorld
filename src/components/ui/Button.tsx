import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { cx } from '../../lib/format'

type Variant = 'primary' | 'quiet' | 'accent' | 'light'
type Size = 'md' | 'sm'

type CommonProps = {
  variant?: Variant
  size?: Size
  block?: boolean
  className?: string
  children: ReactNode
}

type ButtonProps = CommonProps &
  Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children' | 'className'> & {
    to?: undefined
    href?: undefined
  }

type LinkProps = CommonProps & {
  to: string
  href?: undefined
}

type AnchorProps = CommonProps & {
  href: string
  to?: undefined
  target?: string
  rel?: string
}

export function Button(props: ButtonProps | LinkProps | AnchorProps) {
  const { variant = 'primary', size = 'md', block, className, children } = props
  const classes = cx(
    'btn',
    `btn--${variant}`,
    size === 'sm' && 'btn--sm',
    block && 'btn--block',
    className,
  )

  if ('to' in props && props.to) {
    return (
      <Link className={classes} to={props.to}>
        {children}
      </Link>
    )
  }

  if ('href' in props && props.href) {
    return (
      <a className={classes} href={props.href} target={props.target} rel={props.rel}>
        {children}
      </a>
    )
  }

  const {
    variant: _variant,
    size: _size,
    block: _block,
    className: _className,
    children: _children,
    ...rest
  } = props as ButtonProps
  return (
    <button className={classes} {...rest}>
      {children}
    </button>
  )
}
