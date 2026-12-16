# ADR-0008: Calibration after the first smoke run

- Status: accepted, pending the author's review
- Date: 2026-12-16
- Amends: [ADR-0004](0004-verdict-rules.md) (unknown third parties)

## Context

The M4 smoke run audited 20 public Spanish online shops with the M3 build. Results are kept in aggregate only. Three problems showed up:

1. **Error pages were audited as if they were the site.** 15 of the 20 home pages answered the headless browser with HTTP 403 or 405, which points to bot protection. The audit recorded the error page, found no tracker and no banner, and reported a pass for sites it never saw.
2. **Every failing verdict came from the "unknown third party" rule.** 12 of 20 sites failed, none for a catalogued marketing tracker. The 57 distinct unknown hosts were mostly CDNs, web fonts, captchas, payments, site search and review widgets, plus a few real trackers missing from the catalogue (a second Google Ads host, a second Microsoft UET host, affiliate networks, Adobe).
3. Some third parties are neither tracking nor strictly necessary: site search, reviews, size advisors, accessibility widgets, web fonts.

## Decision

- **A main document with HTTP status 400 or above stops the audit** with an error ("could not audit", exit code 2). It is never reported as a pass. The tool does not try to get past bot protection (for example by disguising its user agent): it is meant for sites whose owners run it, and they can allow it through their own protection.
- **Unknown third-party requests warn instead of failing.** A CI gate that fails on CDNs gets switched off. Catalogued marketing trackers, granted-by-default Consent Mode and marketing cookies still fail.
- **A new `functional` category**, not counted by the verdict, for widgets that serve the visitor. Google Fonts goes there, with a caveat: a German court (LG München, 2022) found that loading Google Fonts from Google's servers without consent breached the GDPR, so this classification is debatable.
- **Catalogue additions** for every unknown host from the smoke run that could be identified with confidence: marketing (Adobe Audience Manager, Awin, Tradedoubler, Salesforce Marketing Cloud), analytics (Salesforce Einstein, Cloudflare Web Analytics, Optimizely, VWO, Dynamic Yield, SpeedCurve, Sealmetrics), tag managers (Adobe Tags, every Google Tag Manager path), necessary (CookiePro, public CDNs, bot protection, Sentry, payment providers) and functional.

## Consequences

- No more false passes from error pages. Most large Spanish shops cannot be audited from a headless browser at all; the report says so instead of hiding it.
- Fewer false failures, at the price of letting an uncatalogued tracker through as a warning. The report still lists every unknown host, so a reader can spot one.
- The catalogue was tuned on the same 20 sites it is then measured on. Numbers after this change are not an independent measure of precision; a fresh set of sites is needed for that.

## Alternatives

- Keep unknown = fail: strict, but 60% of sites failed with no confirmed tracker.
- Disguise the browser to get past bot protection: rejected. It circumvents third parties' security controls and is not needed to audit one's own site.
