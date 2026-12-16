import { writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { AuditResult } from '../src/audit.js';
import { DISCLAIMER, formatResult, main, readTargets } from '../src/cli.js';
import { launchOffline, startFixtureServer } from './helpers/fixtures.js';

describe('readTargets', () => {
  it('reads URLs given as arguments', async () => {
    expect(await readTargets(['https://a.es', 'http://b.es/x'])).toEqual(['https://a.es', 'http://b.es/x']);
  });

  it('reads a file, skipping blank lines and comments', async () => {
    const file = join(tmpdir(), `consent-check-urls-${process.pid}.txt`);
    await writeFile(file, '# shops\nhttps://a.es\n\n  https://b.es  \n');
    expect(await readTargets(['--file', file, 'https://c.es'])).toEqual(['https://c.es', 'https://a.es', 'https://b.es']);
  });

  it.each([
    [[], 'No URL given'],
    [['example.com'], 'Not an http(s) URL: example.com'],
    [['ftp://example.com'], 'Not an http(s) URL: ftp://example.com'],
    [['--nope', 'https://a.es'], "Unknown option '--nope'"],
  ])('rejects %j', async (argv, message) => {
    await expect(readTargets(argv)).rejects.toThrow(message);
  });
});

describe('formatResult', () => {
  const finding = { kind: 'request', url: 'https://www.facebook.com/tr?id=1', host: 'www.facebook.com' } as const;
  const meta = { id: 'meta-pixel', vendor: 'Meta Pixel', category: 'marketing' } as const;
  const result: AuditResult = {
    url: 'https://shop.es/',
    finalUrl: 'https://shop.es/',
    before: {
      requests: [],
      cookies: [],
      judged: [
        { result: 'fail', rule: 'marketing', finding: { ...finding, classification: 'marketing', tracker: meta } },
        {
          result: 'fail',
          rule: 'unknown',
          finding: { kind: 'request', url: 'https://t.example.net/p.gif', host: 't.example.net', classification: 'unknown' },
        },
        {
          result: 'fail',
          rule: 'marketing',
          finding: { kind: 'cookie', name: '_fbp', domain: 'shop.es', classification: 'marketing', tracker: meta },
        },
        {
          result: 'warning',
          rule: 'consent-mode-ping',
          finding: {
            kind: 'request',
            url: 'https://www.google-analytics.com/g/collect?gcs=G100',
            host: 'www.google-analytics.com',
            classification: 'analytics',
          },
        },
      ],
    },
    verdict: 'fail',
  };

  it('lists each finding with its vendor and where it went', () => {
    const text = formatResult(result);
    expect(text).toContain('consent-check https://shop.es/');
    expect(text).toMatch(/Before consent \.+ 3 violations/);
    expect(text).toMatch(/✗ Meta Pixel +www\.facebook\.com\/tr/);
    expect(text).toMatch(/✗ Unknown +t\.example\.net\/p\.gif/);
    expect(text).toMatch(/✗ Cookie _fbp +Meta Pixel/);
    expect(text).toContain('Verdict: FAIL (3)');
  });

  it('reports Consent Mode pings in their own line, not as violations', () => {
    expect(formatResult(result)).toMatch(/Consent Mode v2 \.+ 1 cookieless Google ping \(gcs=G100\), reported, not counted/);
  });

  it('says so when nothing was found', () => {
    const clean: AuditResult = { ...result, before: { ...result.before, judged: [] }, verdict: 'pass' };
    const text = formatResult(clean);
    expect(text).toMatch(/Before consent \.+ no violations/);
    expect(text).toContain('Verdict: PASS');
    expect(text).not.toContain('Consent Mode v2');
  });
});

describe('main', { timeout: 60_000 }, () => {
  let server: Awaited<ReturnType<typeof startFixtureServer>>;
  const deps = { launch: launchOffline, options: { windowMs: 500, timeoutMs: 10_000 } };

  beforeAll(async () => {
    server = await startFixtureServer();
  });

  afterAll(async () => {
    await server?.close();
  });

  async function run(argv: string[]) {
    let out = '';
    let err = '';
    const io = { out: { write: (s: string) => (out += s) }, err: { write: (s: string) => (err += s) } };
    const code = await main(argv, io, deps);
    return { code, out, err };
  }

  it('exits 1 when a site fails, and always prints the disclaimer', async () => {
    const { code, out } = await run([server.url('non-compliant.html'), server.url('compliant.html')]);
    expect(code).toBe(1);
    expect(out).toContain('Verdict: FAIL');
    expect(out).toContain('Verdict: PASS');
    expect(out).toContain(DISCLAIMER);
  });

  it('exits 0 on a pass or a warning', async () => {
    const { code, out } = await run([server.url('compliant.html'), server.url('consent-mode.html')]);
    expect(code).toBe(0);
    expect(out).toContain('Verdict: WARNING (1)');
  });

  it('exits 2 when a site cannot be audited', async () => {
    const { code, err } = await run(['https://unreachable.invalid/']);
    expect(code).toBe(2);
    expect(err).toContain('Could not audit https://unreachable.invalid/');
  });

  it('exits 2 with usage on bad arguments', async () => {
    const { code, err } = await run([]);
    expect(code).toBe(2);
    expect(err).toContain('Usage: consent-check');
  });

  it('prints usage and exits 0 on --help', async () => {
    const { code, out } = await run(['--help']);
    expect(code).toBe(0);
    expect(out).toContain('Usage: consent-check');
  });

  it('exits 2 with an install hint when Chromium cannot start', async () => {
    let err = '';
    const io = { out: { write: () => true }, err: { write: (s: string) => (err += s) } };
    const failing = { ...deps, launch: () => Promise.reject(new Error('no browser')) };
    expect(await main(['https://a.es'], io, failing)).toBe(2);
    expect(err).toContain('npx playwright install chromium');
  });
});
