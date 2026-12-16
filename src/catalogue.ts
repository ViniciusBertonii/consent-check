import { readFileSync } from 'node:fs';

export const CATEGORIES = ['marketing', 'analytics', 'tag-manager', 'necessary', 'functional'] as const;
export type Category = (typeof CATEGORIES)[number];

/** Matches when the request host is `host` or one of its subdomains, and the path starts with `path` as whole segments. */
export interface Pattern {
  host: string;
  path?: string;
}

export interface Tracker {
  id: string;
  vendor: string;
  category: Category;
  patterns: Pattern[];
  /** Exact cookie names; a trailing `*` matches a prefix (`_ga_*`). */
  cookies: string[];
}

export interface Catalogue {
  version: number;
  trackers: Tracker[];
}

// Same relative path from src/ (tests) and dist/ (published package).
const CATALOGUE_URL = new URL('../catalogue/trackers.json', import.meta.url);

/** Reads the bundled catalogue. Its shape is checked by test/catalogue.test.ts, not at runtime. */
export function loadCatalogue(url: URL = CATALOGUE_URL): Catalogue {
  return JSON.parse(readFileSync(url, 'utf8')) as Catalogue;
}

/** First tracker, in file order, with a pattern matching the URL. */
export function matchRequest(catalogue: Catalogue, url: string): Tracker | undefined {
  if (!URL.canParse(url)) return undefined;
  const { hostname, pathname } = new URL(url);
  if (hostname === '') return undefined;
  return catalogue.trackers.find((tracker) =>
    tracker.patterns.some((p) => hostMatches(hostname, p.host) && pathMatches(pathname, p.path)),
  );
}

/** First tracker, in file order, that declares the cookie name. */
export function matchCookie(catalogue: Catalogue, name: string): Tracker | undefined {
  return catalogue.trackers.find((tracker) =>
    tracker.cookies.some((c) => (c.endsWith('*') ? name.startsWith(c.slice(0, -1)) : name === c)),
  );
}

function hostMatches(hostname: string, host: string): boolean {
  return hostname === host || hostname.endsWith(`.${host}`);
}

function pathMatches(pathname: string, path: string | undefined): boolean {
  if (path === undefined) return true;
  return pathname === path || pathname.startsWith(`${path}/`);
}
