import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, CheckCircle2, Info, ShieldCheck } from 'lucide-react'
import { siteImages } from '../data/images'
import { categories } from '../data/products'
import { useDocumentTitle } from '../hooks/useDocumentTitle'
import { assetUrl } from '../lib/format'
import { useStore } from '../store/StoreProvider'
import type { Product } from '../types'
import { QuickView } from '../components/shop/QuickView'
import { ProductCard } from '../components/shop/ProductCard'
import { Button } from '../components/ui/Button'
import { SectionHead } from '../components/ui/SectionHead'

type ShowcaseTab = 'budget' | 'ultrabook' | 'gaming' | 'desk'

const TABS: Array<{ id: ShowcaseTab; label: string; to: string }> = [
  { id: 'budget', label: 'Under ₹80,000', to: '/shop?category=laptops&max=80000' },
  { id: 'ultrabook', label: 'Ultrabooks & Coding', to: '/shop?category=laptops' },
  { id: 'gaming', label: 'RTX Gaming & 3D', to: '/shop?category=gaming-laptops' },
  { id: 'desk', label: 'Desktops, Mice & Gadgets', to: '/shop?category=desktops' },
]

const CURATED_SLUGS = [
  'apple-macbook-air-13-m5',
  'apple-macbook-air-13',
  'asus-zenbook-14-oled',
  'dell-xps-13',
  'dell-14-plus',
  'lenovo-loq',
  'asus-rog-zephyrus-g14',
  'msi-thin-15-gaming-laptop',
]

export function Home() {
  useDocumentTitle('Home')
  const { products } = useStore()
  const [quickViewProduct, setQuickViewProduct] = useState<Product | null>(null)
  const [activeTab, setActiveTab] = useState<ShowcaseTab>('budget')

  const laptopCount = useMemo(
    () => products.filter((p) => p.category === 'laptops' || p.category === 'gaming-laptops').length,
    [products],
  )

  const curatedPicks = useMemo(() => {
    const bySlug = new Map(products.map((p) => [p.slug, p]))
    const picked = CURATED_SLUGS.map((slug) => bySlug.get(slug)).filter((p): p is Product => Boolean(p))
    if (picked.length >= 8) return picked.slice(0, 8)
    return products.filter((p) => p.featured).slice(0, 8)
  }, [products])

  const tabProducts = useMemo(() => {
    switch (activeTab) {
      case 'budget':
        return products
          .filter(
            (p) =>
              (p.category === 'laptops' || p.category === 'gaming-laptops') &&
              p.priceStatus !== 'unavailable' &&
              p.price > 0 &&
              p.price <= 80000,
          )
          .slice(0, 4)
      case 'ultrabook':
        return products
          .filter((p) => p.category === 'laptops' && p.price >= 85000 && p.priceStatus === 'verified')
          .slice(0, 4)
      case 'gaming':
        return products
          .filter((p) => p.category === 'gaming-laptops' && p.priceStatus !== 'unavailable')
          .slice(0, 4)
      case 'desk':
        return products
          .filter((p) => ['desktops', 'mice', 'gadgets', 'accessories', 'monitors'].includes(p.category))
          .slice(0, 4)
    }
  }, [products, activeTab])

  const currentTabMeta = TABS.find((t) => t.id === activeTab) ?? TABS[0]

  return (
    <>
      <section className="hero" aria-labelledby="hero-heading">
        <div className="wrap hero__grid">
          <div className="hero__copy">
            <span className="eyebrow">India Hardware Catalog · Verified Specs</span>
            <h1 id="hero-heading" className="hero__title">
              Laptops & gear with verified India specs.
            </h1>
            <p className="lede">
              Explore Indian laptop configurations from Apple, ASUS, Lenovo, Dell, HP, Acer, MSI,
              Samsung, and Microsoft—paired with transparent INR pricing checked December 2026 and
              plain-spoken tradeoffs.
            </p>
            <div className="hero__actions">
              <Button to="/shop" variant="primary">
                <span>Browse full shop</span>
                <ArrowRight size={16} aria-hidden="true" />
              </Button>
              <Button to="/shop?category=laptops" variant="quiet">
                Explore laptops
              </Button>
            </div>

            <dl className="hero__facts" aria-label="Catalog verification snapshot">
              <div>
                <dt>India catalog</dt>
                <dd>{products.length} items</dd>
              </div>
              <div>
                <dt>Laptop models</dt>
                <dd>{laptopCount} verified SKUs</dd>
              </div>
              <div>
                <dt>Retail audit</dt>
                <dd>Dec 9, 2026</dd>
              </div>
            </dl>
          </div>

          <figure className="hero__media">
            <img
              src={assetUrl(siteImages.heroMain.src)}
              alt={siteImages.heroMain.alt}
              width={1280}
              height={840}
              loading="eager"
              fetchPriority="high"
            />
            <figcaption className="hero__caption">
              <span>
                Featured: <strong>Apple MacBook Air 13 (M5, 16GB / 512GB)</strong>
              </span>
              <Link to="/product/apple-macbook-air-13-m5" className="link-underline">
                View SKU
              </Link>
            </figcaption>
          </figure>
        </div>
      </section>

      <section className="band band--tight" aria-labelledby="paths-heading">
        <div className="wrap">
          <SectionHead
            id="paths-heading"
            eyebrow="Direct Categories"
            title="Start with the setup you need"
            action={
              <Link to="/categories" className="link-underline">
                See all {categories.length} categories
              </Link>
            }
          />
          <div className="home-paths">
            <Link to="/shop?category=laptops" className="home-path">
              <span className="home-path__kicker">Everyday & Ultraportables</span>
              <h3>Laptops & Gaming Rigs</h3>
              <p>M4/M5 MacBooks, Zenbook OLED, ThinkPad E14, LOQ, and Zephyrus G14.</p>
            </Link>
            <Link to="/shop?category=desktops" className="home-path">
              <span className="home-path__kicker">Compact & All-in-One PCs</span>
              <h3>Desktops</h3>
              <p>Mac mini M4, iMac 24 4.5K, ThinkCentre neo 50t, Inspiron, and HP AIO 24.</p>
            </Link>
            <Link to="/shop?category=mice" className="home-path">
              <span className="home-path__kicker">Productivity & Esports</span>
              <h3>Precision Mice</h3>
              <p>MX Master 3S, MX Anywhere 3S, Magic Mouse USB-C, G PRO X Superlight 2 & Viper V3.</p>
            </Link>
            <Link to="/shop?category=gadgets" className="home-path">
              <span className="home-path__kicker">Docks, Audio & Desk Tech</span>
              <h3>Accessories & Gadgets</h3>
              <p>Dell WD19S docks, Belkin GaN chargers, Wacom Intuos, Stream Deck & YubiKey 5C.</p>
            </Link>
          </div>
        </div>
      </section>

      <section className="band band--white" aria-labelledby="curated-heading">
        <div className="wrap">
          <SectionHead
            id="curated-heading"
            eyebrow="Verified Lineup"
            title="Notable models in India"
            aside="Each listing displays real retail INR pricing checked on December 9, 2026 alongside model-specific photography."
            action={
              <Link to="/shop" className="link-underline">
                Open complete filterable shop
              </Link>
            }
          />
          <div className="product-grid">
            {curatedPicks.map((product) => (
              <ProductCard
                key={product.id}
                product={product}
                onQuickView={setQuickViewProduct}
              />
            ))}
          </div>
        </div>
      </section>

      <section className="band" aria-labelledby="tabs-heading">
        <div className="wrap">
          <SectionHead
            id="tabs-heading"
            eyebrow="Quick Shortlists"
            title="Filter by workload or budget"
            aside="Pick a track to scan specs and tradeoffs quickly, or ask the Shopkeeper button for guided help."
          />

          <div className="tabs" role="tablist" aria-label="Workload filter">
            {TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                className="tab-btn"
                aria-selected={activeTab === tab.id}
                onClick={() => setActiveTab(tab.id)}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="product-grid">
            {tabProducts.map((product) => (
              <ProductCard
                key={product.id}
                product={product}
                onQuickView={setQuickViewProduct}
              />
            ))}
          </div>

          <div style={{ marginTop: 22 }}>
            <Button to={currentTabMeta.to} variant="quiet">
              <span>See all {currentTabMeta.label.toLowerCase()} in Shop</span>
              <ArrowRight size={15} aria-hidden="true" />
            </Button>
          </div>
        </div>
      </section>

      <section className="band band--white" aria-labelledby="trust-heading">
        <div className="wrap">
          <SectionHead
            id="trust-heading"
            eyebrow="TechWorld Standards"
            title="Verified specs, transparent pricing, built for clarity"
          />
          <div className="trust-grid">
            <article className="trust-card">
              <CheckCircle2 size={20} strokeWidth={1.8} style={{ color: 'var(--brand)' }} aria-hidden="true" />
              <h3>Verified India catalog data</h3>
              <p>
                Every laptop model links to an audited Indian store or manufacturer reference
                checked December 9, 2026. Unavailable models like Razer Blade 14 are disclosed rather
                than given guessed prices.
              </p>
            </article>
            <article className="trust-card">
              <Info size={20} strokeWidth={1.8} style={{ color: 'var(--brand)' }} aria-hidden="true" />
              <h3>Editorial insights &amp; community reviews</h3>
              <p>
                TechWorld product insights summarize verified specifications and practical
                tradeoffs alongside structured reviews and shopper notes.
              </p>
            </article>
            <article className="trust-card">
              <ShieldCheck size={20} strokeWidth={1.8} style={{ color: 'var(--brand)' }} aria-hidden="true" />
              <h3>Account orders &amp; 4-stage tracking</h3>
              <p>
                Persistent carts, customer accounts, and live fulfillment milestones keep every order
                easy to track from Accepted through Delivered.
              </p>
            </article>
          </div>
        </div>
      </section>

      <QuickView product={quickViewProduct} onClose={() => setQuickViewProduct(null)} />
    </>
  )
}
