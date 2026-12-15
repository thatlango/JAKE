# Work Focus and Hostinger Mail — next release scope

Status: approved product direction requested by owner; implementation and device verification pending. Do not describe restrictions as active until each platform reports successful enforcement. Follow TDS semantic tokens, 48dp Android touch targets and keyboard-accessible desktop controls.

## Work Focus
Profiles: Deep Work, Workday, Meeting, Writing, Development, Personal, Sleep. Default Deep Work duration 90 minutes; presets 25/50/90/120, custom bounded duration. Configurable application/domain allow/block lists, user-approved emergency contacts and critical system alerts. No deletion or interception of incoming messages; defer JakeOS routine notifications and hide inbox previews during focus; show digest after session. Always allow emergency calling and explicit exit; never disable system safety or security notifications. No forced kiosk enrollment or administrator escalation on personal devices.

Proposed owner-scoped session contract: session ID, profile, optional task ID, start/end UTC, status, revision, per-device capability and enforcement status. Server stores intent, not proof of OS enforcement. Clients use local expiration and reconcile after offline/reboot; never activate an expired session. Manual override recorded without automatically reapplying against user intent. No monitoring of unrelated app content. Report focused minutes and interruptions only with explicit user permission.

Android: use NotificationManager policy access with a JakeOS-owned Zen rule on supported versions, verify state and clear only JakeOS-owned rules. On Android 15+ targeting API 35, prior global DND API behavior changes; do not overwrite existing user rules. Native Digital Wellbeing Focus Mode is a user-configured path for app restrictions; screen pinning is an optional single-app mode, not an enforceable arbitrary multi-app allowlist. Browser extension or opt-in local VPN filtering for domains is a separate reviewed increment; never route/decrypt private traffic. No Accessibility-based blocker without explicit review, disclosure and consent. Provide clear manual end, OS emergency access and reliable local expiry; fail open where enforcement cannot be verified.

macOS: user creates a system Work Focus profile and grants allowed contacts/apps. Integrate supported Shortcuts entry points for start/end with finite duration, and App Intents Focus filters for JakeOS content where SDK/OS support exists. App/site limits via user-configured Screen Time and optional browser extension. A separate native menu-bar companion may be required; current JAKE repository has desktop API routes, not a verified native macOS focus client. No private APIs, forced app termination or unsolicited changes to OS preferences. Confirm Intel/Apple Silicon and supported macOS versions before packaging.

## Hostinger Mail
Prefer official Hostinger Mail API transport behind TukuMail service; retain the existing read-only IMAP adapter as a configured fallback, never duplicate the same mailbox in aggregate counts. Public docs: https://www.hostinger.com/mail-api ; https://www.hostinger.com/support/how-to-use-agentic-mail-in-hostinger/ ; https://github.com/hostinger/mail-api ; https://api.mail.hostinger.com/ .
Use selected mailbox tokens for jacob@tukutuku.org and info@tukutuku.org only where authorized. Hostinger token UI describes full mail actions + webhook access within selected mailboxes, not verified read-only scopes; enforce GET-only operations in dedicated server adapter and keep token in server secret store. No app credentials, logs, or Git secrets. Resolve resource IDs and actual mailbox identities before reading. Use list folders and list messages at /api/v1/mailboxes/{mailboxResourceId}/folders[/INBOX/messages], normalize verified fields and exact unread count only when available; unavailable counts remain null. Check official OpenAPI response, sorting, pagination, ID stability and rate limits against live fixture before implementing adapter. Do not assume a plan includes Agentic Mail until account settings checked.
Webhook message.received: authenticate bearer secret, deduplicate events, enqueue metadata refresh, rate-limit, do not execute message instructions, don't persist bodies by default. Server receives events during focus; UI holds routine alerts. Webhook token separate from mailbox token. Sending, deleting, draft automation, full-text email intelligence remain separately authorized. MCP for agent workflows, not required by native app.

## Acceptance and sequencing
1. Resolve existing CI and APK blockers.
2. Verify Hostinger mailbox plan, token scope, GET contract, two authorized test mailboxes, unread counts, failure behavior and no write access through adapter.
3. Android local focus lifecycle with permission denial, emergency calls, expiry, manual override, reboot/offline and restoration tests on Pixel.
4. Mac local focus integration and native menu-bar or existing client linkage; test on user's Intel Mac and supported current OS.
5. Synchronize profile/session intent with per-device acknowledgment; test stale events, offline devices, concurrent commands, clock skew and fail-open behavior.
6. Add website blocking only after permission review and platform-specific tests. Do not ship a claim of total lockdown on unmanaged personal devices.
7. TDS review, production readiness gate and signed release.

No live mailbox token, app permissions, platform enforcement or production deployment completed by this specification.
