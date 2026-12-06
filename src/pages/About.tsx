import { Link } from 'react-router-dom'
import { ArrowRight } from 'lucide-react'
import { siteImages } from '../data/images'
import { brands, categories, products } from '../data/products'
import { useDocumentTitle } from '../hooks/useDocumentTitle'
import { Breadcrumbs } from '../components/ui/Breadcrumbs'
import { Button } from '../components/ui/Button'
import { Reveal } from '../components/ui/Reveal'

const principles = [
  {
    title: 'Clear specifications',
    body: 'Every laptop and accessory lists processor, memory, storage, display and weight transparently so hardware can be compared directly.',
  },
  {
    title: 'Focused selection',
    body: 'Each category highlights distinct devices across everyday portability, high-refresh gaming, studio monitors and desk peripherals.',
  },
  {
    title: 'Complete workstation setups',
    body: 'Laptops are paired alongside compatible monitors, keyboards, mice, external storage, cooling pads and USB-C hubs.',
  },
  {
    title: 'Customer-first browsing',
    body: 'Fast filtering, instant search, side-by-side specification views and Quick View previews help visitors decide at their own pace.',
  },
]

export function About() {
  useDocumentTitle('About')

  return (
    <div className="page">
      <div className="wrap">
        <Breadcrumbs items={[{ label: 'Home', to: '/' }, { label: 'About' }]} />
        <div className="page-head">
          <div>
            <p className="eyebrow">About TechWorld</p>
            <h1>Technology Is More Than a Product. It&rsquo;s Possibility.</h1>
          </div>
          <p className="lede">
            TechWorld is a technology retail destination focused on computing hardware, gaming
            machines and the desk accessories that bring a modern workspace together.
          </p>
        </div>

        <div className="about-hero">
          <img
            src={siteImages.about.src}
            alt={siteImages.about.alt}
            width={1600}
            height={1067}
            loading="eager"
            decoding="async"
          />
        </div>

        <div className="about-columns">
          <div>
            <h2>Purposeful hardware, presented clearly.</h2>
            <p>
              Buying technology works best when specifications, form factors and use cases are easy
              to understand. Our catalogue brings together {products.length} products across{' '}
              {categories.length} focused categories and {brands.length} established hardware brands.
            </p>
            <p>
              From ultra-light daily notebooks and RTX-powered gaming machines to 4K USB-C displays,
              mechanical keyboards, portable drives and ergonomic accessories, every listing is
              structured around real workflow needs.
            </p>
            <p>
              Our customer experience emphasizes clarity from discovery through comparison: filter by
              category, brand or budget, preview key specifications in Quick View, or save items to
              your Wishlist while planning your setup.
            </p>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 26 }}>
              <Button to="/shop">
                Explore Our Collection
                <ArrowRight size={16} aria-hidden="true" />
              </Button>
              <Button to="/contact" variant="quiet">
                Contact Us
              </Button>
            </div>
          </div>

          <div>
            <div className="about-values">
              {principles.map((item, index) => (
                <div className="about-value" key={item.title}>
                  <p className="eyebrow mono-num" style={{ marginBottom: 6 }}>
                    {String(index + 1).padStart(2, '0')}
                  </p>
                  <h3>{item.title}</h3>
                  <p>{item.body}</p>
                </div>
              ))}
            </div>
          </div>
        </div>

        <section
          id="philosophy"
          aria-labelledby="philosophy-title"
          style={{
            borderTop: '1px solid var(--line)',
            paddingTop: 'clamp(36px, 5vw, 64px)',
            paddingBottom: 'clamp(40px, 6vw, 80px)',
          }}
        >
          <div className="about-columns" style={{ padding: 0, alignItems: 'start' }}>
            <div>
              <p className="eyebrow">Product &amp; Experience Philosophy</p>
              <h2 id="philosophy-title">Designed around how people work and play.</h2>
              <p>
                Whether you prioritize silent fanless portability for travel, calibrated screen real
                estate for multi-window creative work, or high-refresh frame rates for gaming,
                choosing the right hardware starts with straightforward information.
              </p>
              <p>
                Every category in TechWorld complements the rest: pair an ultraportable laptop with
                a single-cable USB-C monitor, add fast NVMe storage for project files, and refine
                posture with a machined laptop stand and mechanical keyboard.
              </p>
            </div>
            <div className="story__media" style={{ aspectRatio: '4 / 3' }}>
              <img
                src={siteImages.support.src}
                alt={siteImages.support.alt}
                width={1200}
                height={800}
                loading="lazy"
                decoding="async"
              />
            </div>
          </div>
        </section>

        <section
          aria-labelledby="numbers-title"
          style={{
            background: 'var(--ink)',
            color: 'var(--paper)',
            padding: 'clamp(32px, 5vw, 56px)',
            marginBottom: 'clamp(40px, 6vw, 72px)',
          }}
        >
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 24 }}>
            <div>
              <h2 id="numbers-title" className="serif" style={{ fontSize: 'clamp(1.7rem, 3vw, 2.4rem)', fontWeight: 480, maxWidth: '20ch' }}>
                Catalogue at a glance.
              </h2>
            </div>
            <div>
              <p className="mono-num" style={{ fontSize: '2.2rem', fontWeight: 600 }}>{products.length}</p>
              <p style={{ color: 'var(--muted-on-dark)', fontSize: '0.88rem' }}>products across hardware and gear</p>
            </div>
            <div>
              <p className="mono-num" style={{ fontSize: '2.2rem', fontWeight: 600 }}>{categories.length}</p>
              <p style={{ color: 'var(--muted-on-dark)', fontSize: '0.88rem' }}>dedicated product categories</p>
            </div>
            <div>
              <p className="mono-num" style={{ fontSize: '2.2rem', fontWeight: 600 }}>{brands.length}</p>
              <p style={{ color: 'var(--muted-on-dark)', fontSize: '0.88rem' }}>represented hardware brands</p>
            </div>
          </div>
        </section>

        <Reveal>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 20, flexWrap: 'wrap', borderTop: '1px solid var(--line)', paddingTop: 28 }}>
            <p className="lede" style={{ fontSize: '1.05rem', maxWidth: '42ch' }}>
              Have a question about a product specification or setup compatibility?
            </p>
            <Link className="link-underline" to="/contact">
              Open the contact demonstration <ArrowRight size={14} aria-hidden="true" />
            </Link>
          </div>
        </Reveal>
      </div>
    </div>
  )
}
