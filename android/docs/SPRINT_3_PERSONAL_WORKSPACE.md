# Sprint 3: Intelligent personal workspace

## Product increment
- Read-only daily brief aggregates existing work, day, attention and owner-scoped inbox data. Partial-source coverage is explicit.
- Subject metadata heuristics suggest review and possible explicit deadline dates; no body content, model calls, mail mutations, reply detection or automatic calendar creation.
- Follow-up uses user-confirmed 1, 3 or 7 days at 09:00 Kampala. Stable owner/message key deduplicates retries and does not overwrite existing completion. The tracker is a private owner-scoped table, separate from shared Work. Mark complete in Brief. Apply the new database migration before deployment. No scheduled push notification or automatic sent-thread tracking.
- Calendar shows potential overlaps and remaining free periods of at least 15 minutes. Timed JakeOS records only, Kampala workday, excludes planner anchors and exact title/time duplicates; not authoritative for all-day/external unsynced events.
- Native Attention widget (counts only), Quick Capture widget (launch actions), Daily Brief screen, capture screen. Notes use tagged Work inbox items; existing schedule screen handles event/reminder creation.
- Same TDS widget token resources and shared worker; platform system font fallback remains. No release certification.

## Verification
Run node --test test/personal-intelligence.test.js test/inbox.test.js and complete backend and Android CI. Verify owner rejection, cross-owner read/update isolation, duplicate follow-up requests and repeated completion against PostgreSQL. Pixel: add both widgets separately and together, verify resizing and theme, manual refresh, sign-out clearing, tap routes, last-widget removal, source outage, privacy. Confirm Gmail consent and actual TukuMail credentials separately. Verify possible dates in original email before scheduling anything. No production deploy without passing checks.

## Known limitations
No complete sent/reply detection, email bodies, NLP/AI summaries, automated reminders, offline cache, standalone Inbox/Agenda/Focus widgets or native IBM Plex. Existing mobile API access is owner-restricted; live authorisation, build and mailbox integration remain release gates.
