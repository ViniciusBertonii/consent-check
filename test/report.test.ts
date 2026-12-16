import AxeBuilder from '@axe-core/playwright';
import type { Browser } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { AuditResult } from '../src/audit.js';
import { toHtml } from '../src/report/html.js';
import { buildReport, DISCLAIMER, toJson } from '../src/report/json.js';
import { launchOffline } from './helpers/fixtures.js';

const meta = { id: 'meta-pixel', vendor: 'Meta Pixel', category: 'marketing' } as const;
const failing: AuditResult = {
  url: 'https://shop.es/',
  finalUrl: 'https://www.shop.es/',
  banner: 'Cookiebot',
  before: {
    requests: [],
    cookies: [],
    judged: [
      {
        result: 'fail',
        rule: 'marketing',
        finding: {
          kind: 'request',
          url: 'https://www.facebook.com/tr?id=1&ev=PageView',
          host: 'www.facebook.com',
          classification: 'marketing',
          tracker: meta,
        },
      },
      {
        result: 'warning',
        rule: 'consent-mode-ping',
        finding: {
          kind: 'request',
          url: 'https://www.google-analytics.com/g/collect?gcs=G100',
          host: 'www.google-analytics.com',
          classification: 'analytics',
          consentMode: {
            adStorage: 'denied',
            analyticsStorage: 'denied',
            gcd: { adStorage: 'denied', analyticsStorage: 'denied', adUserData: 'denied', adPersonalization: 'denied' },
          },
        },
      },
    ],
  },
  reject: {
    requests: [],
    cookies: [],
    judged: [
      {
        result: 'fail',
        rule: 'marketing',
        finding: { kind: 'cookie', name: '_fbp', domain: '.shop.es', classification: 'marketing', tracker: meta },
      },
    ],
  },
  accept: { trackers: [meta] },
  verdict: 'fail',
  durationMs: 21_000,
};
const clean: AuditResult = {
  url: 'https://clean.es/',
  finalUrl: 'https://clean.es/',
  banner: null,
  before: { requests: [], cookies: [], judged: [] },
  reject: null,
  accept: null,
  verdict: 'pass',
  durationMs: 10_000,
};
const report = buildReport(
  [failing, clean],
  [{ url: 'https://down.es/', message: 'net::ERR_NAME_NOT_RESOLVED' }],
  new Date('2026-12-16T12:00:00Z'),
);

describe('JSON report', () => {
  it('carries the tool, schema version, date, disclaimer, audits and errors', () => {
    expect(report).toMatchObject({
      tool: 'consent-check',
      schemaVersion: 1,
      generatedAt: '2026-12-16T12:00:00.000Z',
      disclaimer: DISCLAIMER,
      audits: [failing, clean],
      errors: [{ url: 'https://down.es/', message: 'net::ERR_NAME_NOT_RESOLVED' }],
    });
    expect(report.version).toMatch(/^\d+\.\d+\.\d+/);
  });

  it('serialises to JSON that parses back to the same report', () => {
    expect(JSON.parse(toJson(report))).toEqual(report);
  });
});

describe('HTML report', () => {
  const html = toHtml(report);

  it('is a complete, English, mobile-ready document', () => {
    expect(html).toMatch(/^<!doctype html>/);
    expect(html).toContain('<html lang="en">');
    expect(html).toContain('<meta name="viewport" content="width=device-width, initial-scale=1">');
  });

  it('states that it is not legal advice (F6)', () => {
    expect(html).toContain('Not legal advice');
  });

  it('loads nothing from the network (N3)', () => {
    expect(html).not.toMatch(/<(script|link|img)\b/);
    expect(html).not.toMatch(
      /https?:\/\/(?!(www\.)?(shop|clean|down)\.es|www\.facebook\.com|www\.google-analytics\.com)/,
    );
  });

  it('shows each site, its verdict, its phases and the accept trackers', () => {
    expect(html).toContain('https://shop.es/');
    expect(html).toMatch(/Fail/);
    expect(html).toContain('Before consent');
    expect(html).toContain('After “Reject all”');
    expect(html).toContain('Cookiebot');
    expect(html).toContain('audited in 21 s');
    expect(html).toContain('www.facebook.com/tr');
    expect(html).toContain('Cookie _fbp');
    expect(html).toContain('After “Accept all”');
  });

  it('decodes Consent Mode signals, gcd included', () => {
    expect(html).toContain('gcs=G100');
    expect(html).toMatch(/ad_user_data: denied/);
  });

  it('says when no banner was found', () => {
    expect(html).toContain('No consent banner found');
  });

  it('lists the sites it could not audit', () => {
    expect(html).toContain('https://down.es/');
    expect(html).toContain('net::ERR_NAME_NOT_RESOLVED');
  });

  it('escapes text from audited sites, so a hostile URL cannot inject markup', () => {
    const hostile = buildReport([{ ...clean, url: 'https://x.es/?q=<script>alert(1)</script>"' }], []);
    const out = toHtml(hostile);
    expect(out).not.toContain('<script>alert(1)</script>');
    expect(out).toContain('&lt;script&gt;alert(1)&lt;/script&gt;&quot;');
  });
});

describe('HTML report accessibility (N4, WCAG 2.2 AA)', { timeout: 30_000 }, () => {
  let browser: Browser;

  beforeAll(async () => {
    browser = await launchOffline();
  });

  afterAll(async () => {
    await browser?.close();
  });

  it('catches a known violation (control: proves the check is not vacuous)', async () => {
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.setContent(
      '<!doctype html><html><head><title>x</title></head><body><main><button></button></main></body></html>',
    );
    const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
    await context.close();
    expect(results.violations.map((v) => v.id)).toEqual(expect.arrayContaining(['button-name', 'html-has-lang']));
  });

  it.each([
    ['desktop', 1280],
    ['mobile', 375],
  ])('has no axe-core violations on %s', async (_name, width) => {
    // AxeBuilder needs a page from an explicit context.
    const context = await browser.newContext({ viewport: { width, height: 800 } });
    const page = await context.newPage();
    await page.setContent(toHtml(report));
    const results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze();
    await context.close();
    expect(results.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
  });
});
