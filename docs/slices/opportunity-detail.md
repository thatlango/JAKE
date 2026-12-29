# Opportunity detail view

Scope: JakeOS web workspace; user requested a readable opportunity when clicked. The Mac app uses the web workspace. No native-client or data migration changes.

Acceptance:
- Clicking an opportunity in list or pipeline opens a read-only detail page at its title, with full summary, deadline, value, location, eligibility, scope, requirements, strategy, source, notes and next action.
- Back returns to the originating list tab; deep links and browser history work. Missing records and unavailable detail requests have explicit states.
- Edit is deliberate and separate; cancel makes no write; save refreshes the detail. Proposal and source actions remain available.
- Long text wraps and preserves paragraphs. Narrow viewports do not overflow, and keyboard navigation is supported.
- Existing data remains authoritative; missing details are marked, not invented. Production release requires CI and live verification.
