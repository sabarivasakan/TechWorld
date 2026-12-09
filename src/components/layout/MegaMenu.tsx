import { Link } from 'react-router-dom'
import { ArrowRight } from 'lucide-react'
import { categoryCount, products } from '../../data/products'
import { formatPrice } from '../../lib/format'
import { ProductImage } from '../shop/ProductCard'

export type MegaKind = 'shop' | 'laptops' | 'accessories'

type Column = {
  title: string
  links: Array<{ label: string; to: string; count?: number }>
}

function columnsFor(kind: MegaKind): Column[] {
  const count = (id: string) => categoryCount(id)

  if (kind === 'laptops') {
    return [
      {
        title: 'By category',
        links: [
          { label: 'Laptops', to: '/shop?category=laptops', count: count('laptops') },
          { label: 'Gaming Laptops', to: '/shop?category=gaming-laptops', count: count('gaming-laptops') },
          { label: 'Newest releases', to: '/shop?category=laptops,gaming-laptops&sort=newest' },
          { label: 'All laptops', to: '/shop?category=laptops,gaming-laptops' },
        ],
      },
      {
        title: 'By brand',
        links: [
          { label: 'Apple', to: '/shop?category=laptops&brand=Apple' },
          { label: 'Dell', to: '/shop?category=laptops&brand=Dell' },
          { label: 'Lenovo', to: '/shop?category=laptops,gaming-laptops&brand=Lenovo' },
          { label: 'ASUS', to: '/shop?category=laptops,gaming-laptops&brand=ASUS' },
          { label: 'HP', to: '/shop?category=laptops,gaming-laptops&brand=HP' },
          { label: 'Acer', to: '/shop?category=laptops,gaming-laptops&brand=Acer' },
        ],
      },
      {
        title: 'By budget',
        links: [
          { label: 'Under ₹60,000', to: '/shop?category=laptops&max=60000' },
          { label: 'Under ₹1,00,000', to: '/shop?category=laptops,gaming-laptops&max=100000' },
          { label: 'Workstations', to: '/shop?category=laptops&sort=price-desc' },
          { label: 'Featured laptops', to: '/shop?category=laptops' },
        ],
      },
    ]
  }

  if (kind === 'accessories') {
    return [
      {
        title: 'Desk & display',
        links: [
          { label: 'Monitors', to: '/shop?category=monitors', count: count('monitors') },
          { label: 'Keyboards', to: '/shop?category=keyboards', count: count('keyboards') },
          { label: 'Mice', to: '/shop?category=mice', count: count('mice') },
        ],
      },
      {
        title: 'Audio',
        links: [
          { label: 'Headphones', to: '/shop?category=headphones', count: count('headphones') },
          { label: 'Shop headphones', to: '/shop?category=headphones' },
        ],
      },
      {
        title: 'Carry, cool & connect',
        links: [
          { label: 'Storage Devices', to: '/shop?category=storage', count: count('storage') },
          { label: 'Laptop Accessories', to: '/shop?category=accessories', count: count('accessories') },
          { label: 'All technology', to: '/shop' },
        ],
      },
    ]
  }

  return [
    {
      title: 'Computers & displays',
      links: [
        { label: 'Laptops', to: '/shop?category=laptops', count: count('laptops') },
        { label: 'Gaming Laptops', to: '/shop?category=gaming-laptops', count: count('gaming-laptops') },
        { label: 'Monitors', to: '/shop?category=monitors', count: count('monitors') },
      ],
    },
    {
      title: 'Peripherals',
      links: [
        { label: 'Keyboards', to: '/shop?category=keyboards', count: count('keyboards') },
        { label: 'Mice', to: '/shop?category=mice', count: count('mice') },
        { label: 'Headphones', to: '/shop?category=headphones', count: count('headphones') },
      ],
    },
    {
      title: 'Workspace & carry',
      links: [
        { label: 'Storage Devices', to: '/shop?category=storage', count: count('storage') },
        { label: 'Laptop Accessories', to: '/shop?category=accessories', count: count('accessories') },
        { label: 'All categories', to: '/categories' },
        { label: 'Wishlist', to: '/wishlist' },
      ],
    },
  ]
}

function featureFor(kind: MegaKind) {
  if (kind === 'laptops') {
    return {
      product: products.find((product) => product.slug === 'lenovo-legion-5-pro-16') ?? products[0],
      editorial: { label: 'About TechWorld', to: '/about' },
    }
  }
  if (kind === 'accessories') {
    return {
      product: products.find((product) => product.slug === 'anker-555-usb-c-hub') ?? products[0],
      editorial: { label: 'Browse desk essentials', to: '/shop?category=accessories' },
    }
  }
  return {
    product: products.find((product) => product.slug === 'apple-macbook-air-13') ?? products[0],
    editorial: { label: 'Browse all categories', to: '/categories' },
  }
}

export function MegaMenu({
  kind,
  id,
  onNavigate,
}: {
  kind: MegaKind
  id: string
  onNavigate: () => void
}) {
  const columns = columnsFor(kind)
  const feature = featureFor(kind)
  const product = feature.product

  return (
    <div className="mega" id={id}>
      <div className="wrap mega-inner">
        {columns.map((column) => (
          <div key={column.title}>
            <h3>{column.title}</h3>
            <ul className="mega-list">
              {column.links.map((link) => (
                <li key={`${link.label}-${link.to}`}>
                  <Link to={link.to} onClick={onNavigate}>
                    {link.label}
                    {typeof link.count === 'number' ? <span>{link.count}</span> : null}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
        <div className="mega-feature">
          <Link
            className="mega-feature__image"
            to={`/product/${product.slug}`}
            onClick={onNavigate}
            tabIndex={-1}
            aria-hidden="true"
          >
            <ProductImage src={product.images[0].src} alt="" />
          </Link>
          <p className="mega-feature__brand">{product.brand}</p>
          <Link className="mega-feature__name" to={`/product/${product.slug}`} onClick={onNavigate}>
            {product.name}
          </Link>
          <p className="mega-feature__price">{formatPrice(product.price)}</p>
          <div style={{ marginTop: 16, display: 'grid', gap: 8 }}>
            <Link className="link-underline" to="/shop" onClick={onNavigate}>
              Explore our products
              <ArrowRight size={14} aria-hidden="true" />
            </Link>
            <Link className="card-link" to={feature.editorial.to} onClick={onNavigate}>
              {feature.editorial.label}
            </Link>
          </div>
        </div>
      </div>
    </div>
  )
}
