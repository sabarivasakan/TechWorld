import { Link } from 'react-router-dom'

export function Announcement() {
  return (
    <div className="announce">
      <p className="announce__text">
        <span>Discover What&rsquo;s Next in Technology.</span>{' '}
        <Link to="/shop">Explore our products</Link>
      </p>
    </div>
  )
}
