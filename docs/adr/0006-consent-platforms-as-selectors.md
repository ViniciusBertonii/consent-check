# ADR-0006: Consent platform adapters as selector data

- Status: accepted
- Date: 2026-12-16
- Supersedes: the "one module per consent platform" note in the M0 technical report

## Context

The audit must find a consent banner and click "Reject all" (or "Accept all"). The six supported platforms (OneTrust, Cookiebot, Didomi, CookieYes, Usercentrics, Complianz) each render a first-layer banner with stable button ids or classes. Sites without a known platform often use plain buttons labelled "Reject all", "Rechazar todo" or "Rejeitar todos".

## Decision

- Each platform is a row of data in `src/cmp.ts`: a name, a CSS selector for the reject button and one for the accept button. No per-platform code.
- After the known platforms comes a generic candidate: any button or link whose accessible name is exactly one of a list of reject (or accept) labels in English, Spanish and Portuguese. Whole-label matches only, so "Reject" never hits "Reject selected purposes".
- `--reject-selector <css>` replaces all candidates for the reject phase, for banners neither recognises.
- Candidates are polled in that fixed order every 250 ms until one is visible or the observation window ends. The fixed order keeps the result deterministic when two candidates match.
- Finding and clicking are separate steps, so the collector starts counting before the click. A tag fired inside the click handler counts as "after the choice".

## Consequences

- Supporting a new platform is one line of data plus a fixture page.
- Playwright's CSS locators pierce open shadow DOM, which covers Usercentrics. Banners inside iframes (for example Sourcepoint) and closed shadow roots are not reached.
- Only the first layer is handled. A banner whose "Reject all" sits behind a "Settings" button is not rejected, and the reject phase is reported as skipped. Spain's AEPD guidance expects rejecting to be as easy as accepting on the first layer, so this should be the less common case on Spanish sites; the M4 smoke run will show how common it is.
- Platform markup changes over time. Fixtures copy it at one point in time (ADR-0003).

## Alternatives

- One module per platform with `detect(page)` and `rejectAll(page)`: more flexible (multi-step flows), but six modules of near-identical code for what is, today, one selector each.
- Text matching only: simpler, but misses icon buttons and banners in languages outside the list, and is less precise than ids.
