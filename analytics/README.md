# Public usage statistics — Platinum Dict

The public browser app remains local-first and works without analytics. In a production build, an optional HTTPS collector may be configured with VITE_PUBLIC_ANALYTICS_ENDPOINT. An unconfigured build, development build, or private build does not send public analytics. Sharing is disabled until an explicit choice in Settings / App usage statistics. The launcher links to that setting. The app respects DNT and GPC. Declining does not disable any dictionary, reading or study feature.

## What is collected

Only fixed, bounded counts and a random 128-bit browser token are transmitted. No query terms, articles, books, notes, account identifiers, filenames, local paths, URLs or custom source names are transmitted as analytics. The receiver stores an HMAC derivative of the token and its daily presence separately from daily global event sums. It does not record IP addresses in the analytics database; network infrastructure necessarily sees IP addresses transiently. The endpoint must not enable access logs for telemetry; operational proxy logs may contain network metadata on errors.

- Unique active browsers, not people: DAU/WAU/MAU through the previous completed UTC day. Multiple devices and reset browser storage may count separately. Only opted-in, successfully delivered observations count. New and returning cohorts use the retained first-observed date.
- App starts, per-tab sessions (30 minutes inactivity), approximate foreground active seconds (recent interaction within 5 minutes, bounded sampling), submitted search actions, completed suggestion requests, opened article result sets, explicit source accesses, languages, section entries, device categories, shell preference.
- A curated fixed vocabulary of recognized dictionary families (GDoS, Grimm, OED, Grand Robert, Alain Rey, DWDS Wortprofil, BBI, Longman Activator, Oxford Collocations, Collins, TLF, other). Recognition is local and approximate, not a complete catalogue. Only the fixed category is sent.
- Reports are owner-only, completed days, 1/7/30 day periods, rounded down in groups of five, with small groups suppressed. Ratios are approximate. No exact audience total or formal anonymity guarantee; untrusted clients can forge requests, offline delivery can be lost. There is no public statistics read endpoint.

Withdrawal stops sharing, discards buffered events, aborts in-flight delivery where possible and removes the local identifier. Previously accepted observations expire under the retention policy. The receiver prunes daily presence after 90 days and inactive browser records after 90 days; global daily counts expire after 365 days. The browser identifier is pseudonymous, not anonymous. Questions about privacy may be directed to the repository owner via their GitHub profile; do not post personal data or browser tokens publicly.

## Local verification and deployment

Run node --test analytics/analytics.test.mjs and npm run build. A browser fixture using a mocked receiver is enabled with SLOVAR_PUBLIC_ANALYTICS_ONLY=1 in tools/fr-browser-check.js after a production build with the configured collector endpoint. Tests use synthetic data only.

The collector is a separate Node 22+ loopback process with a dedicated SQLite DB and 32-byte random HMAC key. Never reuse the dictionary/profile DB or commit the key. It accepts POST /v2/events and an exact-origin CORS preflight. The owner report at /report must be routed through trusted authentication that overwrites X-Slovar-User with the verified identity; do not expose the loopback port. Enforce body/request limits, resource limits, HTTPS, no telemetry access logging, and separate backup/retention. The report route itself rejects non-owner requests. Verify actual TLS, CORS and authentication before enabling the production build. Local or synthetic tests alone are not proof of deployment.

The public and private analytics datasets are separate. The public dashboard does not change the private dictionary engine, ACL, accounts or profile data.
