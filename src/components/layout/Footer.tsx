import { Link } from 'react-router-dom'
import { ArrowUpRight } from 'lucide-react'
import { BrandLogo } from '../ui/BrandLogo'

export function Footer() {
  return (
    <footer className="site-footer">
      <div className="wrap">
        <div className="footer-grid">
          <div className="footer-brand">
            <Link className="brand" to="/" aria-label="TechWorld home">
              <BrandLogo className="brand__mark" />
              <span className="brand__word" translate="no">TECHWORLD</span>
            </Link>
            <p className="footer-blurb">
              Modern laptops, gaming equipment and desk accessories presented with clear
              specifications and thoughtful curation.
            </p>
            <p className="footer-contact">
              <Link to="/contact">
                Send a demonstration enquiry <ArrowUpRight size={13} aria-hidden="true" style={{ display: 'inline' }} />
              </Link>
            </p>
          </div>

          <div className="footer-col">
            <h3>Shop</h3>
            <ul>
              <li><Link to="/shop">All technology</Link></li>
              <li><Link to="/shop?category=laptops">Laptops</Link></li>
              <li><Link to="/shop?category=gaming-laptops">Gaming Laptops</Link></li>
              <li><Link to="/shop?category=monitors">Monitors</Link></li>
              <li><Link to="/shop?category=storage">Storage Devices</Link></li>
              <li><Link to="/categories">All categories</Link></li>
            </ul>
          </div>

          <div className="footer-col">
            <h3>Company</h3>
            <ul>
              <li><Link to="/about">About TechWorld</Link></li>
              <li><Link to="/about#philosophy">Product philosophy</Link></li>
              <li><Link to="/contact">Contact Us</Link></li>
            </ul>
          </div>

          <div className="footer-col">
            <h3>Shopping</h3>
            <ul>
              <li><Link to="/wishlist">Wishlist</Link></li>
              <li><Link to="/cart">Cart</Link></li>
              <li><Link to="/account">Your account</Link></li>
              <li><Link to="/shop">Featured technology</Link></li>
              <li><Link to="/shop?sort=newest">New releases</Link></li>
            </ul>
          </div>
        </div>

        <div className="footer-bottom">
          <p>© 2026 TechWorld. Demo storefront; orders are stored locally and no payment is processed.</p>
          <p className="footer-credit">
            Photography via Unsplash, Pexels and Wikimedia Commons under their respective licences.
          </p>
        </div>
      </div>
    </footer>
  )
}
