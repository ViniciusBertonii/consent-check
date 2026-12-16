import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { AuditResult } from '../src/audit.js';
import { DISCLAIMER, formatResult, main, parseCli } from '../src/cli.js';
import { launchOffline, startFixtureServer } from './helpers/fixtures.js';

describe('parseCli', () => {
  it('reads URLs given as arguments', async () => {
    expect(await parseCli(['https://a.es', 'http://b.es/x'])).toEqual({
      urls: ['https://a.es', 'http://b.es/x'],
      accept: false,
      out: '.',
    });
  });

  it('reads a file, skipping blank lines and comments', async () => {
    const file = join(tmpdir(), `consent-check-urls-${process.pid}.txt`);
    await writeFile(file, '# shops\nhttps://a.es\n\n  https://b.es  \n');
    expect((await parseCli(['--file', file, 'https://c.es'])).urls).toEqual([
      'https://c.es',
      'https://a.es',
      'https://b.es',
    ]);
  });

  it('reads --accept and --reject-selector', async () => {
    expect(await parseCli(['https://a.es', '--accept', '--reject-selector', '.no', '--out', 'reports'])).toEqual({
      urls: ['https://a.es'],
      accept: true,
      rejectSelector: '.no',
      out: 'reports',
    });
  });

  it.each([
    [[], 'No URL given'],
    [['example.com'], 'Not an http(s) URL: example.com'],
    [['ftp://example.com'], 'Not an http(s) URL: ftp://example.com'],
    [['--nope', 'https://a.es'], "Unknown option '--nope'"],
  ])('rejects %j', async (argv, message) => {
    await expect(parseCli(argv)).rejects.toThrow(message);
  });
});

describe('formatResult', () => {
  const finding = { kind: 'request', url: 'https://www.facebook.com/tr?id=1', host: 'www.facebook.com' } as const;
  const meta = { id: 'meta-pixel', vendor: 'Meta Pixel', category: 'marketing' } as const;
  const result: AuditResult = {
    url: 'https://shop.es/',
    finalUrl: 'https://shop.es/',
    banner: 'Cookiebot',
    reject: { requests: [], cookies: [], judged: [] },
    accept: null,
    before: {
      requests: [],
      cookies: [],
      judged: [
        { result: 'fail', rule: 'marketing', finding: { ...finding, classification: 'marketing', tracker: meta } },
        {
          result: 'fail',
          rule: 'unknown',
          finding: {
            kind: 'request',
            url: 'https://t.example.net/p.gif',
            host: 't.example.net',
            classification: 'unknown',
          },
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
    durationMs: 12_000,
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

  it('shows the banner and the "Reject all" phase', () => {
    const text = formatResult(result);
    expect(text).toMatch(/Banner detected \.+ Cookiebot/);
    expect(text).toMatch(/After "Reject all" \.+ no violations/);
    expect(text).not.toContain('After "Accept all"');
  });

  it('says when no banner was found and the reject phase was skipped', () => {
    const text = formatResult({ ...result, banner: null, reject: null });
    expect(text).toMatch(/Banner detected \.+ none found, "Reject all" skipped/);
    expect(text).not.toContain('After "Reject all"');
  });

  it('lists what fired after "Accept all"', () => {
    const text = formatResult({ ...result, accept: { trackers: [meta] } });
    expect(text).toMatch(/After "Accept all" \.+ Meta Pixel \(not part of the verdict\)/);
  });

  it('reports Consent Mode pings in their own line, not as violations', () => {
    expect(formatResult(result)).toMatch(
      /Consent Mode v2 \.+ 1 cookieless Google ping \(gcs=G100\), reported, not counted/,
    );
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

  // Every run writes its reports to a fresh temp folder, never into the project.
  async function run(argv: string[]) {
    let out = '';
    let err = '';
    const dir = await mkdtemp(join(tmpdir(), 'consent-check-'));
    const io = { out: { write: (s: string) => (out += s) }, err: { write: (s: string) => (err += s) } };
    const code = await main([...argv, '--out', dir], io, deps);
    return { code, out, err, dir };
  }

  it('writes report.json and report.html, including the sites it could not audit', async () => {
    const { dir, out } = await run([server.url('non-compliant.html'), 'https://unreachable.invalid/']);
    const json = JSON.parse(await readFile(join(dir, 'report.json'), 'utf8'));
    const html = await readFile(join(dir, 'report.html'), 'utf8');

    expect(json.audits.map((a: { verdict: string }) => a.verdict)).toEqual(['fail']);
    expect(json.errors.map((e: { url: string }) => e.url)).toEqual(['https://unreachable.invalid/']);
    expect(html).toContain('Could not audit');
    expect(out).toContain(join(dir, 'report.html'));
  });

  it('exits 2 when the reports cannot be written', async () => {
    const file = join(tmpdir(), `consent-check-not-a-dir-${process.pid}`);
    await writeFile(file, '');
    let err = '';
    const io = { out: { write: () => true }, err: { write: (s: string) => (err += s) } };
    expect(await main([server.url('compliant.html'), '--out', file], io, deps)).toBe(2);
    expect(err).toContain('Could not write the reports');
  });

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
