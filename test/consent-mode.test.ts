import { describe, expect, it } from 'vitest';
import { consentModeOf, parseGcd, parseGcs } from '../src/consent-mode.js';

describe('parseGcs', () => {
  it('reads both storages as denied', () => {
    expect(parseGcs('G100')).toEqual({ adStorage: 'denied', analyticsStorage: 'denied' });
  });

  it('reads both storages as granted', () => {
    expect(parseGcs('G111')).toEqual({ adStorage: 'granted', analyticsStorage: 'granted' });
  });

  it('reads ad_storage first and analytics_storage second', () => {
    expect(parseGcs('G101')).toEqual({ adStorage: 'denied', analyticsStorage: 'granted' });
    expect(parseGcs('G110')).toEqual({ adStorage: 'granted', analyticsStorage: 'denied' });
  });

  it('reads "-" as not set', () => {
    expect(parseGcs('G1--')).toEqual({ adStorage: 'unset', analyticsStorage: 'unset' });
  });

  it.each(['', 'G10', 'G1000', 'X100', 'G102', 'g100'])('rejects %j', (value) => {
    expect(parseGcs(value)).toBeUndefined();
  });
});

describe('parseGcd (best effort, undocumented format)', () => {
  it('reads denied states', () => {
    expect(parseGcd('11p1p1p1p5')).toEqual({
      adStorage: 'denied',
      analyticsStorage: 'denied',
      adUserData: 'denied',
      adPersonalization: 'denied',
    });
  });

  it('reads the final state when a default was updated', () => {
    // r = denied by default, granted by update; u = granted by default, denied by update
    expect(parseGcd('13r3r3u3u5')).toEqual({
      adStorage: 'granted',
      analyticsStorage: 'granted',
      adUserData: 'denied',
      adPersonalization: 'denied',
    });
  });

  it('reads "l" as not set', () => {
    expect(parseGcd('13l3l3l3l1')?.adStorage).toBe('unset');
  });

  it.each(['', 'garbage', '13z3z3z3z5', '13p3p'])('rejects %j', (value) => {
    expect(parseGcd(value)).toBeUndefined();
  });
});

describe('consentModeOf', () => {
  const collect = 'https://region1.google-analytics.com/g/collect?v=2&tid=G-ABC';

  it('reads gcs and gcd from the query string', () => {
    expect(consentModeOf(`${collect}&gcs=G100&gcd=11p1p1p1p5`)).toEqual({
      adStorage: 'denied',
      analyticsStorage: 'denied',
      gcd: {
        adStorage: 'denied',
        analyticsStorage: 'denied',
        adUserData: 'denied',
        adPersonalization: 'denied',
      },
    });
  });

  it('leaves gcd out when it is missing or unreadable', () => {
    expect(consentModeOf(`${collect}&gcs=G100`)).toEqual({ adStorage: 'denied', analyticsStorage: 'denied' });
    expect(consentModeOf(`${collect}&gcs=G100&gcd=garbage`)).toEqual({
      adStorage: 'denied',
      analyticsStorage: 'denied',
    });
  });

  it('returns undefined when there is no Consent Mode signal', () => {
    expect(consentModeOf(collect)).toBeUndefined();
    expect(consentModeOf(`${collect}&gcs=G1--`)).toBeUndefined();
    expect(consentModeOf(`${collect}&gcs=bad`)).toBeUndefined();
    expect(consentModeOf('not a url')).toBeUndefined();
  });
});
