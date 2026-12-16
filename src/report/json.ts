import { readFileSync } from 'node:fs';
import type { AuditResult } from '../audit.js';

export const DISCLAIMER =
  'Not legal advice: this is a technical check. A clean result does not prove a site is GDPR-compliant.';

export interface AuditError {
  url: string;
  message: string;
}

export interface Report {
  tool: 'consent-check';
  /** Bumped when the shape changes in a way that breaks readers. */
  schemaVersion: 1;
  version: string;
  generatedAt: string;
  disclaimer: string;
  audits: AuditResult[];
  errors: AuditError[];
}

// Same relative path from src/report/ (tests) and dist/report/ (published package).
const PACKAGE_URL = new URL('../../package.json', import.meta.url);

export function buildReport(audits: AuditResult[], errors: AuditError[], now = new Date()): Report {
  const { version } = JSON.parse(readFileSync(PACKAGE_URL, 'utf8')) as { version: string };
  return {
    tool: 'consent-check',
    schemaVersion: 1,
    version,
    generatedAt: now.toISOString(),
    disclaimer: DISCLAIMER,
    audits,
    errors,
  };
}

export function toJson(report: Report): string {
  return `${JSON.stringify(report, null, 2)}\n`;
}
