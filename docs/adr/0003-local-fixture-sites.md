# ADR-0003: Local fixture sites for integration tests

- Status: accepted
- Date: 2026-12-16

## Context

Integration tests must run a full audit: load a page, find a banner, click "Reject all" and classify the traffic. Real sites change their tags and banners without notice, and CI may have no internet access.

## Decision

Integration tests start a local HTTP server and audit small fixture sites under `test/fixtures/`:

- a compliant site (no tracker before consent),
- a non-compliant site (Meta Pixel and TikTok before consent),
- a Consent Mode site (cookieless Google pings),
- one site per supported consent platform, copying that platform's banner markup (added with the adapters in M2).

Fixture pages call the real tracker URLs (`https://www.facebook.com/tr?...`). The test browser starts with `--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1`, so every hostname except the local server fails to resolve. The browser still issues each request, and the collector records it, so the classifier sees real URLs while nothing leaves the machine. The audit code has no test-only branch: only the browser launch differs.

## Consequences

- The same input always gives the same result, so a red CI run means a real regression.
- Tests are fast and work offline.
- Fixtures copy banner markup at one point in time. When a platform changes its markup, the adapter can pass its tests and still fail on live sites. The manual smoke run on 20 public sites (M4) catches that drift.

## Alternatives

- Testing against live sites: realistic, but results change daily and CI becomes flaky.
- Recorded traffic (HAR replay): realistic, but recordings hold third-party code and personal data, and are hard to edit when a test needs a new case.
