# Sprint 4A — release gate and CI incident

## Observed incident
At branch head d34393a5465247d4da9549d863dd3cd25977c3d9, Mobile CI run 49613268410 ended in about four seconds. Both android and mobile-api jobs had an empty runner name and no steps. Their logs return 404 BlobNotFound. Backend CI, Estate Control and E2E also failed; Estate Control had failed on main before this branch. This is evidence of a pre-execution CI problem, not evidence of a Kotlin or backend compilation failure. Confirm Actions billing, account spending limits and runner availability in GitHub; no exact billing cause is asserted.

## Changes
- Session-generation and Tuku Core identity guards prevent stale requests from retrying with a different login, scope cached data to a login and clear old widget data on login/logout. Older installations without a session generation must sign in again.
- Serialize widget refresh jobs and cancel both jobs on logout.
- QA build script checks pinned toolchain, runs unit tests and lint before assembly, verifies debug APK signature and writes SHA-256.
- Mobile CI explicitly includes inbox/intelligence changes; manual dispatch available after workflow is on default branch.
- QA version 0.3.0-qa, versionCode 3. Not a release build.

## Execution
On an isolated development machine, install Java 17, Gradle 8.9, Android SDK platform 35/build-tools 35.0.0, set ANDROID_HOME or ANDROID_SDK_ROOT. From repository root run:
  npm run check
  # against a disposable test database only:
  npm run migrate
  bash android/scripts/qa-build.sh
Verify test results and APK hash; use adb install only on authorized Pixel. Debug APK may require uninstall of an existing differently signed build; do not uninstall without explicit user confirmation and backup. Do not put SDKs or build jobs on production VPS.

## Release gates
- Restore CI runner execution; backend tests, disposable DB migration, mobile smoke checks, Android unit/lint/assemble pass.
- Verify private follow-up isolation, logout/re-login and widget expiry/offline behavior.
- Test real authorized Gmail/TukuMail mailbox connections, no secrets in source.
- Verify signed production APK with approved signing pipeline, version monotonicity and actual Pixel acceptance. Do not merge/deploy solely because QA script exists.

No CI execution, APK or device verification claimed by this document.
