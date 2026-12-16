import { readFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { chromium, type Browser } from 'playwright';
import { audit, DEFAULT_OPTIONS, LAUNCH_OPTIONS, type AuditResult } from './audit.js';
import { loadCatalogue } from './catalogue.js';
import type { CollectOptions } from './collector.js';
import type { Judged } from './verdict.js';

export const USAGE = 'Usage: consent-check <url...> [--file urls.txt]';
export const DISCLAIMER =
  'Not legal advice: this is a technical check. A clean result does not prove a site is GDPR-compliant.';

interface Writer {
  write(text: string): unknown;
}

export interface Deps {
  launch: () => Promise<Browser>;
  options: CollectOptions;
}

const DEFAULT_DEPS: Deps = { launch: () => chromium.launch(LAUNCH_OPTIONS), options: DEFAULT_OPTIONS };

/**
 * Runs the CLI and returns the exit code: 1 if any site fails, otherwise 2 if any site
 * could not be audited or the arguments are wrong, otherwise 0 (pass or warning).
 */
export async function main(
  argv: string[],
  io: { out: Writer; err: Writer } = { out: process.stdout, err: process.stderr },
  deps: Deps = DEFAULT_DEPS,
): Promise<number> {
  if (argv.includes('--help') || argv.includes('-h')) {
    io.out.write(`${USAGE}\n`);
    return 0;
  }

  let urls: string[];
  try {
    urls = await readTargets(argv);
  } catch (error) {
    io.err.write(`${messageOf(error)}\n${USAGE}\n`);
    return 2;
  }

  let browser: Browser;
  try {
    browser = await deps.launch();
  } catch (error) {
    io.err.write(`Could not start Chromium: ${messageOf(error)}\nInstall it with: npx playwright install chromium\n`);
    return 2;
  }

  const catalogue = loadCatalogue();
  let failed = false;
  let errored = false;
  try {
    for (const url of urls) {
      try {
        const result = await audit(browser, url, catalogue, deps.options);
        io.out.write(formatResult(result));
        failed ||= result.verdict === 'fail';
      } catch (error) {
        errored = true;
        io.err.write(`Could not audit ${url}: ${messageOf(error)}\n\n`);
      }
    }
  } finally {
    await browser.close();
  }

  io.out.write(`${DISCLAIMER}\n`);
  if (failed) return 1;
  return errored ? 2 : 0;
}

/** URLs from the arguments and from `--file` (one per line, `#` for comments). Throws on anything that is not http(s). */
export async function readTargets(argv: string[]): Promise<string[]> {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: { file: { type: 'string', short: 'f' } },
  });
  const fromFile = values.file
    ? (await readFile(values.file, 'utf8'))
        .split('\n')
        .map((line) => line.trim())
        .filter((line) => line !== '' && !line.startsWith('#'))
    : [];

  const urls = [...positionals, ...fromFile];
  if (urls.length === 0) throw new Error('No URL given.');
  for (const url of urls) {
    if (!URL.canParse(url) || !['http:', 'https:'].includes(new URL(url).protocol)) {
      throw new Error(`Not an http(s) URL: ${url}`);
    }
  }
  return urls;
}

export function formatResult(result: AuditResult): string {
  const items = result.before.judged;
  const pings = items.filter((i) => i.rule === 'consent-mode-ping');
  const listed = items.filter((i) => i.rule !== 'consent-mode-ping');
  const fails = items.filter((i) => i.result === 'fail').length;
  const warnings = listed.length - fails;

  const lines = [`consent-check ${result.url}`, ''];
  const summary = [fails ? plural(fails, 'violation') : 'no violations', ...(warnings ? [plural(warnings, 'warning')] : [])];
  lines.push(`  ${dots('Before consent')} ${summary.join(', ')}`);
  for (const item of listed) lines.push(`    ${item.result === 'fail' ? '✗' : '!'} ${describe(item)}`);

  if (pings.length > 0) {
    const gcs = pings.map((p) => gcsOf(p)).find(Boolean);
    lines.push(`  ${dots('Consent Mode v2')} ${plural(pings.length, 'cookieless Google ping')}${gcs ? ` (gcs=${gcs})` : ''}, reported, not counted`);
  }

  const verdict = result.verdict.toUpperCase();
  const count = result.verdict === 'fail' ? fails : result.verdict === 'warning' ? items.length : 0;
  lines.push('', `  Verdict: ${verdict}${count ? ` (${count})` : ''}`, '', '');
  return lines.join('\n');
}

function describe({ finding, rule }: Judged): string {
  if (finding.kind === 'cookie') return `${`Cookie ${finding.name}`.padEnd(18)} ${finding.tracker?.vendor ?? ''}`;
  const { host, pathname } = new URL(finding.url);
  const label = finding.tracker?.vendor ?? 'Unknown';
  const note = rule === 'consent-mode-granted' ? `  Consent Mode says granted before any choice (gcs=${gcsOf({ finding })})` : '';
  return `${label.padEnd(18)} ${host}${pathname}${note}`;
}

function gcsOf({ finding }: Pick<Judged, 'finding'>): string | null {
  return finding.kind === 'request' ? new URL(finding.url).searchParams.get('gcs') : null;
}

function dots(label: string): string {
  return `${label} `.padEnd(24, '.');
}

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? '' : 's'}`;
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message.split('\n')[0]! : String(error);
}
