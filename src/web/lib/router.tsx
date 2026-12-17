import { useEffect, useState, type AnchorHTMLAttributes, type MouseEvent } from 'react';

export type Route =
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

export function decodeHashTarget(hash: string): string | null {
  if (!hash || hash === '#') return null;
  const raw = hash.slice(1);
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

export interface AppLocation {
  pathname: string;
  search: string;
  hash: string;
}

const NAVIGATION_EVENT = 'specjury:navigate';

function currentLocation(): AppLocation {
  return {
    pathname: window.location.pathname,
    search: window.location.search,
    hash: window.location.hash,
  };
}

export function navigate(to: string, options: { replace?: boolean } = {}): void {
  if (options.replace) window.history.replaceState(null, '', to);
  else window.history.pushState(null, '', to);
  window.dispatchEvent(new Event(NAVIGATION_EVENT));
}

export function useAppLocation(): AppLocation {
  const [location, setLocation] = useState<AppLocation>(currentLocation);

  useEffect(() => {
    const sync = (): void => setLocation(currentLocation());
    window.addEventListener('popstate', sync);
    window.addEventListener(NAVIGATION_EVENT, sync);
    return () => {
      window.removeEventListener('popstate', sync);
      window.removeEventListener(NAVIGATION_EVENT, sync);
    };
  }, []);

  return location;
}

interface LinkProps extends Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href'> {
  to: string;
}

export function Link({ to, onClick, children, ...rest }: LinkProps) {
  const handleClick = (event: MouseEvent<HTMLAnchorElement>): void => {
    onClick?.(event);
    if (event.defaultPrevented) return;
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    if (rest.target && rest.target !== '_self') return;
    event.preventDefault();
    navigate(to);
  };

  return (
    <a href={to} onClick={handleClick} {...rest}>
      {children}
    </a>
  );
}
