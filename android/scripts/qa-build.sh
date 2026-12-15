#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
command -v java >/dev/null || { echo "Java 17 required" >&2; exit 2; }
command -v gradle >/dev/null || { echo "Gradle 8.9 required" >&2; exit 2; }
java -version 2>&1 | grep -E 'version "17([."]|$)' >/dev/null || { echo "Use Java 17 (JAVA_HOME/PATH)" >&2; exit 2; }
gradle --version | grep -E '^Gradle 8\.9( |$)' >/dev/null || { echo "Use Gradle 8.9" >&2; exit 2; }
SDK="${ANDROID_SDK_ROOT:-${ANDROID_HOME:-}}"
[[ -n "$SDK" && -f "$SDK/platforms/android-35/android.jar" && -d "$SDK/build-tools/35.0.0" ]] || {
  echo "Android SDK platform 35 and build-tools 35.0.0 required" >&2; exit 2;
}
gradle --no-daemon :app:testDebugUnitTest :app:lintDebug :app:assembleDebug
APK=app/build/outputs/apk/debug/app-debug.apk
test -s "$APK"
"$SDK/build-tools/35.0.0/apksigner" verify --verbose "$APK"
(cd "$(dirname "$APK")"; if command -v sha256sum >/dev/null; then sha256sum app-debug.apk; else shasum -a 256 app-debug.apk; fi >app-debug.apk.sha256)
echo "QA artifact: $APK (debug signing only; not a production release)"
