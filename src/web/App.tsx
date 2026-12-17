import { useEffect } from 'react';
import { Footer } from './components/Footer';
import { Nav } from './components/Nav';
import { useAppLocation } from './lib/router';
import { DocsPage } from './pages/DocsPage';
import { HomePage } from './pages/HomePage';
import { NotFoundPage } from './pages/NotFoundPage';
import { ReviewDetailPage } from './pages/ReviewDetailPage';
import { ReviewsPage } from './pages/ReviewsPage';
import { StudioPage } from './pages/StudioPage';

type Route =
  | { name: 'home' }
  | { name: 'studio' }
  | { name: 'reviews' }
  | { name: 'review'; id: string }
  | { name: 'docs' }
  | { name: 'not-found' };

export function matchRoute(rawPathname: string): Route {
  const pathname = rawPathname.replace(/\/+$/, '') || '/';
  if (pathname === '/') return { name: 'home' };
  if (pathname === '/studio') return { name: 'studio' };
  if (pathname === '/reviews') return { name: 'reviews' };
  if (pathname === '/docs') return { name: 'docs' };
  const reviewMatch = /^\/reviews\/([^/]+)$/.exec(pathname);
  if (reviewMatch?.[1]) {
    try {
      return { name: 'review', id: decodeURIComponent(reviewMatch[1]) };
    } catch {
      return { name: 'not-found' };
    }
  }
  return { name: 'not-found' };
}

export default function App() {
  const location = useAppLocation();
  const route = matchRoute(location.pathname);

  useEffect(() => {
    const homeTitle = 'SpecJury — Know what your API change breaks';
    if (route.name === 'home') document.title = homeTitle;
    else if (route.name === 'studio') document.title = 'Contract studio · SpecJury';
    else if (route.name === 'reviews') document.title = 'Review history · SpecJury';
    else if (route.name === 'docs') document.title = 'Documentation · SpecJury';
    else if (route.name === 'not-found') document.title = 'Page not found · SpecJury';

    if (location.hash) {
      const targetId = decodeURIComponent(location.hash.slice(1));
      const frame = window.requestAnimationFrame(() => {
        const target = document.getElementById(targetId);
        if (target) target.scrollIntoView({ block: 'start' });
        else window.scrollTo(0, 0);
      });
      return () => window.cancelAnimationFrame(frame);
    }
    window.scrollTo(0, 0);
  }, [location.pathname, location.search, location.hash, route.name]);

  const normalizedPath = location.pathname.replace(/\/+$/, '') || '/';

  let page;
  switch (route.name) {
    case 'home':
      page = <HomePage />;
      break;
    case 'studio':
      page = <StudioPage />;
      break;
    case 'reviews':
      page = <ReviewsPage />;
      break;
    case 'review':
      page = <ReviewDetailPage id={route.id} />;
      break;
    case 'docs':
      page = <DocsPage />;
      break;
    default:
      page = <NotFoundPage />;
  }

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <Nav pathname={normalizedPath} />
      <main id="main" tabIndex={-1}>
        {page}
      </main>
      <Footer />
    </div>
  );
}
