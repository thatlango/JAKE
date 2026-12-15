# JakeOS Pixel widget — increment 1

Native launcher widget, JakeOS authentication, day/home API, upcoming timed agenda, open/overdue counts, manual refresh and best-effort 30-minute background updates. Calendar comes from JakeOS synced calendar records, not a direct Google Calendar integration. No email data shown until authenticated inbox integrations are available. Offline state displays unavailable rather than caching sensitive data.

TDS source: tuku-shared-language packages/tokens/src/tokens.css blob b375dca5c4d5684931873cca2757db8ccd7fc28f. Semantic light/dark and JakeOS accent tokens converted to sRGB; outer radius 14dp (xl), 48dp actions, 12dp spacing. RemoteViews used for thin slice; system font fallback rather than IBM Plex. Not full TDS certification.

## QA gate
- Run Android CI and install QA APK on a Pixel.
- Add widget, resize, switch themes, verify 48dp actions.
- Sign in, compare open/overdue counts and timed events against app.
- Refresh; verify update time after both requests succeed. Disconnect network; verify unavailable/partial state.
- Sign out; verify all prior account details disappear. Test account switch and multiple widgets.
- Remove last widget; verify periodic job cancellation.
- Verify inbox shows connection required rather than fabricated counts.

## Next increment
Account-scoped, authenticated read-only aggregator for Gmail OAuth and TukuMail inbox (current checked-in API has unconfigured engine). Explicit per-source connection status, least privilege, opt-in message previews, revocation, no credentials in widget. Add sender/subject/time, unread counts, source navigation and offline caching only after account isolation tests.
