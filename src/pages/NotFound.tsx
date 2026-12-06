import { Link } from 'react-router-dom'
import { ArrowRight } from 'lucide-react'
import { useDocumentTitle } from '../hooks/useDocumentTitle'
import { Button } from '../components/ui/Button'

export function NotFound() {
  useDocumentTitle('Page not found')

  return (
    <div className="page">
      <div className="wrap notfound">
        <p className="eyebrow">Error 404</p>
        <h1>Lost the thread.</h1>
        <p>
          This page does not exist — or it moved. The shop is still where you left it.
        </p>
        <div style={{ display: 'flex', gap: 10, justifyContent: 'center', flexWrap: 'wrap', marginTop: 10 }}>
          <Button to="/shop">
            Shop all technology
            <ArrowRight size={16} aria-hidden="true" />
          </Button>
          <Button variant="quiet" to="/">
            Back home
          </Button>
        </div>
        <p style={{ fontSize: '0.82rem' }}>
          Looking for something specific? <Link to="/contact" style={{ textDecoration: 'underline', textUnderlineOffset: 3 }}>Ask us</Link>.
        </p>
      </div>
    </div>
  )
}
