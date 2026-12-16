import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { type Browser, chromium } from 'playwright';
import { LAUNCH_OPTIONS } from '../../src/audit.js';

const FIXTURES = new URL('../fixtures/', import.meta.url);

/** Serves test/fixtures/ on 127.0.0.1 with a random port. */
export async function startFixtureServer() {
  const server = createServer(async (req, res) => {
    const name = new URL(req.url ?? '/', 'http://x').pathname.slice(1);
    try {
      if (name === 'blocked.html') {
        res.writeHead(403, { 'content-type': 'text/html' }).end('<!doctype html><title>Access denied</title>');
        return;
      }
      if (!/^[a-z-]+\.(html|js)$/.test(name)) throw new Error('not a fixture');
      const body = await readFile(new URL(name, FIXTURES));
      res.writeHead(200, { 'content-type': name.endsWith('.js') ? 'text/javascript' : 'text/html' }).end(body);
    } catch {
      res.writeHead(404).end();
    }
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  return {
    url: (page: string) => `http://127.0.0.1:${port}/${page}`,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

/**
 * Chromium with every hostname except 127.0.0.1 resolving to "not found" (ADR-0003):
 * tracker requests are still issued and recorded, but nothing leaves the machine.
 */
export function launchOffline(): Promise<Browser> {
  return chromium.launch({ ...LAUNCH_OPTIONS, args: ['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'] });
}
