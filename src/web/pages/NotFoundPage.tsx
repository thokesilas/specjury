import { ArrowLeft, Compass } from 'lucide-react';
import { Link } from '../lib/router';

export function NotFoundPage() {
  return (
    <div className="container page">
      <div className="panel panel--empty not-found">
        <span className="panel__icon" aria-hidden="true">
          <Compass size={24} strokeWidth={2} />
        </span>
        <p className="not-found__code mono">404 · NOT ON THE DOCKET</p>
        <h1>This page is not in the case file.</h1>
        <p>The link may be old, or the address may have a typo. The review history and studio are still open.</p>
        <div className="panel__actions">
          <Link to="/" className="btn btn--primary">
            <ArrowLeft size={16} strokeWidth={2.4} aria-hidden />
            Back home
          </Link>
          <Link to="/studio" className="btn btn--ghost">
            Open the studio
          </Link>
        </div>
      </div>
    </div>
  );
}
