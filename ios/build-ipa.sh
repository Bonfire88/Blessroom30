#!/bin/bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
if ! command -v xcodebuild >/dev/null 2>&1; then
  echo 'This build needs macOS with Xcode. No IPA has been created.' >&2
  exit 1
fi
node ios/prepare-web.mjs
OUTPUT="$ROOT/ios/build"
mkdir -p "$OUTPUT"
STAGING="$(mktemp -d "${TMPDIR:-/tmp}/blessroom-ipa.XXXXXX")"
trap 'rm -rf "$STAGING"' EXIT

xcodebuild \
  -project ios/Ritm.xcodeproj \
  -scheme Ritm \
  -configuration Release \
  -sdk iphoneos \
  -destination 'generic/platform=iOS' \
  -archivePath "$STAGING/Ritm.xcarchive" \
  -derivedDataPath "$STAGING/DerivedData" \
  CODE_SIGNING_ALLOWED=NO CODE_SIGNING_REQUIRED=NO CODE_SIGN_IDENTITY='' \
  archive

APP="$STAGING/Ritm.xcarchive/Products/Applications/Blessroom.app"
test -f "$APP/Blessroom"
test -f "$APP/web/index.html"
test "$(/usr/libexec/PlistBuddy -c 'Print CADisableMinimumFrameDurationOnPhone' "$APP/Info.plist")" = "true"
file "$APP/Blessroom" | grep -q 'arm64'
mkdir -p "$STAGING/package/Payload"
ditto "$APP" "$STAGING/package/Payload/Blessroom.app"
ditto -c -k --keepParent "$STAGING/package/Payload" "$OUTPUT/Blessroom-unsigned.ipa"
unzip -t "$OUTPUT/Blessroom-unsigned.ipa"
shasum -a 256 "$OUTPUT/Blessroom-unsigned.ipa" > "$OUTPUT/Blessroom-unsigned.ipa.sha256"
echo "Created $OUTPUT/Blessroom-unsigned.ipa — sign it with your sideloading tool before installation."
