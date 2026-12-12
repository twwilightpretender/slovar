# Public usage statistics — Platinum Dict

The public browser app remains local-first and works without analytics. A production build uses VITE_PUBLIC_ANALYTICS_ENDPOINT; unconfigured, development and private builds send nothing.

## Aggregate counters (on by default)

Only bounded, fixed counters are sent, with no browser identifier in the default protocol (version 3). The settings switch stops all analytics, discards pending events and removes the optional audience identifier. Existing explicit refusals from the previous release remain in force. DNT/GPC and inaccessible preference storage disable sharing. The launcher shows the status and links to the setting. No dictionary or reading feature depends on analytics.

The receiver stores global daily event sums, not event histories or identifiers associated with individual activity. No query terms, articles, books, notes, account identifiers, filenames, local paths, URLs or custom source names are transmitted as analytics. IP addresses are not recorded in the analytics database; network infrastructure necessarily sees IP addresses transiently. The endpoint must not enable analytics access logs; operational proxy logs may contain network metadata on errors.

- App starts, per-tab sessions (30 minutes inactivity), approximate foreground active seconds, submitted search actions, completed suggestion requests, opened article result sets, explicit source accesses, languages, section entries and shell preference.
- A curated vocabulary of recognized dictionary families (GDoS, Grimm, OED, Grand Robert, Alain Rey, DWDS Wortprofil, BBI, Longman Activator, Oxford Collocations, Collins, TLF, other). Recognition is local and approximate, not a complete catalogue. Only the fixed category is sent.
- Owner-only dashboard: aggregate counts for 1, 7 or 30 UTC days including today. Counts are approximate: delivery may fail offline, events are bounded, and untrusted clients may forge requests. This does not measure exact numbers of people.

## Optional audience measurement (off until separately enabled)

An explicit second switch allows a random 128-bit browser token to be transmitted (version 2), with no duplication of aggregate event counts. Device category is measured only in this optional mode. The receiver stores an HMAC derivative and daily presence separately from daily global event sums. DAU/WAU/MAU refer to consenting browsers through the previous completed UTC day, not the entire audience. Small audience cohorts are suppressed and values rounded down to five. Multiple devices and reset storage may count separately.

Turning off audience measurement removes the token and stops transmitting it; basic counts may continue. Turning off all sharing stops both. Previously accepted observations expire under the retention policy. The receiver prunes presence after 90 days and inactive browser records after 90 days; global counts expire after 365 days. The browser identifier is pseudonymous, not anonymous. Questions about privacy may be directed to the repository owner via their GitHub profile; do not post personal data or browser tokens publicly.

## Verification and deployment

Run node --test analytics/analytics.test.mjs and npm run build. A browser fixture using a mocked receiver is enabled with SLOVAR_PUBLIC_ANALYTICS_ONLY=1 in tools/fr-browser-check.js after a production build with the configured collector endpoint. Tests use synthetic data only.

The collector is a separate Node 22+ loopback process with a dedicated SQLite DB and 32-byte random HMAC key. Never reuse dictionary/profile databases or commit the key. It accepts POST /v2/events (versions 2 and 3) and an exact-origin CORS preflight. The owner report at /report must be routed through trusted authentication that overwrites X-Slovar-User with the verified identity; do not expose the loopback port. Enforce body/request limits, resource limits, HTTPS, no telemetry access logging, and separate backup/retention. Verify real TLS, CORS and authentication before enabling the production build.

Public and private analytics datasets are separate. The public dashboard does not change the private dictionary engine, ACL, accounts or profile data.
