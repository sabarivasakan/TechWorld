import { useEffect, type ReactNode } from 'react'
import { ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react'
import { useCarousel } from '../../hooks/useCarousel'

export function Carousel({
  label,
  items,
}: {
  label: string
  items: ReactNode[]
}) {
  const {
    viewportRef,
    page,
    pages,
    translateX,
    isDragging,
    isAutoplayPaused,
    next,
    prev,
    goTo,
    pause,
    resume,
    toggleAutoplay,
    reducedMotion,
    dragHandlers,
  } = useCarousel({
    count: items.length,
  })

  useEffect(() => {
    const viewport = viewportRef.current
    if (!viewport) return

    const preloadSlides = () => {
      viewport.querySelectorAll<HTMLImageElement>('img[loading="lazy"]').forEach((img) => {
        img.loading = 'eager'
      })
    }

    if (typeof IntersectionObserver === 'undefined') {
      preloadSlides()
      return
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          preloadSlides()
          observer.disconnect()
        }
      },
      { rootMargin: '300px 0px' },
    )
    observer.observe(viewport)
    return () => observer.disconnect()
  }, [viewportRef, items.length])

  return (
    <div
      className="carousel"
      role="region"
      aria-roledescription="carousel"
      aria-label={label}
      onMouseEnter={pause}
      onMouseLeave={resume}
      onFocus={pause}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node)) resume()
      }}
      onKeyDown={(event) => {
        if (event.key === 'ArrowRight') {
          event.preventDefault()
          next()
        } else if (event.key === 'ArrowLeft') {
          event.preventDefault()
          prev()
        }
      }}
    >
      <div
        className="carousel__viewport"
        ref={viewportRef}
        {...dragHandlers}
      >
        <div
          className="carousel__track"
          style={
            reducedMotion
              ? undefined
              : {
                  transform: `translate3d(${translateX}px, 0, 0)`,
                  transition: isDragging
                    ? 'none'
                    : 'transform 420ms var(--ease-out)',
                }
          }
        >
          {items.map((item, index) => (
            <div
              className="carousel__item"
              key={index}
              role="group"
              aria-roledescription="slide"
              aria-label={`${index + 1} of ${items.length}`}
            >
              {item}
            </div>
          ))}
        </div>
      </div>
      <div className="carousel__controls">
        <div className="carousel__dots">
          {Array.from({ length: pages }, (_, index) => (
            <button
              key={index}
              type="button"
              className="carousel__dot"
              aria-label={`Go to slide ${index + 1} of ${pages}`}
              aria-current={page === index ? 'true' : undefined}
              onClick={() => goTo(index)}
            />
          ))}
        </div>
        <div className="carousel__arrows">
          {pages > 1 && !reducedMotion ? (
            <button
              type="button"
              className="carousel__arrow"
              onClick={toggleAutoplay}
              aria-label={isAutoplayPaused ? `Play ${label} carousel` : `Pause ${label} carousel`}
              aria-pressed={isAutoplayPaused}
            >
              {isAutoplayPaused ? <Play size={16} aria-hidden="true" /> : <Pause size={16} aria-hidden="true" />}
            </button>
          ) : null}
          <button type="button" className="carousel__arrow" onClick={prev} aria-label={`Previous ${label}`}>
            <ChevronLeft size={18} aria-hidden="true" />
          </button>
          <button type="button" className="carousel__arrow" onClick={next} aria-label={`Next ${label}`}>
            <ChevronRight size={18} aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  )
}
