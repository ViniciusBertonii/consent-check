import type { CookieFinding, RequestFinding } from './classify.js';

export type Result = 'fail' | 'warning';
export type Verdict = 'pass' | Result;
export type Rule = 'marketing' | 'unknown' | 'analytics' | 'consent-mode-granted' | 'consent-mode-ping';

export interface Judged {
  finding: RequestFinding | CookieFinding;
  result: Result;
  rule: Rule;
}

export interface PhaseFindings {
  requests: RequestFinding[];
  cookies: CookieFinding[];
}

/** Applies ADR-0004 to one phase. Each tracker (or unknown host, or cookie) is reported once per rule. */
export function judgePhase({ requests, cookies }: PhaseFindings): Judged[] {
  const trackersWithCookies = new Set(cookies.flatMap((c) => (c.tracker ? [c.tracker.id] : [])));
  const judged = new Map<string, Judged>();
  const add = (finding: Judged['finding'], judgement: Pick<Judged, 'result' | 'rule'> | undefined, key: string) => {
    const id = `${judgement?.rule}:${key}`;
    if (judgement && !judged.has(id)) judged.set(id, { finding, ...judgement });
  };

  for (const r of requests) {
    add(r, judgeRequest(r, trackersWithCookies), `request:${r.tracker?.id ?? r.host}`);
  }
  for (const c of cookies) {
    // An unknown cookie is not judged: the request that set it already is.
    add(c, c.tracker ? byCategory(c.classification) : undefined, `cookie:${c.name}`);
  }
  return [...judged.values()];
}

export function verdictOf(items: Judged[]): Verdict {
  if (items.some((i) => i.result === 'fail')) return 'fail';
  return items.length > 0 ? 'warning' : 'pass';
}

function judgeRequest(r: RequestFinding, trackersWithCookies: Set<string>) {
  const cm = r.consentMode;
  if (cm) {
    if (cm.adStorage === 'granted' || cm.analyticsStorage === 'granted') {
      return { result: 'fail', rule: 'consent-mode-granted' } as const;
    }
    if (!trackersWithCookies.has(r.tracker?.id ?? '')) {
      return { result: 'warning', rule: 'consent-mode-ping' } as const;
    }
  }
  return byCategory(r.classification);
}

function byCategory(classification: RequestFinding['classification']) {
  switch (classification) {
    case 'marketing':
      return { result: 'fail', rule: 'marketing' } as const;
    // Warns, not fails (ADR-0008): most unknown hosts in the M4 smoke run were CDNs and widgets.
    case 'unknown':
      return { result: 'warning', rule: 'unknown' } as const;
    case 'analytics':
      return { result: 'warning', rule: 'analytics' } as const;
    default:
      return undefined;
  }
}
