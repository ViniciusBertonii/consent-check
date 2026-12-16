import type { BrowserContext, Page } from 'playwright';

export interface CollectOptions {
  /** How long to record after the `load` event, and after a click (ADR-0005). Also how long to wait for a banner. */
  windowMs: number;
  /** Navigation timeout. Playwright's own default can be "no timeout". */
  timeoutMs: number;
}

export interface Collected {
  /** Where the page ended up after redirects. */
  finalUrl: string;
  requests: string[];
  /** Names and domains only: cookie values never leave this function. */
  cookies: { name: string; domain: string }[];
}

/** Finds something to click on the loaded page, or undefined if there is nothing. */
export type Interaction = (page: Page) => Promise<{ name: string; click: () => Promise<void> } | undefined>;

/**
 * Loads the page and records requests and cookies for a fixed window.
 * With no interaction, that is the whole phase ("before consent").
 * With one, only what happens after the click counts: it records for the window, reloads (many sites apply
 * a choice only on the next page view), records again, and keeps the requests and the cookies that are new
 * since the click. Returns `clicked: undefined` when the interaction found nothing to click.
 */
export async function collect(
  context: BrowserContext,
  url: string,
  options: CollectOptions,
  interaction?: Interaction,
): Promise<Collected & { clicked?: string }> {
  const requests: string[] = [];
  // Context-level, so requests from iframes and pop-ups count too.
  context.on('request', (request) => requests.push(request.url()));
  const cookieNames = async () => (await context.cookies()).map(({ name, domain }) => ({ name, domain }));

  const page = await context.newPage();
  const response = await page.goto(url, { waitUntil: 'load', timeout: options.timeoutMs });
  // An error page is not the site: auditing it would report a false pass. This tool does not bypass bot protection.
  if (response && response.status() >= 400) {
    throw new Error(`HTTP ${response.status()}: the page was not served (bot protection is a common cause)`);
  }

  if (!interaction) {
    await page.waitForTimeout(options.windowMs);
    return { finalUrl: page.url(), requests, cookies: await cookieNames() };
  }

  const target = await interaction(page);
  if (target === undefined) return { finalUrl: page.url(), requests: [], cookies: [] };

  // Mark before clicking: a tag fired inside the click handler counts as "after".
  const firstRequest = requests.length;
  const cookiesBefore = new Set((await cookieNames()).map((c) => c.name));
  await target.click();
  await page.waitForTimeout(options.windowMs);
  await page.reload({ waitUntil: 'load', timeout: options.timeoutMs });
  await page.waitForTimeout(options.windowMs);

  const cookies = (await cookieNames()).filter((c) => !cookiesBefore.has(c.name));
  return { finalUrl: page.url(), requests: requests.slice(firstRequest), cookies, clicked: target.name };
}
