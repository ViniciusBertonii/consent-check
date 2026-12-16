import type { BrowserContext } from 'playwright';

export interface CollectOptions {
  /** How long to record after the `load` event (ADR-0005). */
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

/** Loads the page without interacting and records every request and cookie for a fixed window. */
export async function collect(context: BrowserContext, url: string, options: CollectOptions): Promise<Collected> {
  const requests: string[] = [];
  // Context-level, so requests from iframes and pop-ups count too.
  context.on('request', (request) => requests.push(request.url()));

  const page = await context.newPage();
  await page.goto(url, { waitUntil: 'load', timeout: options.timeoutMs });
  await page.waitForTimeout(options.windowMs);

  const cookies = (await context.cookies()).map(({ name, domain }) => ({ name, domain }));
  return { finalUrl: page.url(), requests, cookies };
}
