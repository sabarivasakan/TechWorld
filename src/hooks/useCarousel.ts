import { useCallback, useEffect, useRef, useState } from 'react'

type Options = { count: number; delay?: number }

export function useCarousel({ count, delay = 5500 }: Options) {
  const viewportRef = useRef<HTMLDivElement | null>(null)
  const [page, setPage] = useState(0)
  const [pages, setPages] = useState(1)
  const [visible, setVisible] = useState(3)
  const [stepPx, setStepPx] = useState(0)
  const [paused, setPaused] = useState(false)
  const [userPaused, setUserPaused] = useState(false)
  const [reducedMotion, setReducedMotion] = useState(false)
  const interactedRef = useRef(false)
  const dragRef = useRef<{ active: boolean; startX: number; deltaX: number }>({
    active: false,
    startX: 0,
    deltaX: 0,
  })
  const [dragOffset, setDragOffset] = useState(0)

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return
    const media = window.matchMedia('(prefers-reduced-motion: reduce)')
    const update = () => setReducedMotion(media.matches)
    update()
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [])

  const measure = useCallback(() => {
    const viewport = viewportRef.current
    if (!viewport) return
    const track = viewport.firstElementChild as HTMLElement | null
    const firstItem = track?.firstElementChild as HTMLElement | null
    if (!track || !firstItem) return
    const gap = Number.parseFloat(getComputedStyle(track).columnGap || '0') || 0
    const itemWidth = firstItem.getBoundingClientRect().width
    const step = Math.max(1, itemWidth + gap)
    const nextVisible = Math.max(1, Math.floor((viewport.clientWidth + gap + 2) / step))
    const nextPages = Math.max(1, count - nextVisible + 1)
    setStepPx(step)
    setVisible(nextVisible)
    setPages(nextPages)
    setPage((current) => Math.min(nextPages - 1, Math.max(0, current)))
  }, [count])

  useEffect(() => {
    const viewport = viewportRef.current
    if (!viewport) return
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() => measure())
    observer.observe(viewport)
    return () => observer.disconnect()
  }, [measure])

  const goTo = useCallback(
    (target: number) => {
      const clamped = Math.min(pages - 1, Math.max(0, target))
      setPage(clamped)
    },
    [pages],
  )

  const stop = useCallback(() => {
    interactedRef.current = true
    setPaused(true)
  }, [])

  const next = useCallback(() => {
    stop()
    setPage((current) => (current >= pages - 1 ? 0 : current + 1))
  }, [pages, stop])

  const prev = useCallback(() => {
    stop()
    setPage((current) => (current <= 0 ? pages - 1 : current - 1))
  }, [pages, stop])

  const pause = useCallback(() => setPaused(true), [])

  const resume = useCallback(() => {
    if (!interactedRef.current && !userPaused) setPaused(false)
  }, [userPaused])

  const toggleAutoplay = useCallback(() => {
    setUserPaused((wasPaused) => {
      const nextPaused = !wasPaused
      interactedRef.current = nextPaused
      setPaused(nextPaused)
      return nextPaused
    })
  }, [])

  useEffect(() => {
    const onVisibility = () => {
      if (document.hidden) setPaused(true)
      else if (!interactedRef.current && !userPaused) setPaused(false)
    }
    document.addEventListener('visibilitychange', onVisibility)
    return () => document.removeEventListener('visibilitychange', onVisibility)
  }, [userPaused])

  useEffect(() => {
    if (paused || userPaused || reducedMotion || pages <= 1) return
    const interval = window.setInterval(() => {
      if (document.hidden) return
      setPage((current) => (current >= pages - 1 ? 0 : current + 1))
    }, delay)
    return () => window.clearInterval(interval)
  }, [delay, pages, paused, reducedMotion, userPaused])

  const onPointerDown = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return
    const target = event.target as HTMLElement | null
    if (target?.closest('a, button, input, select, textarea')) return
    dragRef.current = { active: true, startX: event.clientX, deltaX: 0 }
    stop()
  }, [stop])

  const onPointerMove = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current.active) return
    const delta = event.clientX - dragRef.current.startX
    dragRef.current.deltaX = delta
    setDragOffset(delta)
  }, [])

  const endDrag = useCallback(() => {
    if (!dragRef.current.active) return
    const delta = dragRef.current.deltaX
    dragRef.current.active = false
    setDragOffset(0)
    if (Math.abs(delta) > 48) {
      if (delta < 0) next()
      else prev()
    }
  }, [next, prev])

  const translateX = -(page * stepPx) + dragOffset

  return {
    viewportRef,
    page,
    pages,
    visible,
    translateX,
    isDragging: dragOffset !== 0,
    isAutoplayPaused: paused || userPaused || reducedMotion,
    next,
    prev,
    goTo,
    pause,
    resume,
    toggleAutoplay,
    reducedMotion,
    dragHandlers: {
      onPointerDown,
      onPointerMove,
      onPointerUp: endDrag,
      onPointerCancel: endDrag,
    },
  }
}
