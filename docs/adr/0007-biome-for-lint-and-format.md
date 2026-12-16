# ADR-0007: Biome for lint and format

- Status: accepted
- Date: 2026-12-16

## Context

CI must lint and check formatting on every push. The project compiles with TypeScript 7, the native (Go) compiler. The usual choice, ESLint with typescript-eslint, builds on the TypeScript compiler's JavaScript API.

## Decision

Use Biome (`@biomejs/biome`, pinned to an exact version) for both lint and format, with its recommended rules. `npm run lint` runs `biome check .`; `npm run format` applies fixes. Test fixtures are excluded: they copy third-party banner markup on purpose (clickable `<span>`s, `document.cookie`), which the rules rightly flag.

## Consequences

- One dev dependency and one config file instead of ESLint, typescript-eslint, a formatter and their plugins.
- Biome parses TypeScript itself, so lint does not depend on which TypeScript compiler the project uses.
- Biome has no type-aware rules. Type errors are left to `tsc` (`npm run typecheck`), which already runs in CI with strict settings.
- The exact version pin keeps a Biome release from failing CI with new rules overnight; upgrades are deliberate.

## Alternatives

- ESLint with typescript-eslint: the most common setup and has type-aware rules, but adds several packages and its compatibility with the TypeScript 7 compiler would have to be checked first.
- No linter, `tsc` only: catches type errors but not unused code, suspicious patterns or inconsistent formatting.
