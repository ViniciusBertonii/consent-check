import { describe, expect, it } from 'vitest';
import { CATEGORIES, loadCatalogue, matchCookie, matchRequest } from '../src/catalogue.js';

const catalogue = loadCatalogue();

// One real-looking request per tracker (ADR-0002): proves each entry matches what it claims.
const samples: Record<string, string> = {
  'meta-pixel': 'https://www.facebook.com/tr?id=123&ev=PageView',
  'google-tag': 'https://www.googletagmanager.com/gtm.js?id=GTM-ABC123',
  ga4: 'https://region1.google-analytics.com/g/collect?v=2&tid=G-ABC123',
  'google-ads': 'https://googleads.g.doubleclick.net/pagead/viewthroughconversion/123/',
  'tiktok-pixel': 'https://analytics.tiktok.com/api/v2/pixel',
  'linkedin-insight': 'https://px.ads.linkedin.com/collect/?pid=123',
  'microsoft-uet': 'https://bat.bing.com/action/0?ti=123',
  'pinterest-tag': 'https://ct.pinterest.com/v3/?tid=123',
  hotjar: 'https://script.hotjar.com/modules.abc.js',
  'microsoft-clarity': 'https://www.clarity.ms/tag/abc123',
  cookiebot: 'https://consent.cookiebot.com/uc.js',
  onetrust: 'https://cdn.cookielaw.org/scripttemplates/otSDKStub.js',
  didomi: 'https://sdk.privacy-center.org/loader.js',
  cookieyes: 'https://cdn-cookieyes.com/client_data/abc/script.js',
  usercentrics: 'https://web.cmp.usercentrics.eu/ui/loader.js',
};

describe('catalogue file', () => {
  it('has a version', () => {
    expect(catalogue.version).toBeGreaterThanOrEqual(1);
  });

  it.each(catalogue.trackers)('$id has the required fields and a known category', (tracker) => {
    expect(tracker.id).toMatch(/^[a-z0-9-]+$/);
    expect(tracker.vendor).not.toBe('');
    expect(CATEGORIES).toContain(tracker.category);
    expect(tracker.patterns.length).toBeGreaterThan(0);
    for (const pattern of tracker.patterns) {
      expect(pattern.host).toMatch(/^[a-z0-9.-]+\.[a-z]+$/);
      // Leading slash, no trailing slash: the matcher adds the segment boundary itself.
      if (pattern.path !== undefined) expect(pattern.path).toMatch(/^\/.*[^/]$/);
    }
    expect(Array.isArray(tracker.cookies)).toBe(true);
  });

  it('has unique ids', () => {
    const ids = catalogue.trackers.map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('has a sample request for every tracker', () => {
    expect(Object.keys(samples).sort()).toEqual(catalogue.trackers.map((t) => t.id).sort());
  });

  it.each(Object.entries(samples))('%s matches its sample request', (id, url) => {
    expect(matchRequest(catalogue, url)?.id).toBe(id);
  });
});

describe('catalogue categories that drive the verdict (ADR-0004)', () => {
  const categoryOf = (url: string) => matchRequest(catalogue, url)?.category;

  it('treats the GTM container and the gtag.js loader as a tag manager, not a tracker', () => {
    expect(categoryOf('https://www.googletagmanager.com/gtm.js?id=GTM-ABC')).toBe('tag-manager');
    expect(categoryOf('https://www.googletagmanager.com/gtag/js?id=G-ABC')).toBe('tag-manager');
  });

  it('treats consent platform scripts as necessary', () => {
    expect(categoryOf('https://consent.cookiebot.com/uc.js')).toBe('necessary');
  });

  it('recognises tracker cookies', () => {
    expect(matchCookie(catalogue, '_fbp')?.id).toBe('meta-pixel');
    expect(matchCookie(catalogue, '_ga_ABC123')?.id).toBe('ga4');
    expect(matchCookie(catalogue, '_gcl_au')?.id).toBe('google-ads');
  });
});
