import { describe, expect, it } from 'vitest';
import { loadCatalogue } from '../src/catalogue.js';
import { classifyCookie, classifyRequest, redactUrl } from '../src/classify.js';

const catalogue = loadCatalogue();
const site = ['https://www.shop.es/'];

describe('redactUrl (N5: no personal data in reports)', () => {
  it('keeps host, path and allow-listed parameters only', () => {
    const url = 'https://www.facebook.com/tr?id=123&ev=PageView&fbp=fb.1.1700000000.42&ud[em]=abc123';
    expect(redactUrl(url)).toBe('https://www.facebook.com/tr?id=123&ev=PageView');
  });

  it('keeps Consent Mode parameters', () => {
    const url = 'https://region1.google-analytics.com/g/collect?v=2&tid=G-ABC&cid=555.666&gcs=G100&gcd=11p1p1p1p5';
    expect(redactUrl(url)).toBe('https://region1.google-analytics.com/g/collect?tid=G-ABC&gcs=G100&gcd=11p1p1p1p5');
  });

  it('drops the question mark when nothing is kept', () => {
    expect(redactUrl('https://tracker.example.net/p?uid=42')).toBe('https://tracker.example.net/p');
  });

  it('drops the fragment', () => {
    expect(redactUrl('https://cdn.example.net/a.js#user=42')).toBe('https://cdn.example.net/a.js');
  });
});

describe('classifyRequest', () => {
  it('uses the catalogue category and tracker', () => {
    const finding = classifyRequest(catalogue, 'https://www.facebook.com/tr?id=1&ev=PageView', site);
    expect(finding).toMatchObject({
      kind: 'request',
      host: 'www.facebook.com',
      classification: 'marketing',
      tracker: { id: 'meta-pixel', vendor: 'Meta Pixel' },
    });
  });

  it('stores the redacted URL, never the original', () => {
    const finding = classifyRequest(catalogue, 'https://www.facebook.com/tr?id=1&fbp=fb.1.2.3', site);
    expect(finding?.url).toBe('https://www.facebook.com/tr?id=1');
  });

  it('attaches Consent Mode signals', () => {
    const finding = classifyRequest(catalogue, 'https://www.google-analytics.com/g/collect?gcs=G100', site);
    expect(finding?.consentMode).toEqual({ adStorage: 'denied', analyticsStorage: 'denied' });
  });

  it('treats a subdomain of the audited site as first-party', () => {
    expect(classifyRequest(catalogue, 'https://cdn.shop.es/app.js', site)?.classification).toBe('first-party');
  });

  it('treats every audited URL as first-party, so a redirect target counts too', () => {
    const urls = ['https://shop.com/', 'https://www.shop.es/'];
    expect(classifyRequest(catalogue, 'https://shop.com/a.js', urls)?.classification).toBe('first-party');
    expect(classifyRequest(catalogue, 'https://img.shop.es/a.png', urls)?.classification).toBe('first-party');
  });

  it('uses the public suffix list, so two sites under co.uk are different parties', () => {
    const finding = classifyRequest(catalogue, 'https://other.co.uk/p.js', ['https://shop.co.uk/']);
    expect(finding?.classification).toBe('unknown');
  });

  it('compares IP hosts exactly', () => {
    const local = ['http://127.0.0.1:4000/'];
    expect(classifyRequest(catalogue, 'http://127.0.0.1:4000/a.js', local)?.classification).toBe('first-party');
    expect(classifyRequest(catalogue, 'http://10.0.0.1/a.js', local)?.classification).toBe('unknown');
  });

  it('marks an unrecognised third-party request as unknown', () => {
    const finding = classifyRequest(catalogue, 'https://tracker.example.net/p.gif', site);
    expect(finding).toMatchObject({ classification: 'unknown', host: 'tracker.example.net' });
    expect(finding?.tracker).toBeUndefined();
  });

  it.each(['data:image/gif;base64,R0lGOD', 'blob:https://www.shop.es/1', 'chrome-extension://abc/x.js', 'nonsense'])(
    'ignores %s',
    (url) => {
      expect(classifyRequest(catalogue, url, site)).toBeUndefined();
    },
  );
});

describe('classifyCookie', () => {
  it('uses the catalogue category and tracker', () => {
    expect(classifyCookie(catalogue, { name: '_fbp', domain: '.shop.es' })).toEqual({
      kind: 'cookie',
      name: '_fbp',
      domain: '.shop.es',
      classification: 'marketing',
      tracker: { id: 'meta-pixel', vendor: 'Meta Pixel', category: 'marketing' },
    });
  });

  it('marks an unrecognised cookie as unknown', () => {
    expect(classifyCookie(catalogue, { name: 'PHPSESSID', domain: 'www.shop.es' })).toEqual({
      kind: 'cookie',
      name: 'PHPSESSID',
      domain: 'www.shop.es',
      classification: 'unknown',
    });
  });
});
