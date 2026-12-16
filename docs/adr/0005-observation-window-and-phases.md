# ADR-0005: Fixed observation window and a reload after rejecting

- Status: accepted
- Date: 2026-12-16

## Context

"Before any interaction" needs an end point. Some tags fire seconds after the page loads, from a timer or after a script loads lazily. Some sites also apply a "Reject all" choice only on the next page view, so tags already on the page keep firing until then.

Playwright's `waitUntil: 'networkidle'` is marked as discouraged in its documentation, and pages with polling or long-lived connections may never go idle.

## Decision

- Each phase waits for the `load` event, then records for a fixed window. The default is 5 seconds, a starting value to tune with the smoke run in M4.
- The _after "Reject all"_ phase waits up to one window for a banner, records for the window after the click, then reloads the page and records for the window again. Both recordings count toward the verdict. Counting starts just before the click, so a tag fired inside the click handler counts; cookies count when they are new since the click (ones set earlier are judged in the _before_ phase).
- When no banner appears, the reject phase is skipped and reported as such. It does not change the verdict.
- The _after "Accept all"_ phase follows the same steps and only confirms that the tags exist.

## Consequences

- Tags delayed by less than the window are caught. Tags delayed by more are missed; this is listed as a limitation.
- Every phase has a known duration, which keeps the audit time predictable.
- The reload catches sites that keep tracking until the next page view, which a check right after the click would miss.

## Alternatives

- `networkidle`: discouraged by Playwright, ends too early on quiet pages and never on chatty ones.
- Waiting for a specific tracker request: only works when we already know what to expect, which is the opposite of an audit.
