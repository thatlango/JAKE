#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
[[ "$(uname -s)" == Darwin ]] || { echo "macOS with Xcode 14+ required" >&2; exit 2; }
swift test
swift build -c release --arch x86_64 --arch arm64
BIN="$(swift build -c release --arch x86_64 --arch arm64 --show-bin-path)/JakeOSFocus"
APP="$PWD/dist/JakeOS Focus.app"
mkdir -p "$APP/Contents/MacOS"
cp "$BIN" "$APP/Contents/MacOS/JakeOSFocus"
cp Info.plist "$APP/Contents/Info.plist"
plutil -lint "$APP/Contents/Info.plist"
lipo -verify_arch x86_64 arm64 "$APP/Contents/MacOS/JakeOSFocus"
codesign --force --sign - "$APP"
codesign --verify --strict --verbose=2 "$APP"
(cd dist; ditto -c -k --keepParent "JakeOS Focus.app" JakeOS-Focus-QA.zip; shasum -a 256 JakeOS-Focus-QA.zip > JakeOS-Focus-QA.zip.sha256)
echo "Local QA bundle only: dist/JakeOS-Focus-QA.zip (ad hoc signature, not notarized)"
