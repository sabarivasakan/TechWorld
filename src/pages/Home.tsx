import { useMemo, useState, type CSSProperties } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowRight,
  ArrowUpRight,
  Compass,
  Headphones,
  Layers,
  ShieldCheck,
  ShoppingBag,
} from 'lucide-react'
import {
  brands,
  categories,
  categoryCount,
  products,
} from '../data/products'
import { promoImages, siteImages } from '../data/images'
import { formatPrice } from '../lib/format'
import { useStore } from '../store/StoreProvider'
import { Button } from '../components/ui/Button'
import { SectionHead } from '../components/ui/SectionHead'
import { Reveal } from '../components/ui/Reveal'
import { Newsletter } from '../components/ui/Newsletter'
import { ProductCard, ProductImage } from '../components/shop/ProductCard'
import { Carousel } from '../components/shop/Carousel'
import { QuickView } from '../components/shop/QuickView'
import type { Product } from '../types'

const featuredLaptops = products.filter(
  (product) => product.featured && ['laptops', 'gaming-laptops'].includes(product.category),
)
const gamingMachines = products.filter((product) => product.category === 'gaming-laptops')
const essentialAccessories = products.filter((product) =>
  ['monitors', 'keyboards', 'mice', 'headphones', 'storage', 'accessories'].includes(product.category),
)
const catalogueHighlights = products.filter((product) => product.featured)

const bestCollections = [
  {
    id: 'laptops',
    label: 'Laptops',
    items: products.filter((product) => product.category === 'laptops' && product.featured),
  },
  {
    id: 'gaming',
    label: 'Gaming Machines',
    items: products.filter((product) => product.category === 'gaming-laptops'),
  },
  {
    id: 'productivity',
    label: 'Productivity Accessories',
    items: products.filter((product) =>
      ['keyboards', 'mice', 'headphones'].includes(product.category),
    ).slice(0, 4),
  },
  {
    id: 'workstation',
    label: 'Workstation Essentials',
    items: products.filter((product) =>
      ['monitors', 'accessories', 'storage'].includes(product.category),
    ).slice(0, 4),
  },
] as const

type CollectionKey = (typeof bestCollections)[number]['id']

const mosaicOrder = [
  'gaming-laptops',
  'laptops',
  'monitors',
  'keyboards',
  'mice',
  'headphones',
  'storage',
  'accessories',
]
const mosaicClasses: Record<string, string> = {
  'gaming-laptops': 'cat-card--wide',
  laptops: 'cat-card--tall',
}

const trust = [
  {
    icon: ShieldCheck,
    title: 'Quality Products',
    body: 'Each device is presented with clear hardware specifications across computing, gaming and peripherals.',
  },
  {
    icon: Layers,
    title: 'Secure Shopping',
    body: 'Clean client-side cart and wishlist storage keeps your selection organized on your device.',
  },
  {
    icon: Headphones,
    title: 'Reliable Support',
    body: 'Direct enquiry routing and clear product comparisons help match hardware to your workflow.',
  },
  {
    icon: Compass,
    title: 'Easy Shopping Experience',
    body: 'Fast category filtering, instant search and Quick View previews let you compare without friction.',
  },
]

export function Home() {
  const [quickView, setQuickView] = useState<Product | null>(null)
  const [activeCollection, setActiveCollection] = useState<CollectionKey>('laptops')
  const { addToCart } = useStore()

  const activeGroup = useMemo(
    () => bestCollections.find((group) => group.id === activeCollection) ?? bestCollections[0],
    [activeCollection],
  )

  return (
    <>
      <section className="hero" aria-labelledby="hero-title">
        <div className="wrap hero__grid">
          <div className="hero__copy">
            <p className="eyebrow hero-anim" style={{ '--d': '40ms' } as CSSProperties}>
              Welcome to TechWorld
            </p>
            <h1 id="hero-title" className="hero-anim" style={{ '--d': '110ms' } as CSSProperties}>
              Discover Technology. Experience What&rsquo;s Next.
            </h1>
            <p className="hero__lede hero-anim" style={{ '--d': '210ms' } as CSSProperties}>
              From thin-and-light laptops and high-refresh gaming machines to precision monitors and
              everyday desk tools.
            </p>
            <div className="hero__actions hero-anim" style={{ '--d': '300ms' } as CSSProperties}>
              <Button to="/shop">
                Explore Our Products
                <ArrowRight size={16} aria-hidden="true" />
              </Button>
              <Button to="/about" variant="quiet">
                Discover TechWorld
              </Button>
            </div>
          </div>
          <div className="hero__media">
            <img
              src={siteImages.hero.src}
              alt={siteImages.hero.alt}
              fetchPriority="high"
              width={1600}
              height={1200}
            />
          </div>
          <dl className="hero__facts">
            <div className="hero__fact">
              <dt>curated products</dt>
              <dd>{products.length}</dd>
            </div>
            <div className="hero__fact">
              <dt>product categories</dt>
              <dd>{categories.length}</dd>
            </div>
            <div className="hero__fact">
              <dt>featured brands</dt>
              <dd>{brands.length}</dd>
            </div>
          </dl>
        </div>
      </section>

      <section className="section" aria-labelledby="categories-title">
        <div className="wrap">
          <Reveal>
            <SectionHead
              id="categories-title"
              eyebrow="Categories"
              title="Start with the hardware you need"
              aside="Eight focused categories covering everyday ultrabooks, gaming machines, displays and workstation accessories."
              action={
                <Link className="link-underline" to="/categories">
                  All categories <ArrowRight size={14} aria-hidden="true" />
                </Link>
              }
            />
          </Reveal>
          <Reveal delay={60}>
            <div className="cat-mosaic">
              {mosaicOrder.map((id) => {
                const category = categories.find((item) => item.id === id)
                if (!category) return null
                const cardClass = `cat-card ${mosaicClasses[category.id] ?? 'cat-card--small'}`
                return (
                  <Link
                    key={category.id}
                    className={cardClass}
                    to={`/shop?category=${category.id}`}
                  >
                    <img
                      src={category.image.src}
                      alt={category.image.alt}
                      width={900}
                      height={675}
                      loading="lazy"
                      decoding="async"
                    />
                    <span className="cat-card__overlay">
                      <span>
                        <span className="cat-card__name">{category.name}</span>
                        <span className="cat-card__desc">{category.description}</span>
                        <span className="cat-card__count">
                          {categoryCount(category.id)} products · Explore category
                        </span>
                      </span>
                      <span className="cat-card__go" aria-hidden="true">
                        <ArrowUpRight size={17} />
                      </span>
                    </span>
                  </Link>
                )
              })}
            </div>
          </Reveal>
        </div>
      </section>

      <section className="section section--dark showcase" aria-labelledby="featured-title">
        <div className="wrap">
          <Reveal>
            <SectionHead
              id="featured-title"
              eyebrow="Featured Laptops"
              title="Performance machines ready for the desk or road"
              aside="Browse selected ultrabooks and workstation notebooks with specs, pricing and quick preview."
              action={
                <Link className="link-underline" to="/shop?category=laptops,gaming-laptops">
                  All laptops <ArrowRight size={14} aria-hidden="true" />
                </Link>
              }
            />
          </Reveal>
          <Carousel
            label="Featured laptops"
            items={featuredLaptops.map((product) => (
              <ProductCard
                key={product.id}
                product={product}
                onQuickView={setQuickView}
                showSummary
              />
            ))}
          />
        </div>
      </section>

      <section className="section" aria-labelledby="productivity-title">
        <div className="wrap">
          <Reveal>
            <div className="promo promo--light">
              <div className="promo__copy">
                <p className="eyebrow">Workstation Focus</p>
                <h2 id="productivity-title" className="serif">
                  Power Your Productivity.
                </h2>
                <p>
                  Thin-and-light laptops with low-noise thermals, crisp high-resolution panels and
                  all-day battery life for focused work anywhere.
                </p>
                <div className="promo__actions">
                  <Button to="/shop?category=laptops" variant="primary">
                    Explore productivity laptops
                    <ArrowRight size={16} aria-hidden="true" />
                  </Button>
                </div>
              </div>
              <div className="promo__media">
                <img
                  src={promoImages.productivity.src}
                  alt={promoImages.productivity.alt}
                  width={1400}
                  height={933}
                  loading="lazy"
                  decoding="async"
                />
              </div>
            </div>
          </Reveal>
        </div>
      </section>

      <section className="section" aria-labelledby="best-of-title" style={{ background: 'var(--paper-raised)' }}>
        <div className="wrap">
          <Reveal>
            <SectionHead
              id="best-of-title"
              eyebrow="Featured collections"
              title="Find the right setup for your day"
              aside="Explore a focused selection across four hardware groups."
              action={
                <Link className="link-underline" to="/shop">
                  View all products <ArrowRight size={14} aria-hidden="true" />
                </Link>
              }
            />
          </Reveal>

          <div className="collection-tabs" role="tablist" aria-label="Featured product collections">
            {bestCollections.map((group) => (
              <button
                key={group.id}
                type="button"
                role="tab"
                aria-selected={activeCollection === group.id}
                className="collection-tab"
                onClick={() => setActiveCollection(group.id)}
              >
                {group.label}
              </button>
            ))}
          </div>

          <div className="acc-grid" role="tabpanel" aria-label={activeGroup.label}>
            {activeGroup.items.map((product) => (
              <ProductCard
                key={product.id}
                product={product}
                onQuickView={setQuickView}
              />
            ))}
          </div>
        </div>
      </section>

      <section className="section" aria-labelledby="setup-title">
        <div className="wrap">
          <Reveal>
            <div className="promo">
              <div className="promo__copy">
                <p className="eyebrow" style={{ color: 'rgba(21, 24, 27, 0.78)' }}>
                  Desk Architecture
                </p>
                <h2 id="setup-title" className="serif">
                  Build Your Ultimate Setup.
                </h2>
                <p>
                  Combine calibrated 4K and ultrawide monitors with tactile mechanical keyboards
                  and ergonomic mice tailored for daily comfort.
                </p>
                <div className="promo__actions">
                  <Button to="/shop?category=monitors,keyboards,mice" variant="primary">
                    Shop desk essentials
                    <ArrowRight size={16} aria-hidden="true" />
                  </Button>
                </div>
                <Link className="link-underline" to="/shop?category=accessories">
                  Hubs, stands and cooling <ArrowUpRight size={14} aria-hidden="true" />
                </Link>
              </div>
              <div className="promo__media">
                <img
                  src={promoImages.setup.src}
                  alt={promoImages.setup.alt}
                  width={1400}
                  height={933}
                  loading="lazy"
                  decoding="async"
                />
              </div>
            </div>
          </Reveal>
        </div>
      </section>

      <section className="gaming" aria-labelledby="gaming-title">
        <div className="gaming__grid">
          <div className="gaming__media">
            <img
              src={promoImages.gaming.src}
              alt={promoImages.gaming.alt}
              width={1400}
              height={933}
              loading="lazy"
              decoding="async"
            />
            <div className="gaming__overlay">
              <p className="eyebrow" style={{ color: 'var(--accent)' }}>
                Gaming Technology
              </p>
              <h2 id="gaming-title">Gaming Without Limits.</h2>
              <p>
                High-refresh 144Hz to 165Hz panels and RTX series graphics built for smooth play
                and creative rendering alike.
              </p>
              <div style={{ marginTop: 20 }}>
                <Button to="/shop?category=gaming-laptops" variant="light">
                  Shop gaming laptops
                  <ArrowRight size={16} aria-hidden="true" />
                </Button>
              </div>
            </div>
          </div>
          <div className="gaming__list">
            <p className="eyebrow" style={{ color: 'var(--muted-on-dark)', marginBottom: 8 }}>
              Gaming Lineup
            </p>
            {gamingMachines.map((product) => (
              <div className="gaming__row" key={product.id}>
                <Link to={`/product/${product.slug}`} tabIndex={-1} aria-hidden="true">
                  <ProductImage src={product.images[0].src} alt="" width={136} height={104} />
                </Link>
                <div>
                  <p className="gaming__row-name">
                    <Link to={`/product/${product.slug}`}>{product.name}</Link>
                  </p>
                  <p className="gaming__row-price">
                    {formatPrice(product.price)} · {product.specs[1]?.value ?? product.brand}
                  </p>
                </div>
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => addToCart(product.id)}
                  aria-label={`Add ${product.name} to cart`}
                  disabled={product.stock === 'out-of-stock'}
                >
                  <ShoppingBag size={17} strokeWidth={1.6} aria-hidden="true" />
                </button>
              </div>
            ))}
            <Link className="link-underline" to="/shop?category=gaming-laptops" style={{ marginTop: 18, color: 'var(--paper)' }}>
              All gaming laptops <ArrowRight size={14} aria-hidden="true" />
            </Link>
          </div>
        </div>
        <div className="wrap gaming__carousel-wrap">
          <Carousel
            label="Gaming technology"
            items={gamingMachines.map((product) => (
              <ProductCard
                key={product.id}
                product={product}
                onQuickView={setQuickView}
                showSummary
              />
            ))}
          />
        </div>
      </section>

      <section className="section" aria-labelledby="best-title">
        <div className="wrap">
          <Reveal>
            <SectionHead
              id="best-title"
              eyebrow="Featured technology"
              title="A few places to start"
              aside="Selected products from across the TechWorld catalogue."
              action={
                <Link className="link-underline" to="/shop">
                  View all products <ArrowRight size={14} aria-hidden="true" />
                </Link>
              }
            />
          </Reveal>
          <div className="best-list">
            {catalogueHighlights.map((product) => (
              <div className="best-row" key={product.id}>
                <Link to={`/product/${product.slug}`} tabIndex={-1} aria-hidden="true">
                  <ProductImage
                    className="best-row__thumb"
                    src={product.images[0].src}
                    alt=""
                    width={208}
                    height={156}
                  />
                </Link>
                <div className="best-row__body">
                  <p className="best-row__brand">{product.brand}</p>
                  <p className="best-row__name">
                    <Link to={`/product/${product.slug}`}>{product.name}</Link>
                  </p>
                  <p className="best-row__summary">{product.summary}</p>
                </div>
                <div className="best-row__price">
                  <span className="price__now">{formatPrice(product.price)}</span>
                </div>
                <div className="best-row__actions">
                  <Link className="card-link" to={`/product/${product.slug}`}>
                    View
                  </Link>
                  <Button
                    variant="quiet"
                    size="sm"
                    onClick={() => addToCart(product.id)}
                    disabled={product.stock === 'out-of-stock'}
                    aria-label={`Add ${product.name} to cart`}
                  >
                    <ShoppingBag size={14} aria-hidden="true" />
                    Add
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="section" aria-labelledby="accessories-showcase-title" style={{ background: 'var(--paper-raised)' }}>
        <div className="wrap">
          <Reveal>
            <SectionHead
              id="accessories-showcase-title"
              eyebrow="Essential Accessories"
              title="Complete your workstation"
              aside="Mechanical keyboards, precision mice, external drives, cooling pads and USB-C hubs built to travel and perform."
              action={
                <Link className="link-underline" to="/shop?category=monitors,keyboards,mice,headphones,storage,accessories">
                  All accessories <ArrowRight size={14} aria-hidden="true" />
                </Link>
              }
            />
          </Reveal>
          <Carousel
            label="Essential accessories"
            items={essentialAccessories.map((product) => (
              <ProductCard
                key={product.id}
                product={product}
                onQuickView={setQuickView}
                showSummary
              />
            ))}
          />
        </div>
      </section>

      <section className="section" aria-labelledby="everyday-title">
        <div className="wrap">
          <Reveal>
            <div className="promo promo--everyday">
              <div className="promo__media">
                <img
                  src={promoImages.everyday.src}
                  alt={promoImages.everyday.alt}
                  width={1400}
                  height={933}
                  loading="lazy"
                  decoding="async"
                />
              </div>
              <div className="promo__copy">
                <p className="eyebrow">Mobile Setup</p>
                <h2 id="everyday-title" className="serif">
                  Upgrade Your Everyday.
                </h2>
                <p>
                  Portable SSDs, noise-cancelling headphones, multiport hubs and commuter packs
                  built for reliable work on the move.
                </p>
                <div className="promo__actions">
                  <Button to="/shop?category=accessories,storage,headphones" variant="primary">
                    Explore everyday gear
                    <ArrowRight size={16} aria-hidden="true" />
                  </Button>
                </div>
              </div>
            </div>
          </Reveal>
        </div>
      </section>

      <section className="section" aria-labelledby="story-title">
        <div className="wrap">
          <Reveal className="story">
            <div>
              <p className="eyebrow">Brand Story</p>
              <h2 id="story-title" className="story__statement serif">
                Technology Is More Than a Product. It&rsquo;s Possibility.
              </h2>
              <p>
                TechWorld brings together everyday laptops, high-refresh gaming hardware and desk
                accessories in one clear shopping experience. Every specification sheet is
                presented transparently so you can compare processors, displays, memory and
                connectivity without guesswork.
              </p>
              <p>
                Whether you are assembling a focused workstation, equipping a creative setup or
                upgrading portable peripherals, our goal is straightforward selection backed by
                thoughtful presentation.
              </p>
              <div className="story__actions">
                <Button to="/shop" variant="quiet">
                  Explore Our Collection
                  <ArrowRight size={16} aria-hidden="true" />
                </Button>
              </div>
            </div>
            <div className="story__media">
              <img
                src={siteImages.story.src}
                alt={siteImages.story.alt}
                width={1400}
                height={933}
                loading="lazy"
                decoding="async"
              />
            </div>
          </Reveal>
        </div>
      </section>

      <section className="section" aria-labelledby="trust-title" style={{ paddingTop: 0, borderTop: 0 }}>
        <div className="wrap">
          <h2 id="trust-title" className="visually-hidden">
            Why choose TechWorld
          </h2>
          <div className="trust-grid">
            {trust.map(({ icon: Icon, title, body }) => (
              <div className="trust-item" key={title}>
                <Icon size={22} strokeWidth={1.4} aria-hidden="true" />
                <h3>{title}</h3>
                <p>{body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="newsletter-band" aria-labelledby="newsletter-title">
        <div className="wrap newsletter-band__grid">
          <div>
            <p className="eyebrow" style={{ color: 'var(--accent)' }}>
              Newsletter
            </p>
            <h2 id="newsletter-title">Stay Ahead of Technology.</h2>
            <p>
              Receive updates on new hardware releases, desk setup guides and curated product
              highlights from TechWorld.
            </p>
          </div>
          <Newsletter />
        </div>
      </section>

      <QuickView product={quickView} onClose={() => setQuickView(null)} />
    </>
  )
}
