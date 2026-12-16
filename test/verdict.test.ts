import { describe, expect, it } from 'vitest';
import type { Category } from '../src/catalogue.js';
import type { CookieFinding, RequestFinding } from '../src/classify.js';
import type { ConsentMode } from '../src/consent-mode.js';
import { judgePhase, verdictOf } from '../src/verdict.js';

const TRACKERS = {
  meta: { id: 'meta-pixel', vendor: 'Meta Pixel', category: 'marketing' },
  ga4: { id: 'ga4', vendor: 'Google Analytics 4', category: 'analytics' },
  ads: { id: 'google-ads', vendor: 'Google Ads', category: 'marketing' },
  gtm: { id: 'google-tag', vendor: 'Google Tag Manager', category: 'tag-manager' },
  cmp: { id: 'cookiebot', vendor: 'Cookiebot', category: 'necessary' },
  search: { id: 'site-search', vendor: 'Site search', category: 'functional' },
} as const;

type TrackerKey = keyof typeof TRACKERS;

function request(key: TrackerKey, consentMode?: ConsentMode): RequestFinding {
  const tracker = TRACKERS[key];
  return {
    kind: 'request',
    url: `https://${key}.example/x`,
    host: `${key}.example`,
    classification: tracker.category,
    tracker,
    ...(consentMode ? { consentMode } : {}),
  };
}

function untracked(classification: 'unknown' | 'first-party', host: string): RequestFinding {
  return { kind: 'request', url: `https://${host}/x`, host, classification };
}

function cookie(name: string, key?: TrackerKey): CookieFinding {
  if (!key) return { kind: 'cookie', name, domain: 'shop.es', classification: 'unknown' };
  const tracker = TRACKERS[key];
  return { kind: 'cookie', name, domain: 'shop.es', classification: tracker.category as Category, tracker };
}

const DENIED: ConsentMode = { adStorage: 'denied', analyticsStorage: 'denied' };
const rulesOf = (requests: RequestFinding[], cookies: CookieFinding[] = []) =>
  judgePhase({ requests, cookies }).map((j) => [j.result, j.rule]);

describe('judgePhase: requests (ADR-0004)', () => {
  it('fails a marketing request', () => {
    expect(rulesOf([request('meta')])).toEqual([['fail', 'marketing']]);
  });

  it('warns on an unknown third-party request (ADR-0008)', () => {
    expect(rulesOf([untracked('unknown', 'tracker.example.net')])).toEqual([['warning', 'unknown']]);
  });

  it('warns on an analytics request', () => {
    expect(rulesOf([request('ga4')])).toEqual([['warning', 'analytics']]);
  });

  it('does not count tag managers, necessary, functional or first-party requests', () => {
    expect(
      rulesOf([request('gtm'), request('cmp'), request('search'), untracked('first-party', 'cdn.shop.es')]),
    ).toEqual([]);
  });
});

describe('judgePhase: Consent Mode', () => {
  it('warns on a denied cookieless ping, in its own rule', () => {
    expect(rulesOf([request('ads', DENIED)])).toEqual([['warning', 'consent-mode-ping']]);
  });

  it('fails a ping that says consent was granted before the user chose', () => {
    const granted: ConsentMode = { adStorage: 'denied', analyticsStorage: 'granted' };
    expect(rulesOf([request('ga4', granted)])).toEqual([['fail', 'consent-mode-granted']]);
  });

  it('judges a denied ping by its category when that tracker also set a cookie', () => {
    expect(rulesOf([request('ads', DENIED)], [cookie('_gcl_au', 'ads')])).toEqual([
      ['fail', 'marketing'],
      ['fail', 'marketing'],
    ]);
    expect(rulesOf([request('ga4', DENIED)], [cookie('_ga', 'ga4')])).toEqual([
      ['warning', 'analytics'],
      ['warning', 'analytics'],
    ]);
  });

  it('fails a Google marketing request with no Consent Mode parameters', () => {
    expect(rulesOf([request('ads')])).toEqual([['fail', 'marketing']]);
  });
});

describe('judgePhase: cookies', () => {
  it('fails a marketing cookie and warns on an analytics cookie', () => {
    expect(rulesOf([], [cookie('_fbp', 'meta'), cookie('_ga', 'ga4')])).toEqual([
      ['fail', 'marketing'],
      ['warning', 'analytics'],
    ]);
  });

  it('does not count an unknown cookie (the request that set it is judged instead)', () => {
    expect(rulesOf([], [cookie('PHPSESSID')])).toEqual([]);
  });
});

describe('judgePhase: duplicates', () => {
  it('reports a tracker once per rule, however many requests it sends', () => {
    expect(rulesOf([request('meta'), request('meta'), request('meta')])).toEqual([['fail', 'marketing']]);
  });

  it('reports each unknown host once', () => {
    const items = rulesOf([
      untracked('unknown', 'a.example.net'),
      untracked('unknown', 'a.example.net'),
      untracked('unknown', 'b.example.net'),
    ]);
    expect(items).toEqual([
      ['warning', 'unknown'],
      ['warning', 'unknown'],
    ]);
  });
});

describe('verdictOf', () => {
  it('passes with nothing found', () => {
    expect(verdictOf([])).toBe('pass');
  });

  it('is the worst result found', () => {
    expect(verdictOf(judgePhase({ requests: [request('ga4')], cookies: [] }))).toBe('warning');
    expect(verdictOf(judgePhase({ requests: [request('ga4'), request('meta')], cookies: [] }))).toBe('fail');
  });
});
