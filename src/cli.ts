import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { type Browser, chromium } from 'playwright';
import {
  type AuditOptions,
  type AuditResult,
  audit,
  DEFAULT_OPTIONS,
  LAUNCH_OPTIONS,
  type PhaseResult,
} from './audit.js';
import { loadCatalogue } from './catalogue.js';
import type { CollectOptions } from './collector.js';
import { toHtml } from './report/html.js';
import { type AuditError, buildReport, DISCLAIMER, toJson } from './report/json.js';
import type { Judged } from './verdict.js';

export { DISCLAIMER };

export const USAGE =
  'Usage: consent-check <url...> [--file urls.txt] [--accept] [--reject-selector <css>] [--out <dir>]';

interface Writer {
  write(text: string): unknown;
}

export interface Deps {
  launch: () => Promise<Browser>;
  options: CollectOptions;
}

const DEFAULT_DEPS: Deps = { launch: () => chromium.launch(LAUNCH_OPTIONS), options: DEFAULT_OPTIONS };

/**
 * Runs the CLI, writes report.json and report.html to `--out` (default: the current folder, overwriting them),
 * and returns the exit code: 1 if any site fails, otherwise 2 if any site could not be audited, the reports
 * could not be written or the arguments are wrong, otherwise 0 (pass or warning).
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

  let cli: Cli;
  try {
    cli = await parseCli(argv);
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
  const options: AuditOptions = {
    ...deps.options,
    accept: cli.accept,
    ...(cli.rejectSelector ? { rejectSelector: cli.rejectSelector } : {}),
  };
  const results: AuditResult[] = [];
  const errors: AuditError[] = [];
  try {
    for (const url of cli.urls) {
      try {
        const result = await audit(browser, url, catalogue, options);
        io.out.write(formatResult(result));
        results.push(result);
      } catch (error) {
        errors.push({ url, message: messageOf(error) });
        io.err.write(`Could not audit ${url}: ${messageOf(error)}\n\n`);
      }
    }
  } finally {
    await browser.close();
  }

  let reportFailed = false;
  try {
    const report = buildReport(results, errors);
    await mkdir(cli.out, { recursive: true });
    await writeFile(join(cli.out, 'report.json'), toJson(report));
    await writeFile(join(cli.out, 'report.html'), toHtml(report));
    io.out.write(`Reports: ${join(cli.out, 'report.html')}, ${join(cli.out, 'report.json')}\n`);
  } catch (error) {
    reportFailed = true;
    io.err.write(`Could not write the reports: ${messageOf(error)}\n`);
  }

  io.out.write(`${DISCLAIMER}\n`);
  if (results.some((r) => r.verdict === 'fail')) return 1;
  return errors.length > 0 || reportFailed ? 2 : 0;
}

export interface Cli {
  urls: string[];
  accept: boolean;
  rejectSelector?: string;
  out: string;
}

/** URLs from the arguments and from `--file` (one per line, `#` for comments), plus the flags. Throws on anything that is not http(s). */
export async function parseCli(argv: string[]): Promise<Cli> {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      file: { type: 'string', short: 'f' },
      accept: { type: 'boolean', default: false },
      'reject-selector': { type: 'string' },
      out: { type: 'string', default: '.' },
    },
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
  const rejectSelector = values['reject-selector'];
  return { urls, accept: values.accept, out: values.out, ...(rejectSelector ? { rejectSelector } : {}) };
}

export function formatResult(result: AuditResult): string {
  const phases = [result.before, ...(result.reject ? [result.reject] : [])];
  const items = phases.flatMap((p) => p.judged);
  const pings = items.filter((i) => i.rule === 'consent-mode-ping');
  const fails = items.filter((i) => i.result === 'fail').length;

  const lines = [`consent-check ${result.url}`, ''];
  lines.push(`  ${dots('Banner detected')} ${result.banner ?? 'none found, "Reject all" skipped'}`);
  lines.push(...phaseLines('Before consent', result.before));
  if (result.reject) lines.push(...phaseLines('After "Reject all"', result.reject));
  if (result.accept) {
    const names = result.accept.trackers.map((t) => t.vendor).join(', ') || 'no tracker';
    lines.push(`  ${dots('After "Accept all"')} ${names} (not part of the verdict)`);
  }
  if (pings.length > 0) {
    const gcs = pings.map((p) => gcsOf(p)).find(Boolean);
    lines.push(
      `  ${dots('Consent Mode v2')} ${plural(pings.length, 'cookieless Google ping')}${gcs ? ` (gcs=${gcs})` : ''}, reported, not counted`,
    );
  }

  const count = result.verdict === 'fail' ? fails : result.verdict === 'warning' ? items.length : 0;
  lines.push('', `  Verdict: ${result.verdict.toUpperCase()}${count ? ` (${count})` : ''}`, '', '');
  return lines.join('\n');
}

function phaseLines(label: string, phase: PhaseResult): string[] {
  const listed = phase.judged.filter((i) => i.rule !== 'consent-mode-ping');
  const fails = listed.filter((i) => i.result === 'fail').length;
  const warnings = listed.length - fails;
  const summary = [
    fails ? plural(fails, 'violation') : 'no violations',
    ...(warnings ? [plural(warnings, 'warning')] : []),
  ];
  return [
    `  ${dots(label)} ${summary.join(', ')}`,
    ...listed.map((item) => `    ${item.result === 'fail' ? '✗' : '!'} ${describe(item)}`),
  ];
}

function describe({ finding, rule }: Judged): string {
  if (finding.kind === 'cookie') return `${`Cookie ${finding.name}`.padEnd(18)} ${finding.tracker?.vendor ?? ''}`;
  const { host, pathname } = new URL(finding.url);
  const label = finding.tracker?.vendor ?? 'Unknown';
  const note =
    rule === 'consent-mode-granted' ? `  Consent Mode says granted before any choice (gcs=${gcsOf({ finding })})` : '';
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
  return error instanceof Error ? (error.message.split('\n', 1)[0] ?? error.message) : String(error);
}
