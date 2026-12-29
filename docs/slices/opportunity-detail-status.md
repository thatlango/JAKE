# JakeOS — Opportunity detail and TDS layout status

Date: 29 December 2026 (Africa/Kampala). Canonical repository: thatlango/JAKE, base main bc2b3370d96b11904ef73aea922d61da36e82728.
Scope: A2 — requested opportunity detail and general JakeOS layout changes. Production deployment is not authorized/verified.

Implemented: separate read-only detail route, direct-record fallback within existing browser auth boundary, originating tab and keyboard focus return, deliberate edit, existing linked proposals and source actions, readable full text and missing-data states. Shared TDS shell spacing, type hierarchy, focus and touch targets, scoped opportunity list/grid improvements.

Design decision: use the merged TDS docs/TDS-layout.md (3dcb2e6aebf780af8fe3a2d8ffe71f216e8db407) with the interaction principles in draft PR #30, but do not import unreleased packages or merge unrelated open PRs. Retain JakeOS product accent and navigation. No migration, data enrichment or Mac-native rebuild.

Verification: source and server syntax checked, local React/Chromium fixture with mocked HTTP responses and actual opportunity modules, TDS CSS, navigation helpers and accessibility bridge passed desktop/mobile detail, edit, cancel, save, browser history, keyboard focus return, proposal creation, direct link fallback and missing record. Widths 320, 390, 768, 1024, 1440 CSS px. Real backend, complete app integration, production and estate-wide regression not tested locally. Repository Playwright scenario added for CI.

Next gate: run npm run check, npm --prefix client run build, and npm run e2e -- e2e/opportunity-detail.spec.js. Review all active module screens for shared TDS CSS regressions; test real authenticated records before deploying. Confirm the release authority, rollback reference and production receipt. Do not merge the existing expiry PR #96 blindly; reconcile its opportunity-list changes after this slice.

Resume: checkout fix/opportunity-detail-tds-layout-20261229; inspect current main and PR checks; continue from CI/full app acceptance. No production change yet.
