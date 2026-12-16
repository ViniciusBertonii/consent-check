import { getDomain } from 'tldts';
import { type Catalogue, type Category, matchCookie, matchRequest, type Tracker } from './catalogue.js';
import { type ConsentMode, consentModeOf } from './consent-mode.js';

export type TrackerRef = Pick<Tracker, 'id' | 'vendor' | 'category'>;

export interface RequestFinding {
  kind: 'request';
  /** Redacted: host, path and allow-listed parameters only (N5). */
  url: string;
  host: string;
  classification: Category | 'unknown' | 'first-party';
  tracker?: TrackerRef;
  consentMode?: ConsentMode;
}

export interface CookieFinding {
  kind: 'cookie';
  name: string;
  domain: string;
  classification: Category | 'unknown';
  tracker?: TrackerRef;
}

// Parameters that identify the tag or the event, never the visitor.
const KEPT_PARAMS = new Set(['id', 'ev', 'tid', 'gcs', 'gcd']);

export function redactUrl(url: string): string {
  const parsed = new URL(url);
  const kept = [...parsed.searchParams].filter(([key]) => KEPT_PARAMS.has(key));
  parsed.search = new URLSearchParams(kept).toString();
  parsed.hash = '';
  return parsed.toString();
}

/**
 * Classifies one request. `siteUrls` are the audited URL and where it ended up after redirects:
 * any host on the same registrable domain as one of them is first-party.
 * Returns undefined for anything that is not http(s), such as data: or blob: URLs.
 */
export function classifyRequest(catalogue: Catalogue, url: string, siteUrls: string[]): RequestFinding | undefined {
  if (!URL.canParse(url)) return undefined;
  const { protocol, hostname } = new URL(url);
  if (protocol !== 'http:' && protocol !== 'https:') return undefined;

  const base = { kind: 'request', url: redactUrl(url), host: hostname } as const;
  const tracker = matchRequest(catalogue, url);
  if (tracker) {
    const consentMode = consentModeOf(url);
    return {
      ...base,
      classification: tracker.category,
      tracker: refOf(tracker),
      ...(consentMode ? { consentMode } : {}),
    };
  }
  const site = siteUrls.map((u) => partyOf(new URL(u).hostname));
  return { ...base, classification: site.includes(partyOf(hostname)) ? 'first-party' : 'unknown' };
}

export function classifyCookie(catalogue: Catalogue, cookie: { name: string; domain: string }): CookieFinding {
  const base = { kind: 'cookie', name: cookie.name, domain: cookie.domain } as const;
  const tracker = matchCookie(catalogue, cookie.name);
  return tracker
    ? { ...base, classification: tracker.category, tracker: refOf(tracker) }
    : { ...base, classification: 'unknown' };
}

/** Registrable domain (public suffix list), or the bare host for IPs and hosts like localhost. */
function partyOf(hostname: string): string {
  return getDomain(hostname) ?? hostname;
}

function refOf({ id, vendor, category }: Tracker): TrackerRef {
  return { id, vendor, category };
}
