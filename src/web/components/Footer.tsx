import { Link } from '../lib/router';
import { Logo } from './Logo';

export function Footer() {
  return (
    <footer className="site-footer">
      <div className="container">
        <div className="footer__top">
          <div className="footer__brand">
            <Logo />
            <p>Cross-examine API changes before your consumers do.</p>
          </div>
          <nav className="footer__nav" aria-label="Footer">
            <Link to="/studio">Studio</Link>
            <Link to="/reviews">Reviews</Link>
            <Link to="/docs">Docs</Link>
            <Link to="/docs#coverage">Rulebook</Link>
            <Link to="/docs#cli">CLI</Link>
          </nav>
        </div>
        <div className="footer__bottom">
          <p className="footer__credit">Created by Thoke Silas Nchabeleng</p>
          <p>© 2026 Thoke Silas Nchabeleng · MIT License</p>
          <p className="footer__meta">Local-first · No telemetry · OpenAPI 3.0 &amp; 3.1</p>
        </div>
      </div>
    </footer>
  );
}
