import { Link } from 'react-router-dom'
import { BrandLogo } from '../ui/BrandLogo'

export function Footer() {
  return (
    <footer className="site-footer">
      <div className="wrap">
        <div className="footer-grid">
          <div className="footer-brand">
            <Link to="/" className="brand-mark" aria-label="TechWorld home" style={{ color: '#ffffff' }}>
              <BrandLogo />
              <span>TechWorld</span>
            </Link>
            <p>
              Verified Indian laptop configurations, transparent hardware tradeoffs, persistent cart
              management, and Rioto catalog assistance.
            </p>
          </div>

          <div className="footer-col">
            <h3>Catalog</h3>
            <ul>
              <li><Link to="/shop">Shop all hardware</Link></li>
              <li><Link to="/shop?category=laptops">Laptops &amp; gaming</Link></li>
              <li><Link to="/shop?category=desktops">Desktops &amp; AIOs</Link></li>
              <li><Link to="/shop?category=mice">Mice &amp; keyboards</Link></li>
              <li><Link to="/shop?category=gadgets">Accessories &amp; gadgets</Link></li>
              <li><Link to="/categories">Browse categories</Link></li>
            </ul>
          </div>

          <div className="footer-col">
            <h3>Storefront</h3>
            <ul>
              <li><Link to="/about">About TechWorld</Link></li>
              <li><Link to="/contact">Contact support</Link></li>
              <li><Link to="/wishlist">Saved wishlist</Link></li>
              <li><Link to="/cart">Shopping cart</Link></li>
            </ul>
          </div>

          <div className="footer-col">
            <h3>Account</h3>
            <ul>
              <li><Link to="/account">Orders &amp; tracker</Link></li>
              <li><Link to="/login">Customer sign in</Link></li>
              <li><Link to="/admin/login">Admin workspace</Link></li>
            </ul>
          </div>
        </div>

        <div className="footer-bottom">
          <span>
            TechWorld India Hardware Store · Curated tech &amp; transparent specifications.
          </span>
          <span>
            India SKU records &amp; pricing audited Dec 9, 2026 across official brand stores, Flipkart &amp; Reliance Digital.
          </span>
        </div>
      </div>
    </footer>
  )
}
