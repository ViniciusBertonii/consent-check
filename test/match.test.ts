import { describe, expect, it } from 'vitest';
import { type Catalogue, matchCookie, matchRequest } from '../src/catalogue.js';

const catalogue: Catalogue = {
  version: 1,
  trackers: [
    {
      id: 'meta-pixel',
      vendor: 'Meta Pixel',
      category: 'marketing',
      patterns: [{ host: 'facebook.com', path: '/tr' }, { host: 'connect.facebook.net' }],
      cookies: ['_fbp'],
    },
    {
      id: 'ga4',
      vendor: 'Google Analytics 4',
      category: 'analytics',
      patterns: [{ host: 'google-analytics.com' }],
      cookies: ['_ga', '_ga_*'],
    },
  ],
};

const idOf = (url: string) => matchRequest(catalogue, url)?.id;

describe('matchRequest: host suffix', () => {
  it('matches the exact host', () => {
    expect(idOf('https://facebook.com/tr?id=1&ev=PageView')).toBe('meta-pixel');
  });

  it('matches a subdomain', () => {
    expect(idOf('https://www.facebook.com/tr?id=1')).toBe('meta-pixel');
    expect(idOf('https://region1.google-analytics.com/g/collect')).toBe('ga4');
  });

  it('does not match a host that only ends with the same letters', () => {
    expect(idOf('https://notfacebook.com/tr')).toBeUndefined();
  });

  it('ignores host case', () => {
    expect(idOf('https://WWW.FACEBOOK.COM/tr')).toBe('meta-pixel');
  });

  it('matches any path when the pattern has none', () => {
    expect(idOf('https://connect.facebook.net/en_US/fbevents.js')).toBe('meta-pixel');
  });
});

describe('matchRequest: path prefix', () => {
  it('matches the path and anything below it', () => {
    expect(idOf('https://facebook.com/tr/')).toBe('meta-pixel');
    expect(idOf('https://facebook.com/tr/extra')).toBe('meta-pixel');
  });

  it('does not match a longer path segment', () => {
    expect(idOf('https://facebook.com/track')).toBeUndefined();
  });

  it('does not match another path on the same host', () => {
    expect(idOf('https://www.facebook.com/login')).toBeUndefined();
  });
});

describe('matchRequest: input it cannot read', () => {
  it('returns undefined for an invalid URL', () => {
    expect(idOf('not a url')).toBeUndefined();
  });

  it('returns undefined for a URL with no host', () => {
    expect(idOf('data:image/gif;base64,R0lGOD')).toBeUndefined();
  });
});

describe('matchCookie', () => {
  const cookieId = (name: string) => matchCookie(catalogue, name)?.id;

  it('matches an exact name', () => {
    expect(cookieId('_fbp')).toBe('meta-pixel');
    expect(cookieId('_ga')).toBe('ga4');
  });

  it('matches a prefix written with a trailing *', () => {
    expect(cookieId('_ga_ABC123')).toBe('ga4');
  });

  it('does not treat an exact name as a prefix', () => {
    expect(cookieId('_fbp_extra')).toBeUndefined();
  });

  it('returns undefined for an unknown cookie', () => {
    expect(cookieId('session_id')).toBeUndefined();
  });
});
