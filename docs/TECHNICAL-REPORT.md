# Technical report: consent-check

|        |                                                                                 |
| ------ | ------------------------------------------------------------------------------- |
| Author | Marcos Vinícius Bertoni                                                         |
| Scope  | Junior-level project, about 2 weeks                                             |
| Status | Reports done (M3). Sections marked _To measure_ are filled only with real data. |

## 1. Context

Marketing teams install tags through GTM, plugins and agencies. Nobody owns the question "what runs before consent?". Spain's AEPD and other EU regulators treat trackers firing before consent as an infringement of the ePrivacy rules (LSSI art. 22.2 in Spain). The tool targets marketers, developers and agencies that need a quick, repeatable check.

## 2. Requirements

### Functional

- F1. Audit one URL, or a list of URLs.
- F2. Classify each request as marketing / analytics / tag manager / necessary / unknown, using a versioned catalogue.
- F3. Compare three phases: _before interaction_, _after "Reject all"_ (including one reload) and, optionally, _after "Accept all"_ (to confirm that the tags exist at all). See [ADR-0005](adr/0005-observation-window-and-phases.md).
- F4. Parse Google Consent Mode v2 (`gcs`, `gcd`) and report cookieless pings in their own section.
- F5. Give a verdict (pass / warning / fail) following [ADR-0004](adr/0004-verdict-rules.md). Write HTML and JSON reports. Exit with code 1 when the verdict is fail.
- F6. Every report, HTML and JSON, states that it is not legal advice.

### Non-functional

- N1. One URL audited in under a target time on a regular connection (_to measure_).
- N2. Deterministic tests: no internet access needed in CI.
- N3. No data leaves the machine: no telemetry, no external API.
- N4. The HTML report meets WCAG 2.2 AA (checked with axe-core).
- N5. Reports hold no personal data and no cookie values (section 6).

### Out of scope

Legal compliance scoring, fingerprinting detection, server-side tracking (invisible from the browser) and mobile apps.

## 3. Architecture

```mermaid
flowchart LR
  CLI[cli.ts<br/>args, exit code] --> Runner[audit.ts<br/>Playwright session]
  Runner --> Phases[phases:<br/>before / reject / accept]
  Phases --> Collector[collector.ts<br/>requests + cookies]
  Runner --> CMP[cmp.ts<br/>banner selectors]
  Collector --> Classifier[classify.ts<br/>catalogue match]
  Classifier --> CM[consent-mode.ts<br/>gcs/gcd parser]
  CM --> Verdict[verdict.ts<br/>pass / warning / fail]
  Classifier --> Verdict
  Verdict --> Report[report/html.ts<br/>report/json.ts]
```

- **Catalogue** (`catalogue/trackers.json`, loaded and matched by `src/catalogue.ts`): vendor, category, URL patterns (host suffix plus optional path prefix, matched on whole segments) and cookie names (exact, or a prefix ending in `*`). It is data, not code, so other people can contribute patterns without touching logic ([ADR-0002](adr/0002-tracker-catalogue-as-data.md)).
- **CMP adapters** (`src/cmp.ts`): one row of selector data per consent platform, then a generic candidate that matches whole button labels in EN, ES and PT. `--reject-selector` covers banners neither recognises ([ADR-0006](adr/0006-consent-platforms-as-selectors.md)).
- **Phases** each use a fresh browser context, so state from one phase cannot leak into the next. Each phase records for a fixed window after the `load` event, not until "network idle" ([ADR-0005](adr/0005-observation-window-and-phases.md)).
- **Verdict**: pure function from classified requests and Consent Mode signals to pass / warning / fail ([ADR-0004](adr/0004-verdict-rules.md)).

## 4. Key decisions

| #                                                      | Decision                                                 | Why                                                                                                | Alternative rejected                                                                     |
| ------------------------------------------------------ | -------------------------------------------------------- | -------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| [ADR-0001](adr/0001-playwright-over-puppeteer.md)      | Playwright                                               | Cheap isolated contexts per phase, request and cookie APIs, Chromium/Firefox/WebKit behind one API | Puppeteer (contexts less ergonomic for this use), plain HTTP client (runs no JavaScript) |
| [ADR-0002](adr/0002-tracker-catalogue-as-data.md)      | Tracker catalogue as JSON data                           | Easy to review and extend, testable on its own                                                     | Regexes hard-coded in classes                                                            |
| [ADR-0003](adr/0003-local-fixture-sites.md)            | Local fixture sites for tests                            | Deterministic CI; real sites change every day                                                      | Testing against live sites                                                               |
| [ADR-0004](adr/0004-verdict-rules.md)                  | Verdict rules                                            | Only marketing and unknown requests fail; analytics and cookieless Consent Mode pings warn         | Fail on any third-party request                                                          |
| [ADR-0005](adr/0005-observation-window-and-phases.md)  | Fixed observation window, reload after rejecting         | Catches delayed tags and choices applied on the next page view                                     | `networkidle` (discouraged by Playwright, misses timers)                                 |
| [ADR-0006](adr/0006-consent-platforms-as-selectors.md) | Consent platforms as selector data, generic labels after | One line per platform; deterministic order                                                         | One code module per platform                                                             |
| [ADR-0007](adr/0007-biome-for-lint-and-format.md)      | Biome for lint and format                                | One tool, independent of the TypeScript 7 compiler                                                 | ESLint with typescript-eslint                                                            |

## 5. Testing strategy

| Level                      | What                                                                                                                   | Tool                      |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------- | ------------------------- |
| Unit                       | URL → tracker matching, Consent Mode parser, verdict rules, report rendering                                           | Vitest                    |
| Integration                | Full audit on fixture sites served locally: compliant, non-compliant, Consent Mode, one per supported consent platform | Vitest + Playwright       |
| Accessibility              | HTML report at 1280 px and 375 px, plus a control page with known violations                                           | axe-core                  |
| Smoke (manual, outside CI) | 20 public sites                                                                                                        | script `scripts/smoke.ts` |

Coverage target: 80% of lines in `src/` (_to measure_).

## 6. Security and privacy

- Audited pages are untrusted. The browser runs headless with Chromium's sandbox on (`chromiumSandbox: true`; Playwright's default is off), downloads are refused (`acceptDownloads: false`; Playwright's default accepts them) and no credentials are used. Navigation has an explicit 30 s timeout.
- The HTML report escapes every string that came from an audited site (URLs, hosts, cookie names, error messages), so a hostile URL cannot inject markup. It loads no scripts, styles, fonts or images from the network.
- Tracker requests carry personal data in their URLs: the Meta Pixel sends the `_fbp` cookie value as `fbp=` and can send hashed e-mails as `ud[em]`. Reports therefore keep the host, the path and an allow-list of query parameters (such as `ev`, `tid`, `gcs`, `gcd`). Full URLs and cookie values are never stored; cookies are kept by name only.

## 7. Results

_To measure after M3:_ audit time per URL, the precision of the catalogue on the smoke set, and the number of CMPs handled automatically.

## 8. Limitations and next steps

- Banners behind iframes, in closed shadow roots or with unusual markup may need a manual selector (`--reject-selector`); iframes are not reached at all.
- Only the banner's first layer is handled: a "Reject all" behind a "Settings" button is not clicked, and the reject phase is reported as skipped.
- `gcs` and `gcd` are not documented by Google. The parser follows public reverse-engineering and can break when Google changes the format.
- Whether cookieless Consent Mode pings need consent is legally debated. The tool reports them as a warning and takes no side.
- Trackers served from the site's own subdomain (for example server-side GTM at `metrics.example.com`) are not matched by host. They show up as unknown at best.
- Tags that fire later than the observation window (5 s by default) are missed.
- Only cookies are collected. Trackers that write to `localStorage` or `sessionStorage` before consent are not detected.
- Consent platform fixtures copy each platform's markup at one point in time. Real banners change, so an adapter can pass its tests and still fail on a live site. The smoke run in M4 is the check for that.
- The Chromium sandbox can fail to start on Linux hosts that restrict user namespaces. The CI workflow lifts that restriction on the runner (`kernel.apparmor_restrict_unprivileged_userns=0`); it has not run on GitHub yet.
- `--out` overwrites `report.html` and `report.json` in the target folder.
- Next: Firefox and WebKit runs, scheduled monitoring and a diff between two audits.
