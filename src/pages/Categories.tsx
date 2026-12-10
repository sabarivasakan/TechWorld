import { Link } from 'react-router-dom'
import { ArrowUpRight } from 'lucide-react'
import { categories, categoryCount } from '../data/products'
import { useDocumentTitle } from '../hooks/useDocumentTitle'
import { assetUrl } from '../lib/format'
import { Breadcrumbs } from '../components/ui/Breadcrumbs'
import { Button } from '../components/ui/Button'

const order = [
  'laptops',
  'gaming-laptops',
  'desktops',
  'monitors',
  'keyboards',
  'mice',
  'headphones',
  'storage',
  'accessories',
  'gadgets',
]

export function Categories() {
  useDocumentTitle('Categories')

  return (
    <div className="page">
      <div className="wrap">
        <Breadcrumbs items={[{ label: 'Home', to: '/' }, { label: 'Categories' }]} />
        <div className="page-head">
          <div>
            <p className="eyebrow">Categories</p>
            <h1>Ten ways into the catalogue.</h1>
          </div>
          <p className="lede">
            Browse hardware across laptops, desktops, gaming equipment, mice, laptop accessories,
            displays and technical gadgets. Select any group to open the filtered catalogue.
          </p>
        </div>

        <div className="cat-index">
          {order.map((id, index) => {
            const category = categories.find((item) => item.id === id)
            if (!category) return null
            return (
              <Link
                key={category.id}
                className={`cat-card cat-card--directory ${index === 0 ? 'cat-card--feature' : ''}`}
                to={`/shop?category=${category.id}`}
              >
                <img
                  src={assetUrl(category.image.src)}
                  alt={category.image.alt}
                  width={900}
                  height={675}
                  loading={index < 4 ? 'eager' : 'lazy'}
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

        <div style={{ marginTop: 'clamp(40px, 6vw, 72px)', display: 'flex', gap: 20, flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', borderTop: '1px solid var(--line)', paddingTop: 28 }}>
          <div>
            <h2 style={{ fontSize: 'clamp(1.6rem, 2.6vw, 2.1rem)' }}>Not sure where to start?</h2>
            <p className="lede" style={{ marginTop: 8, fontSize: '0.98rem' }}>
              Explore the complete TechWorld catalogue or reach out via our contact form.
            </p>
          </div>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <Button to="/contact" variant="quiet">
              Contact TechWorld
            </Button>
            <Button to="/shop">Explore our products</Button>
          </div>
        </div>
      </div>
    </div>
  )
}
