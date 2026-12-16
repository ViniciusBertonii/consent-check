import type { Browser } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { audit } from '../src/audit.js';
import { loadCatalogue } from '../src/catalogue.js';
import { launchOffline, startFixtureServer } from './helpers/fixtures.js';

const catalogue = loadCatalogue();
const options = { windowMs: 1000, timeoutMs: 10_000 };

describe('audit on local fixture sites', { timeout: 30_000 }, () => {
  let browser: Browser;
  let server: Awaited<ReturnType<typeof startFixtureServer>>;

  beforeAll(async () => {
    [browser, server] = await Promise.all([launchOffline(), startFixtureServer()]);
  });

  afterAll(async () => {
    await Promise.all([browser?.close(), server?.close()]);
  });

  it('fails a site that fires marketing trackers before consent', async () => {
    const result = await audit(browser, server.url('non-compliant.html'), catalogue, options);

    expect(result.verdict).toBe('fail');
    const rules = result.before.judged.map((j) => [
      j.rule,
      j.finding.kind === 'cookie' ? j.finding.name : j.finding.host,
    ]);
    expect(rules).toEqual(
      expect.arrayContaining([
        ['marketing', 'www.facebook.com'],
        ['marketing', 'analytics.tiktok.com'],
        ['unknown', 'tracker.example.net'],
        ['marketing', '_fbp'],
      ]),
    );
    expect(rules).toHaveLength(4);
  });

  it('never keeps visitor data from tracker URLs', async () => {
    const result = await audit(browser, server.url('non-compliant.html'), catalogue, options);
    const json = JSON.stringify(result);

    expect(json).toContain('https://www.facebook.com/tr?id=123&ev=PageView');
    expect(json).not.toContain('fbp=');
    expect(json).not.toContain('uid=42');
  });

  it('passes a site that loads only the consent platform, the tag manager and first-party files', async () => {
    const result = await audit(browser, server.url('compliant.html'), catalogue, options);

    expect(result.verdict).toBe('pass');
    // Before phase (window) plus the reject phase's banner wait (window): at least two windows.
    expect(result.durationMs).toBeGreaterThanOrEqual(2 * options.windowMs);
    expect(result.before.requests.map((r) => r.classification)).toEqual(
      expect.arrayContaining(['necessary', 'tag-manager', 'first-party']),
    );
  });

  it('warns, without failing, on a cookieless Consent Mode ping', async () => {
    const result = await audit(browser, server.url('consent-mode.html'), catalogue, options);

    expect(result.verdict).toBe('warning');
    expect(result.before.judged.map((j) => j.rule)).toEqual(['consent-mode-ping']);
  });

  it('opens a fresh context with no cookies for every audit', async () => {
    await audit(browser, server.url('non-compliant.html'), catalogue, options);
    const result = await audit(browser, server.url('compliant.html'), catalogue, options);

    expect(result.before.cookies.map((c) => c.name)).toEqual(['session']);
    expect(browser.contexts()).toHaveLength(0);
  });

  it('refuses to audit a page served with an HTTP error, such as a bot-protection 403', async () => {
    await expect(audit(browser, server.url('blocked.html'), catalogue, options)).rejects.toThrow(
      /HTTP 403.*bot protection/,
    );
    expect(browser.contexts()).toHaveLength(0);
  });

  it('rejects when the site cannot be reached', async () => {
    await expect(audit(browser, 'https://unreachable.invalid/', catalogue, options)).rejects.toThrow();
    expect(browser.contexts()).toHaveLength(0);
  });
});
