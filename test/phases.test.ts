import type { Browser } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { audit } from '../src/audit.js';
import { loadCatalogue } from '../src/catalogue.js';
import { launchOffline, startFixtureServer } from './helpers/fixtures.js';

const catalogue = loadCatalogue();
const options = { windowMs: 500, timeoutMs: 10_000 };

describe('"Reject all" and "Accept all" phases (ADR-0005)', { timeout: 30_000 }, () => {
  let browser: Browser;
  let server: Awaited<ReturnType<typeof startFixtureServer>>;

  beforeAll(async () => {
    [browser, server] = await Promise.all([launchOffline(), startFixtureServer()]);
  });

  afterAll(async () => {
    await Promise.all([browser?.close(), server?.close()]);
  });

  it.each([
    ['cmp-onetrust.html', 'OneTrust'],
    ['cmp-cookiebot.html', 'Cookiebot'],
    ['cmp-didomi.html', 'Didomi'],
    ['cmp-cookieyes.html', 'CookieYes'],
    ['cmp-usercentrics.html', 'Usercentrics'],
    ['cmp-complianz.html', 'Complianz'],
    ['generic-es.html', 'generic button'],
  ])('%s: detects %s, rejects, and passes', async (page, banner) => {
    const result = await audit(browser, server.url(page), catalogue, options);

    expect(result.banner).toBe(banner);
    expect(result.reject?.judged).toEqual([]);
    expect(result.verdict).toBe('pass');
  });

  it('fails a site that keeps firing the Meta Pixel after "Reject all"', async () => {
    const result = await audit(browser, server.url('reject-ignored.html'), catalogue, options);

    expect(result.before.judged).toEqual([]);
    expect(result.reject?.judged.map((j) => j.rule)).toContain('marketing');
    expect(result.verdict).toBe('fail');
  });

  it('catches a site that only leaks on the next page view, thanks to the reload', async () => {
    const result = await audit(browser, server.url('next-page.html'), catalogue, options);

    expect(result.reject?.judged.map((j) => (j.finding.kind === 'request' ? j.finding.host : j.finding.name))).toEqual(
      expect.arrayContaining(['www.facebook.com', '_fbp']),
    );
    expect(result.verdict).toBe('fail');
  });

  it('skips the reject phase when no banner appears, without changing the verdict', async () => {
    const result = await audit(browser, server.url('compliant.html'), catalogue, options);

    expect(result.banner).toBeNull();
    expect(result.reject).toBeNull();
    expect(result.verdict).toBe('pass');
  });

  it('uses --reject-selector for a banner no adapter knows', async () => {
    const without = await audit(browser, server.url('custom-banner.html'), catalogue, options);
    expect(without.banner).toBeNull();

    const withSelector = await audit(browser, server.url('custom-banner.html'), catalogue, {
      ...options,
      rejectSelector: '.x-no',
    });
    expect(withSelector.banner).toBe('custom selector');
    expect(withSelector.reject?.judged).toEqual([]);
  });

  it('lists the trackers seen after "Accept all", without touching the verdict', async () => {
    const result = await audit(browser, server.url('cmp-cookiebot.html'), catalogue, { ...options, accept: true });

    expect(result.accept?.trackers.map((t) => t.id)).toEqual(['meta-pixel']);
    expect(result.verdict).toBe('pass');
  });

  it('runs the accept phase only when asked', async () => {
    const result = await audit(browser, server.url('cmp-cookiebot.html'), catalogue, options);
    expect(result.accept).toBeNull();
  });

  it('leaves no browser context open', async () => {
    await audit(browser, server.url('cmp-onetrust.html'), catalogue, { ...options, accept: true });
    expect(browser.contexts()).toHaveLength(0);
  });
});
