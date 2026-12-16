import type { AuditResult, PhaseResult } from '../audit.js';
import type { Judged, Rule } from '../verdict.js';
import type { Report } from './json.js';

const RULES: Record<Rule, string> = {
  marketing: 'Marketing tracker',
  unknown: 'Unrecognised third party',
  analytics: 'Analytics',
  'consent-mode-granted': 'Consent Mode says granted before any choice',
  'consent-mode-ping': 'Cookieless Consent Mode ping',
};

const VERDICTS = { pass: '✓ Pass', warning: '! Warning', fail: '✗ Fail' } as const;

/** Self-contained, accessible HTML report. Everything that came from an audited site is escaped. */
export function toHtml(report: Report): string {
  const date = report.generatedAt.slice(0, 16).replace('T', ' ');
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>consent-check report</title>
<style>${STYLE}</style>
</head>
<body>
<main>
<h1>consent-check report</h1>
<p class="meta">Generated ${esc(date)} UTC by consent-check ${esc(report.version)}</p>
<p class="note" role="note">${esc(report.disclaimer)}</p>
${summary(report)}
${report.audits.map((a, i) => site(a, i)).join('\n')}
${errors(report)}
</main>
</body>
</html>
`;
}

function summary({ audits }: Report): string {
  if (audits.length === 0) return '';
  const rows = audits
    .map((a, i) => {
      const { fails, warnings } = counts(a);
      return `<tr><th scope="row"><a href="#site-${i}">${esc(a.url)}</a></th><td>${verdict(a)}</td><td>${fails}</td><td>${warnings}</td><td>${esc(a.banner ?? 'None found')}</td></tr>`;
    })
    .join('\n');
  return `<section aria-labelledby="summary">
<h2 id="summary">Summary</h2>
${table('Verdict per site', ['Site', 'Verdict', 'Violations', 'Warnings', 'Consent banner'], rows)}
</section>`;
}

function site(a: AuditResult, i: number): string {
  const pings = [a.before, ...(a.reject ? [a.reject] : [])].flatMap((p) =>
    p.judged.filter((j) => j.rule === 'consent-mode-ping'),
  );
  return `<section aria-labelledby="site-${i}">
<h2 id="site-${i}">${esc(a.url)}</h2>
<p>Verdict: ${verdict(a)} · audited in ${Math.round(a.durationMs / 1000)} s${a.finalUrl !== a.url ? ` · ended up at ${esc(a.finalUrl)}` : ''}</p>
<p>${a.banner ? `Consent banner: ${esc(a.banner)}` : 'No consent banner found, so “Reject all” was not tested.'}</p>
${phase('Before consent', a.before, `before-${i}`)}
${a.reject ? phase('After “Reject all”', a.reject, `reject-${i}`) : ''}
${pings.length ? consentMode(pings, i) : ''}
${a.accept ? accept(a, i) : ''}
</section>`;
}

function phase(title: string, p: PhaseResult, id: string): string {
  const listed = p.judged.filter((j) => j.rule !== 'consent-mode-ping');
  if (listed.length === 0) return `<h3 id="${id}">${title}</h3>\n<p>No violations or warnings.</p>`;
  const rows = listed
    .map(
      (j) =>
        `<tr><td>${result(j)}</td><th scope="row">${esc(what(j))}</th><td>${esc(where(j))}</td><td>${RULES[j.rule]}</td></tr>`,
    )
    .join('\n');
  return `<h3 id="${id}">${title}</h3>\n${table(title, ['Result', 'What', 'Where', 'Rule'], rows)}`;
}

function consentMode(pings: Judged[], i: number): string {
  const items = pings
    .map(({ finding }) => {
      if (finding.kind !== 'request' || !finding.consentMode) return '';
      const cm = finding.consentMode;
      const gcs = new URL(finding.url).searchParams.get('gcs');
      const signals = [
        `ad_storage: ${cm.adStorage}`,
        `analytics_storage: ${cm.analyticsStorage}`,
        ...(cm.gcd ? [`ad_user_data: ${cm.gcd.adUserData}`, `ad_personalization: ${cm.gcd.adPersonalization}`] : []),
      ];
      return `<li>${esc(finding.host)}${gcs ? ` (gcs=${esc(gcs)})` : ''}: ${signals.map(esc).join(', ')}</li>`;
    })
    .join('\n');
  return `<h3 id="consent-mode-${i}">Consent Mode v2</h3>
<p>Cookieless pings sent while consent was denied. Reported as a warning, not as a violation: whether they need consent is still debated.</p>
<ul>${items}</ul>`;
}

function accept(a: AuditResult, i: number): string {
  const trackers = a.accept?.trackers ?? [];
  const list = trackers.length
    ? `<ul>${trackers.map((t) => `<li>${esc(t.vendor)}</li>`).join('')}</ul>`
    : '<p>No tracker fired.</p>';
  return `<h3 id="accept-${i}">After “Accept all”</h3>\n<p>Not part of the verdict: confirms which tags the site has.</p>\n${list}`;
}

function errors({ errors }: Report): string {
  if (errors.length === 0) return '';
  return `<section aria-labelledby="errors">
<h2 id="errors">Could not audit</h2>
<ul>${errors.map((e) => `<li>${esc(e.url)}: ${esc(e.message)}</li>`).join('')}</ul>
</section>`;
}

function table(caption: string, headers: string[], rows: string): string {
  // Focusable, labelled scroll region: wide tables stay usable on small screens and by keyboard.
  return `<div class="scroll" role="region" aria-label="${esc(caption)}" tabindex="0">
<table><caption>${esc(caption)}</caption>
<thead><tr>${headers.map((h) => `<th scope="col">${h}</th>`).join('')}</tr></thead>
<tbody>${rows}</tbody></table></div>`;
}

function counts(a: AuditResult) {
  const items = [a.before, ...(a.reject ? [a.reject] : [])].flatMap((p) => p.judged);
  const fails = items.filter((i) => i.result === 'fail').length;
  return { fails, warnings: items.length - fails };
}

function verdict(a: AuditResult): string {
  return `<span class="v v-${a.verdict}">${VERDICTS[a.verdict]}</span>`;
}

function result(j: Judged): string {
  return `<span class="v v-${j.result}">${j.result === 'fail' ? '✗ Fail' : '! Warning'}</span>`;
}

function what({ finding }: Judged): string {
  return finding.kind === 'cookie' ? `Cookie ${finding.name}` : (finding.tracker?.vendor ?? 'Unknown');
}

function where({ finding }: Judged): string {
  if (finding.kind === 'cookie') return finding.domain;
  const { host, pathname } = new URL(finding.url);
  return `${host}${pathname}`;
}

const ENTITIES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

function esc(text: string): string {
  return text.replace(/[&<>"']/g, (c) => ENTITIES[c] ?? c);
}

const STYLE = `
:root{color-scheme:light;font-family:system-ui,sans-serif;line-height:1.5;color:#1a1a1a;background:#fff}
main{max-width:60rem;margin:0 auto;padding:1rem}
h1{font-size:1.75rem}h2{font-size:1.3rem;margin-top:2.5rem;overflow-wrap:anywhere}h3{font-size:1.05rem;margin-top:1.5rem}
.meta{color:#4a4a4a}
.note{border-left:4px solid #1a1a1a;padding:.5rem .75rem;background:#f3f3f3}
.scroll{overflow-x:auto}
.scroll:focus{outline:2px solid #1a1a1a;outline-offset:2px}
table{border-collapse:collapse;width:100%;min-width:32rem}
caption{text-align:left;font-weight:600;padding:.25rem 0}
th,td{text-align:left;padding:.4rem .5rem;border-bottom:1px solid #c8c8c8;vertical-align:top;overflow-wrap:anywhere}
thead th{border-bottom:2px solid #1a1a1a}
a{color:#0b4f9c}
.v{font-weight:700;white-space:nowrap}
.v-fail{color:#a1001f}.v-warning{color:#7a4a00}.v-pass{color:#1a6b2e}
`;
