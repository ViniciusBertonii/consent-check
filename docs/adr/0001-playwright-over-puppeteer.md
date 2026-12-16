# ADR-0001: Playwright for browser automation

- Status: accepted
- Date: 2026-12-15 (alternatives corrected 2026-12-16)

## Context

The audit loads untrusted pages, records every request and cookie, and repeats this in separate phases (before consent, after rejection, after acceptance) with no shared state.

## Decision

Use Playwright (Chromium by default).

## Consequences

- `browser.newContext()` gives each phase a clean profile at almost no cost.
- `page.on('request')` and `context.cookies()` cover all the data we need.
- Firefox and WebKit become a flag, not a rewrite.
- Tests run on Vitest, not on Playwright's own test runner: the CLI is a Node program, and Vitest covers both unit and integration tests with one tool.
- The dependency is heavy (browser download). This is acceptable for a CLI and a CI action.

## Alternatives

- Puppeteer: also drives Chrome and Firefox (Firefox through WebDriver BiDi), so browser support was not the deciding factor. Playwright's per-context isolation and its WebKit support fit the phase model better.
- An HTTP client without a browser: cannot run JavaScript tags, so the results would be wrong.
