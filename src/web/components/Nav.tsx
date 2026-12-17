import { Link } from '../lib/router';
import { Logo } from './Logo';

const NAV_ITEMS = [
  { to: '/studio', label: 'Studio' },
  { to: '/reviews', label: 'Reviews' },
  { to: '/docs', label: 'Docs' },
] as const;

function isActive(pathname: string, to: string): boolean {
  if (to === '/reviews') return pathname === '/reviews' || pathname.startsWith('/reviews/');
  return pathname === to;
}

export function Nav({ pathname }: { pathname: string }) {
  return (
    <header className="site-header">
      <div className="container site-header__inner">
        <Logo />
        <nav className="site-nav" aria-label="Primary">
          {NAV_ITEMS.map((item) => {
            const active = isActive(pathname, item.to);
            return (
              <Link
                key={item.to}
                to={item.to}
                className={`site-nav__link${active ? ' is-active' : ''}`}
                aria-current={active ? 'page' : undefined}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>
        <span className="local-chip" title="SpecJury runs on this machine">
          <span className="local-chip__dot" aria-hidden="true" />
          <span className="local-chip__text">Local-first</span>
          <span className="local-chip__version">v1.0.0</span>
        </span>
      </div>
    </header>
  );
}
