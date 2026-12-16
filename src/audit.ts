import type { Browser, LaunchOptions } from 'playwright';
import type { Catalogue } from './catalogue.js';
import {
  type CookieFinding,
  classifyCookie,
  classifyRequest,
  type RequestFinding,
  type TrackerRef,
} from './classify.js';
import { type Choice, findChoice } from './cmp.js';
import { type CollectOptions, collect } from './collector.js';
import { type Judged, judgePhase, type Verdict, verdictOf } from './verdict.js';

/** Audited pages are untrusted: keep Chromium's sandbox on (Playwright turns it off by default). */
export const LAUNCH_OPTIONS: LaunchOptions = { chromiumSandbox: true };

export interface AuditOptions extends CollectOptions {
  /** Also run the "Accept all" phase, to confirm the tags exist (F3). */
  accept?: boolean;
  /** CSS selector of the reject button, for banners no adapter recognises. */
  rejectSelector?: string;
}

export const DEFAULT_OPTIONS: AuditOptions = { windowMs: 5000, timeoutMs: 30_000 };

export interface PhaseResult {
  requests: RequestFinding[];
  cookies: CookieFinding[];
  judged: Judged[];
}

export interface AuditResult {
  url: string;
  finalUrl: string;
  /** What was clicked to reject: a platform name, "generic button" or "custom selector". Null when no banner appeared. */
  banner: string | null;
  before: PhaseResult;
  /** Null when no banner appeared, so there was nothing to reject. */
  reject: PhaseResult | null;
  /** Trackers seen after "Accept all". Null unless asked for, or when no banner appeared. Never affects the verdict. */
  accept: { trackers: TrackerRef[] } | null;
  verdict: Verdict;
  /** Wall-clock time of all phases, for N1. */
  durationMs: number;
}

/** Audits one URL. Each phase runs in a fresh browser context, so nothing carries over between phases or audits. */
export async function audit(
  browser: Browser,
  url: string,
  catalogue: Catalogue,
  options: AuditOptions = DEFAULT_OPTIONS,
): Promise<AuditResult> {
  const runPhase = async (choice?: Choice) => {
    const context = await browser.newContext({ acceptDownloads: false });
    try {
      const interaction = choice
        ? (page: Parameters<typeof findChoice>[0]) =>
            findChoice(page, choice, {
              timeoutMs: options.windowMs,
              ...(options.rejectSelector ? { rejectSelector: options.rejectSelector } : {}),
            })
        : undefined;
      const collected = await collect(context, url, options, interaction);
      const siteUrls = [url, collected.finalUrl];
      const requests = collected.requests.flatMap((u) => classifyRequest(catalogue, u, siteUrls) ?? []);
      const cookies = collected.cookies.map((c) => classifyCookie(catalogue, c));
      const phase: PhaseResult = { requests, cookies, judged: judgePhase({ requests, cookies }) };
      return { phase, finalUrl: collected.finalUrl, clicked: collected.clicked };
    } finally {
      await context.close();
    }
  };

  const started = performance.now();
  const before = await runPhase();
  const reject = await runPhase('reject');
  const banner = reject.clicked ?? null;
  const accept = options.accept && banner ? await runPhase('accept') : undefined;

  const rejectPhase = banner ? reject.phase : null;
  return {
    url,
    finalUrl: before.finalUrl,
    banner,
    before: before.phase,
    reject: rejectPhase,
    accept: accept?.clicked ? { trackers: trackersSeen(accept.phase) } : null,
    verdict: verdictOf([...before.phase.judged, ...(rejectPhase?.judged ?? [])]),
    durationMs: Math.round(performance.now() - started),
  };
}

/** Distinct marketing and analytics trackers, by first appearance. */
function trackersSeen({ requests, cookies }: PhaseResult): TrackerRef[] {
  const seen = new Map<string, TrackerRef>();
  for (const { tracker } of [...requests, ...cookies]) {
    if (tracker && (tracker.category === 'marketing' || tracker.category === 'analytics') && !seen.has(tracker.id)) {
      seen.set(tracker.id, tracker);
    }
  }
  return [...seen.values()];
}
