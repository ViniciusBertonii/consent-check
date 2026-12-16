// Aggregates a report.json from a smoke run into numbers only: no URL, host or company name is printed.
// Usage: node scripts/smoke-summary.ts <report.json>
import { readFileSync } from 'node:fs';
import type { Report } from '../src/report/json.js';
import type { Judged } from '../src/verdict.js';

const path = process.argv[2];
if (!path) throw new Error('Usage: node scripts/smoke-summary.ts <report.json>');
const report = JSON.parse(readFileSync(path, 'utf8')) as Report;
const audits = report.audits;
const n = audits.length;
const pct = (k: number) => (n ? `${Math.round((100 * k) / n)}%` : 'n/a');
const count = (test: (a: Report['audits'][number]) => boolean) => audits.filter(test).length;
const fired = (items: Judged[], id: string) => items.some((j) => j.result === 'fail' && j.finding.tracker?.id === id);
const marketing = (items: Judged[]) => items.some((j) => j.rule === 'marketing');

const banners = new Map<string, number>();
for (const a of audits) banners.set(a.banner ?? 'none found', (banners.get(a.banner ?? 'none found') ?? 0) + 1);

const durations = audits.map((a) => a.durationMs).sort((x, y) => x - y);
const median = durations.length ? (durations[Math.floor((durations.length - 1) / 2)] ?? 0) : 0;
const unknownHosts = new Set(
  audits
    .flatMap((a) => [a.before, ...(a.reject ? [a.reject] : [])])
    .flatMap((p) =>
      p.judged.flatMap((j) => (j.rule === 'unknown' && j.finding.kind === 'request' ? [j.finding.host] : [])),
    ),
);

const lines = [
  `Sites attempted ............ ${n + report.errors.length}`,
  `Audited .................... ${n}`,
  `Could not audit ............ ${report.errors.length}`,
  `Verdict fail ............... ${count((a) => a.verdict === 'fail')} (${pct(count((a) => a.verdict === 'fail'))})`,
  `Verdict warning ............ ${count((a) => a.verdict === 'warning')}`,
  `Verdict pass ............... ${count((a) => a.verdict === 'pass')}`,
  `Marketing before consent ... ${count((a) => marketing(a.before.judged))} (${pct(count((a) => marketing(a.before.judged)))})`,
  `Meta Pixel before consent .. ${count((a) => fired(a.before.judged, 'meta-pixel'))} (${pct(count((a) => fired(a.before.judged, 'meta-pixel')))})`,
  `Marketing after reject ..... ${count((a) => !!a.reject && marketing(a.reject.judged))}`,
  `Consent Mode pings ......... ${count((a) => [a.before, a.reject].some((p) => p?.judged.some((j) => j.rule === 'consent-mode-ping')))}`,
  `Granted by default ......... ${count((a) => [a.before, a.reject].some((p) => p?.judged.some((j) => j.rule === 'consent-mode-granted')))}`,
  `Banner handled ............. ${count((a) => a.banner !== null)} (${pct(count((a) => a.banner !== null))})`,
  `Banner by kind ............. ${[...banners].map(([k, v]) => `${k}: ${v}`).join(', ')}`,
  `Distinct unknown hosts ..... ${unknownHosts.size} (each one a fail; not checked by hand)`,
  `Audit time, median ......... ${(median / 1000).toFixed(1)} s`,
  `Audit time, max ............ ${((durations.at(-1) ?? 0) / 1000).toFixed(1)} s`,
];
console.log(lines.join('\n'));
