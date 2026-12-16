# ADR-0002: Tracker catalogue as JSON data

- Status: accepted
- Date: 2026-12-16

## Context

The tool must recognise requests from Meta, Google, TikTok, LinkedIn, Microsoft, Pinterest, Hotjar, Clarity and more. Vendors add endpoints over time, and contributors who know a tracker may not know the codebase.

## Decision

Keep the catalogue in `catalogue/trackers.json`. Each entry has a vendor, a category (`marketing`, `analytics`, `tag-manager`, `necessary`), URL patterns and cookie names. The code only loads the file and matches against it. A unit test checks that every entry has the required fields and a known category.

## Consequences

- Adding a tracker is a one-file change with no TypeScript involved.
- The catalogue can be reviewed and tested on its own: each entry gets at least one sample URL in the tests.
- Patterns are limited to what the matcher supports (host and path). Anything more complex needs a matcher change first.

## Alternatives

- Regexes hard-coded in classes, one class per vendor: more flexible, but every new tracker needs a code change and a release.
- A third-party list (for example a public tracker database): broad, but its categories do not map to consent rules, and its licence and update cycle are outside our control.
