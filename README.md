# consent-check

> Find out whether a website fires marketing trackers before the visitor gives cookie consent.

![consent-check auditing a demo page: Meta Pixel before consent, a tag that ignores "Reject all", and cookieless Consent Mode pings reported apart](https://raw.githubusercontent.com/ViniciusBertonii/consent-check/main/docs/demo.gif)

_Recorded on a local demo page ([source](docs/demo/demo-shop.html), [script](docs/demo/demo.tape)), not a real shop._

**Status:** ready to publish (M4): audit before any interaction, "Reject all" with a reload, optional "Accept all", HTML and JSON reports, CI workflow and GitHub Action. Published on npm as `consent-check`. Measured results are in the [technical report](docs/TECHNICAL-REPORT.md#7-results). Results, screenshots and numbers below are filled in only after they are measured.

## The problem

In the EU, the ePrivacy Directive requires prior consent before non-essential cookies and trackers run, and the GDPR sets the standard for that consent. Spain's data protection authority (AEPD) has fined companies for cookie infringements. Yet most marketing teams cannot answer a simple question: _does the Meta Pixel, GA4 or TikTok tag fire before the user clicks "Accept"?_

Checking by hand means opening DevTools, clearing cookies, reading hundreds of network requests and knowing which endpoints matter. `consent-check` does that in one command.

## What it does

```bash
npx consent-check https://example.com
```

1. Opens the page in a clean headless Chromium (Playwright): no cookies, no storage.
2. Records every network request and cookie for a fixed window **before any interaction**.
3. Detects the consent banner (OneTrust, Cookiebot, Didomi, CookieYes, Usercentrics, Complianz) and clicks **"Reject all"**.
4. Records again, reloads the page (many sites apply the choice only on the next page view) and checks that no marketing tracker fires after the rejection.
5. Prints a verdict and writes `report.html` and `report.json`.

```
consent-check https://example.com

  Banner detected ........ Cookiebot
  Before consent ......... 3 violations
    ✗ Meta Pixel         www.facebook.com/tr
    ✗ TikTok Pixel       analytics.tiktok.com/api/v2/pixel
    ✗ Cookie _fbp        Meta Pixel
  After "Reject all" ..... no violations
  Consent Mode v2 ........ 1 cookieless Google ping (gcs=G100), reported, not counted

  Verdict: FAIL (2)
```

_Example of the output format, not a real site._

### How the verdict works

- **Fail:** a marketing tracker fires, or sets a cookie, before consent or after "Reject all"; or Google Consent Mode says consent was granted before the visitor chose.
- **Warning:** an analytics tool fires before consent, a third party the catalogue does not recognise is contacted, or Google sends a cookieless Consent Mode ping.
- **Not counted:** a tag manager loading on its own, requests needed to show the page (consent platform, CDNs, payments, bot protection) and functional widgets (site search, reviews).
- **Could not audit:** the page answered with an HTTP error, often bot protection. The tool does not try to get past it; run it on sites you own and allow it through.

The full rules are in [ADR-0004](docs/adr/0004-verdict-rules.md), as amended by [ADR-0008](docs/adr/0008-calibration-after-smoke-run.md).

### Detail that matters: Google Consent Mode v2

With Consent Mode v2 in _advanced_ mode, GA4 and Google Ads send cookieless pings while consent is denied (`gcs=G100`). Some audit tools flag every one of them as a violation. Others ignore them. `consent-check` reads the `gcs` and `gcd` parameters and reports these pings in their own section, as a warning:

- A ping with consent **denied** and no cookie set is reported, not counted.
- A ping that says consent is **granted** before the user chose anything fails: the Consent Mode defaults are wrong.

Whether a cookieless ping needs consent is still debated: it still sends the IP address, user agent and page URL to Google, and the EDPB's Guidelines 2/2023 read Article 5(3) of the ePrivacy Directive as covering tracking pixels and URLs, not only cookies. The tool shows the facts and leaves that judgement to the reader.

## Features (MVP)

- [x] CLI for one URL, or a list (`--file urls.txt`)
- [x] Tracker catalogue: Meta, GA4/Google Ads, TikTok, LinkedIn, Microsoft Ads, Pinterest, Hotjar, Clarity, Adobe, affiliate networks, A/B testing tools and more; tag managers, CDNs, payments and functional widgets recognised so they are not flagged
- [x] Detection and "Reject all" for 6 consent platforms and generic EN/ES/PT button labels, plus `--reject-selector` for banners no adapter recognises
- [x] Optional "Accept all" phase (`--accept`) to confirm the tags exist
- [x] Consent Mode v2 parsing
- [x] HTML report (accessible, readable on mobile, checked with axe-core) and JSON report, written to `--out` (default: the current folder)
- [x] Exit codes for CI: `1` when a site fails, `2` when a site could not be audited, the reports could not be written or the arguments are wrong, `0` otherwise (pass or warning)
- [x] GitHub Action: `uses: ViniciusBertonii/consent-check@v0.1.0`

## Running it locally

```bash
npm install
npx playwright install chromium
npm run lint
npm run typecheck
npm test
npm run build
node dist/bin.js https://example.com
```

## In GitHub Actions

```yaml
- uses: ViniciusBertonii/consent-check@v0.1.0
  with:
    urls: |
      https://www.example.com/
      https://shop.example.com/
    accept: "false" # optional: also run "Accept all"
    reject-selector: "" # optional: CSS selector of a reject button the tool does not recognise
```

The step fails when any site fails. Reports are written to the job's working directory; upload them with `actions/upload-artifact` if you want to keep them. Linux runners only.

## Tech stack

TypeScript · Node 24 · Playwright · Vitest · GitHub Actions · npm

## Quality bar

- Unit tests for the tracker matcher, the Consent Mode parser, the verdict rules and the reports
- Integration tests against **local fixture sites** (a compliant site, a non-compliant site, a Consent Mode site, and one fixture per supported consent platform). These need no internet access, so CI runs are deterministic
- Lint (Biome), typecheck, tests with an 80% line-coverage floor and the build run in CI on every push
- HTML report checked with axe-core (WCAG 2.2 AA tags) at desktop and mobile widths, plus a control test proving the check catches a known violation

## Docs

- [Technical report](docs/TECHNICAL-REPORT.md): requirements, architecture, decisions, tests, limitations
- [Architecture decisions](docs/adr/)

## Disclaimer

This is a technical aid, not legal advice. A clean report does not prove a site is GDPR-compliant.

## License

MIT
