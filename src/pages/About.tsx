import { Link } from 'react-router-dom'
import { ArrowRight } from 'lucide-react'
import { siteImages } from '../data/images'
import { brands, categories } from '../data/products'
import { useDocumentTitle } from '../hooks/useDocumentTitle'
import { assetUrl } from '../lib/format'
import { useStore } from '../store/StoreProvider'
import { Breadcrumbs } from '../components/ui/Breadcrumbs'
import { Button } from '../components/ui/Button'

const PRINCIPLES = [
  {
    code: '01 · Verified India Catalog',
    title: 'Real Indian models and pricing',
    body: 'Laptops and peripherals map to real December 2026 Indian retail and manufacturer listings. Models not officially sold direct (such as Razer Blade 14) are disclosed transparently.',
  },
  {
    code: '02 · Editorial Summaries',
    title: 'Practical specs & honest tradeoffs',
    body: 'Every product page pairs clear technical specifications with editorial takeaways explaining who each device suits, what stands out, and practical tradeoffs.',
  },
  {
    code: '03 · End-to-End Tracking',
    title: 'Accounts, cart, and order tracking',
    body: 'Checkout, customer accounts, community reviews, and the four-stage order tracker synchronize seamlessly with real-time catalog stock.',
  },
]

export function About() {
  useDocumentTitle('About')
  const { products } = useStore()

  return (
    <div className="page">
      <div className="wrap">
        <Breadcrumbs items={[{ label: 'Home', to: '/' }, { label: 'About' }]} />

        <div className="page-head">
          <p className="eyebrow">About TechWorld</p>
          <h1>Clarity before checkout.</h1>
          <p className="lede">
            TechWorld is a technology hardware storefront focused on verified Indian laptop
            configurations, clear component explanations, and effortless ordering.
          </p>
        </div>

        <div className="about-hero">
          <div className="about-columns" style={{ gridTemplateColumns: '1fr', gap: 16 }}>
            <h2>Built to answer real hardware questions calmly.</h2>
            <p className="pdp__description">
              Most electronics stores bury key specs like battery size, panel type, memory
              upgradeability, or GPU power limits beneath marketing banners. TechWorld puts real
              Indian retail configurations, readable comparisons, and honest tradeoffs up front.
            </p>
            <div>
              <Button to="/shop" variant="primary">
                <span>Browse all {products.length} items</span>
                <ArrowRight size={15} aria-hidden="true" />
              </Button>
            </div>
          </div>

          <figure className="story__media" style={{ aspectRatio: '4 / 3' }}>
            <img
              src={assetUrl(siteImages.aboutDesk.src)}
              alt={siteImages.aboutDesk.alt}
              width={800}
              height={600}
            />
          </figure>
        </div>

        <section className="about-metrics-band" aria-labelledby="numbers-title">
          <div className="about-metrics-band__title">
            <h2 id="numbers-title">Catalogue at a glance</h2>
            <p>Verified India catalog audit · Dec 9, 2026</p>
          </div>

          <div className="about-metric">
            <span className="about-metric__num">{products.length}</span>
            <span className="about-metric__label">Products across laptops & desk gear</span>
          </div>

          <div className="about-metric">
            <span className="about-metric__num">{categories.length}</span>
            <span className="about-metric__label">Dedicated hardware categories</span>
          </div>

          <div className="about-metric">
            <span className="about-metric__num">{brands.length}</span>
            <span className="about-metric__label">Represented hardware brands</span>
          </div>
        </section>

        <section aria-labelledby="values-title">
          <h2 id="values-title">How TechWorld works</h2>
          <div className="about-values">
            {PRINCIPLES.map((item) => (
              <article className="about-value" key={item.title}>
                <p className="eyebrow">{item.code}</p>
                <h3>{item.title}</h3>
                <p className="pdp__description" style={{ fontSize: '0.9rem' }}>
                  {item.body}
                </p>
              </article>
            ))}
          </div>
        </section>

        <section className="about-hero" style={{ marginTop: 'clamp(36px, 5vw, 60px)' }}>
          <figure className="story__media" style={{ aspectRatio: '4 / 3' }}>
            <img
              src={assetUrl(siteImages.support.src)}
              alt={siteImages.support.alt}
              width={800}
              height={600}
              loading="lazy"
            />
          </figure>

          <div style={{ display: 'grid', gap: 14 }}>
            <p className="eyebrow">Storefront Standards</p>
            <h2>Fast inventory sync and guided hardware discovery.</h2>
            <p className="pdp__description">
              Orders placed through checkout update catalog inventory immediately and unlock
              four-stage fulfillment tracking on your Account page. Need help choosing? Ask Rioto
              from any page or send our team a note.
            </p>
            <div>
              <Link className="link-underline" to="/contact">
                <span>Contact TechWorld</span>
                <ArrowRight size={14} aria-hidden="true" />
              </Link>
            </div>
          </div>
        </section>
      </div>
    </div>
  )
}
