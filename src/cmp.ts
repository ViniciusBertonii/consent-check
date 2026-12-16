import type { Locator, Page } from 'playwright';

export type Choice = 'reject' | 'accept';

/** A consent platform's first-layer buttons, as CSS selectors (comma lists allowed). */
export interface CmpAdapter {
  name: string;
  reject: string;
  accept: string;
}

// First-layer button ids of each platform's standard banner. Playwright's CSS locators pierce
// open shadow DOM, which Usercentrics uses.
export const ADAPTERS: CmpAdapter[] = [
  { name: 'OneTrust', reject: '#onetrust-reject-all-handler', accept: '#onetrust-accept-btn-handler' },
  {
    name: 'Cookiebot',
    reject: '#CybotCookiebotDialogBodyButtonDecline',
    accept: '#CybotCookiebotDialogBodyLevelButtonLevelOptinAllowAll, #CybotCookiebotDialogBodyButtonAccept',
  },
  { name: 'Didomi', reject: '#didomi-notice-disagree-button', accept: '#didomi-notice-agree-button' },
  { name: 'CookieYes', reject: '.cky-btn-reject', accept: '.cky-btn-accept' },
  {
    name: 'Usercentrics',
    reject: '[data-testid="uc-deny-all-button"]',
    accept: '[data-testid="uc-accept-all-button"]',
  },
  { name: 'Complianz', reject: '.cmplz-btn.cmplz-deny', accept: '.cmplz-btn.cmplz-accept' },
];

// Whole-label matches only, so "Reject" never hits "Reject selected purposes" by accident. EN, ES, PT.
const LABELS: Record<Choice, RegExp> = {
  reject:
    /^\s*(reject|reject all|reject all cookies|decline|decline all|refuse all|rechazar|rechazar todo|rechazar todas|rechazar cookies|rechazar todas las cookies|denegar|rejeitar|rejeitar todos|rejeitar tudo|recusar|recusar todos|recusar tudo)\s*$/i,
  accept:
    /^\s*(accept|accept all|accept all cookies|allow all|agree|aceptar|aceptar todo|aceptar todas|aceptar cookies|aceptar todas las cookies|permitir todas|aceitar|aceitar todos|aceitar tudo)\s*$/i,
};

const POLL_MS = 250;

export interface Target {
  name: string;
  click: () => Promise<void>;
}

export interface ClickOptions {
  /** How long to wait for a banner to appear. */
  timeoutMs: number;
  /** User-given selector (`--reject-selector`): when set, it is the only one tried for "reject". */
  rejectSelector?: string;
}

/**
 * Waits for a consent banner and returns its reject or accept button, without clicking it, so the caller can
 * start counting before the click (a tag fired inside the click handler must count as "after").
 * Candidates are tried in a fixed order (known platforms, then generic button labels), so the result is deterministic.
 * Returns undefined when no banner appeared in time.
 */
export async function findChoice(page: Page, choice: Choice, options: ClickOptions): Promise<Target | undefined> {
  const candidates = candidatesFor(page, choice, options.rejectSelector);
  const deadline = Date.now() + options.timeoutMs;
  do {
    for (const { name, locator } of candidates) {
      const visible = locator.filter({ visible: true }).first();
      if (await visible.isVisible()) {
        return { name, click: () => visible.click({ timeout: options.timeoutMs }) };
      }
    }
    await page.waitForTimeout(POLL_MS);
  } while (Date.now() < deadline);
  return undefined;
}

function candidatesFor(page: Page, choice: Choice, rejectSelector?: string): { name: string; locator: Locator }[] {
  if (choice === 'reject' && rejectSelector)
    return [{ name: 'custom selector', locator: page.locator(rejectSelector) }];
  const label = LABELS[choice];
  return [
    ...ADAPTERS.map((a) => ({ name: a.name, locator: page.locator(a[choice]) })),
    {
      name: 'generic button',
      locator: page.getByRole('button', { name: label }).or(page.getByRole('link', { name: label })),
    },
  ];
}
