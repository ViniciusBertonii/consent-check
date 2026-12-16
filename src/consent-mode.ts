export type ConsentState = 'granted' | 'denied' | 'unset';

export interface GcsSignals {
  adStorage: ConsentState;
  analyticsStorage: ConsentState;
}

export interface GcdSignals extends GcsSignals {
  adUserData: ConsentState;
  adPersonalization: ConsentState;
}

export interface ConsentMode extends GcsSignals {
  /** Best effort: Consent Mode v2 signals from the undocumented `gcd` parameter. Shown in reports, never used by the verdict. */
  gcd?: GcdSignals;
}

const gcsState = (c: string | undefined): ConsentState => (c === '1' ? 'granted' : c === '0' ? 'denied' : 'unset');

/** `gcs=G1<ad_storage><analytics_storage>`, each `1` granted, `0` denied, `-` not set. */
export function parseGcs(value: string): GcsSignals | undefined {
  const match = /^G1([01-])([01-])$/.exec(value);
  if (!match) return undefined;
  return { adStorage: gcsState(match[1]), analyticsStorage: gcsState(match[2]) };
}

// Final state of each letter in `gcd`, from public reverse-engineering (Google does not document it).
// Letters mix the default and the update, e.g. r = denied by default then granted by update.
const GCD_STATE: Record<string, ConsentState> = {
  l: 'unset',
  p: 'denied',
  q: 'denied',
  m: 'denied',
  u: 'denied',
  t: 'granted',
  r: 'granted',
  n: 'granted',
  v: 'granted',
};

/** `gcd=1<d><ad_storage><d><analytics_storage><d><ad_user_data><d><ad_personalization>...` */
export function parseGcd(value: string): GcdSignals | undefined {
  const match = /^1\d([a-z])\d([a-z])\d([a-z])\d([a-z])/.exec(value);
  if (!match) return undefined;
  const [adStorage, analyticsStorage, adUserData, adPersonalization] = match.slice(1).map((c) => GCD_STATE[c]);
  if (!adStorage || !analyticsStorage || !adUserData || !adPersonalization) return undefined;
  return { adStorage, analyticsStorage, adUserData, adPersonalization };
}

/** Consent Mode signals of a Google request, or undefined when it carries none. */
export function consentModeOf(url: string): ConsentMode | undefined {
  if (!URL.canParse(url)) return undefined;
  const params = new URL(url).searchParams;
  const gcs = parseGcs(params.get('gcs') ?? '');
  if (!gcs || (gcs.adStorage === 'unset' && gcs.analyticsStorage === 'unset')) return undefined;
  const gcd = parseGcd(params.get('gcd') ?? '');
  return gcd ? { ...gcs, gcd } : gcs;
}
