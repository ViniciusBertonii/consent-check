import type { Browser, LaunchOptions } from 'playwright';
import type { Catalogue } from './catalogue.js';
import { classifyCookie, classifyRequest, type CookieFinding, type RequestFinding } from './classify.js';
import { collect, type CollectOptions } from './collector.js';
import { judgePhase, verdictOf, type Judged, type Verdict } from './verdict.js';

/** Audited pages are untrusted: keep Chromium's sandbox on (Playwright turns it off by default). */
export const LAUNCH_OPTIONS: LaunchOptions = { chromiumSandbox: true };

export const DEFAULT_OPTIONS: CollectOptions = { windowMs: 5000, timeoutMs: 30_000 };

export interface PhaseResult {
  requests: RequestFinding[];
  cookies: CookieFinding[];
  judged: Judged[];
}

export interface AuditResult {
  url: string;
  finalUrl: string;
  before: PhaseResult;
  verdict: Verdict;
}

/** Audits one URL in a fresh browser context, so nothing carries over from an earlier audit. */
export async function audit(
  browser: Browser,
  url: string,
  catalogue: Catalogue,
  options: CollectOptions = DEFAULT_OPTIONS,
): Promise<AuditResult> {
  const context = await browser.newContext({ acceptDownloads: false });
  try {
    const collected = await collect(context, url, options);
    const siteUrls = [url, collected.finalUrl];
    const requests = collected.requests.flatMap((u) => classifyRequest(catalogue, u, siteUrls) ?? []);
    const cookies = collected.cookies.map((c) => classifyCookie(catalogue, c));
    const judged = judgePhase({ requests, cookies });
    return { url, finalUrl: collected.finalUrl, before: { requests, cookies, judged }, verdict: verdictOf(judged) };
  } finally {
    await context.close();
  }
}
