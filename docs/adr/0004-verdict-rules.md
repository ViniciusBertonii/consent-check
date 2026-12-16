# ADR-0004: Verdict rules

- Status: accepted, amended by ADR-0008 (unknown third parties warn)
- Date: 2026-12-16

## Context

The tool exits with code 1 so it can block a CI pipeline. That only works if "fail" has an exact definition. The catalogue sorts requests into categories, and Google Consent Mode adds cookieless pings whose legal status is debated.

## Decision

The verdict covers the _before interaction_ and _after "Reject all"_ phases. The _after "Accept all"_ phase never changes it.

| What fires                                                                                                      | Result                                                  |
| --------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| `marketing` request or cookie                                                                                   | **fail**                                                |
| Request the catalogue does not recognise, to a third-party host (outside the audited site's registrable domain) | **warning** (was fail; changed by ADR-0008)             |
| `analytics` request or cookie                                                                                   | **warning**                                             |
| Google request with Consent Mode saying consent is **denied**, and no cookie from that tracker set              | **warning**, in its own "Consent Mode" section          |
| Google request with Consent Mode saying consent is **granted** before the user chose                            | **fail** (wrong defaults)                               |
| Google marketing request with no Consent Mode parameters                                                        | **fail**                                                |
| `tag-manager` (GTM loading on its own)                                                                          | not counted                                             |
| `necessary`, or first-party requests                                                                            | not counted                                             |
| Cookie the catalogue does not recognise                                                                         | not counted (the request that set it is judged instead) |

Each tracker, unknown host or cookie is reported once per rule, however many requests it sends. The overall verdict is the worst result found. Exit code: 1 for fail, 0 for warning or pass (2 is reserved for "could not audit").

## Consequences

- A site using Consent Mode correctly in advanced mode passes with a warning, instead of failing on every Google ping. A site with granted-by-default Consent Mode fails.
- Unknown third-party requests failed in the first version. The M4 smoke run showed mostly false positives (CDNs, widgets), so ADR-0008 turned them into warnings. Each one is still listed in the report.
- Analytics warns instead of failing. Spain's AEPD generally expects consent for analytics too, so the report flags it clearly; a future `--strict` flag could turn warnings into failures.

## Alternatives

- Fail on any third-party request before consent: simple, but fails nearly every site, including correct Consent Mode setups and CDNs.
- Ignore Consent Mode pings: hides traffic that does reach Google and whose legal status is open.
