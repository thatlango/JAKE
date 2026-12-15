# Unified inbox — Sprint 2
Owner-bound GET /api/mobile/v1/inbox. Set JAKE_INBOX_OWNER_ID to the actual Tuku Core subject ID. Only a real Tuku session with that exact subject may read metadata; legacy/test tokens cannot access it.

Gmail: create/approve a Google OAuth client and obtain the mailbox owner's offline consent for https://www.googleapis.com/auth/gmail.metadata. Provision JAKE_GMAIL_CLIENT_ID, JAKE_GMAIL_CLIENT_SECRET, JAKE_GMAIL_REFRESH_TOKEN, JAKE_GMAIL_ACCOUNT securely on server, not in app/Git. API checks actual profile email before fetching. No Gmail connect UI in this increment; administrative setup is required. Revoke Google consent/remove secret to disconnect. The Gmail label count is inbox unread; previews are the latest 15 inbox messages.

TukuMail: deploy corresponding TukuMail inbox PR, configure JAKE_TUKUMAIL_INBOX_URL (HTTPS /v1/inbox), JAKE_TUKUMAIL_INBOX_SERVICE_TOKEN with the same dedicated service secret and owner as TukuMail. Verify both business mailboxes with authorized credentials. No live mailbox access has been configured by this change.

Android: Inbox tab, source/unread/priority filters across fetched recent messages; confirmed email-to-task conversion, counts and optional sender/subject on tall Command Centre widget. Preview preference is off by default and cleared on logout/account change. No mailbox bodies or offline message cache. Priority reflects Gmail important/starred or IMAP flagged; no AI classification. Task follow-up is manually confirmed, with no automatic reminder or deduplication yet. Widget opens Inbox tab, not original message. Full TDS typography, standalone Inbox widget, and device testing pending.

Acceptance: test cross-owner rejection, Gmail account mismatch, TukuMail failure, exact counts when both sources are healthy, unknown combined count when partial, no credentials in payload, preview toggle off/on and logout on Pixel, filtering and task creation. Build and audit dependencies before deployment.

## Sprint 4B
The TukuMail gateway now supports Hostinger REST v1.6.0 and optional IMAP fallback. See https://github.com/thatlango/TukuMail/pull/5 and its docs/hostinger-mail.md. The existing owner-bound service contract remains unchanged; transport and not_authorized status are additive. JakeOS allows up to 22 seconds for the TukuMail gateway (fallback is best-effort within client deadlines). Live configuration and testing remain pending. Hostinger webhooks invalidate the gateway cache, not a direct push to Android.
