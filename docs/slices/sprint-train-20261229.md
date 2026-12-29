# JakeOS manual sprint train — 29 December 2026

Outcome: make the daily work and opportunity pipeline trustworthy without discarding existing working production features. Authorized by Jacob: implementation and manual scoped release.

Current baseline: jakeos:opportunity-detail-20261229-c3f0ba5, image sha256:4f5e79757caa5a770824edbcef55af96bf51d73463bae6de9df688a3711e9512; production data and rollback images must remain protected.

Slices:
1. Reconcile live-source drift and restore release verification boundaries. Keep independent activation disabled; do not manufacture signed evidence. Expired unsubmitted leads are excluded from active views; recoverable separately; submissions and outcomes remain visible.
2. Flag incomplete opportunity evidence, track applications against existing opportunities, distinguish draft from submitted, require an evidence reference and preserve audit. No autonomous external submissions.
3. Work and Calendar record details are read-only on open, with explicit edit actions, direct record links, missing/error states, task history, Kampala local time and usable mobile layout. Shared canonical Work, calendar and existing agent review remain.
4. Native companion release requires actual Android/macOS build/device evidence. No claim of release from source-only checks.
5. Remote governed agency and cross-product TDS rollout require isolated authority and product-by-product gates. No automatic production release activation in this sprint.

Acceptance: isolate browser test fixtures, verify records at narrow/wide screen, cancel/edit no implicit write, verify existing critical paths and authentication, test migrations on disposable database, retain rollback image and release path, use exact source and asset hashes and live health/auth smoke. Record every failed/unrun check. No live user data written as QA.
