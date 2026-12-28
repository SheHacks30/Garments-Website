import { Link } from 'react-router-dom';
import { ArrowLeft, Compass } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { homeFor } from '../lib/nav';

export default function NotFound() {
  const { user } = useAuth();
  return (
    <div className="page">
      <div className="empty" style={{ minHeight: '60vh' }}>
        <span className="empty__icon"><Compass size={22} /></span>
        <span className="eyebrow">404 · The corridor ends here</span>
        <h1 style={{ fontFamily: 'var(--serif)', fontSize: 'clamp(48px, 8vw, 92px)', fontWeight: 400, lineHeight: 0.9, margin: '10px 0' }}>No such <em>room.</em></h1>
        <p>The address does not belong to the house. The ledger, the rail and the cutting floor are all still where you left them.</p>
        <Link className="btn btn--primary" to={homeFor(user?.permissions || [])}><ArrowLeft size={14} /> Return to the house</Link>
      </div>
    </div>
  );
}
