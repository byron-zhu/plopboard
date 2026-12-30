#!/bin/bash
# Builds Plopboard, signs it with a Developer ID, has Apple notarize it, and packs a zip that opens without a warning.
#
#   SIGN              name of the certificate, for example "Developer ID Application: Your Name (TEAMID1234)"
#   NOTARY_KEY        path of the App Store Connect API key (.p8). Keep it outside this folder
#   NOTARY_KEY_ID     its key ID
#   NOTARY_ISSUER     its issuer ID
#   NOTARY_PROFILE    instead of the three above: a profile saved with "xcrun notarytool store-credentials"
#
# Nothing is written to disk or printed from these. "mac/notarize.sh --check" only looks at what is there.
set -euo pipefail
cd "$(dirname "$0")/.."
stop() { echo "Stopped: $*" >&2; exit 1; }
[ $# -eq 0 ] || [ "$*" = --check ] || stop "the only option is --check."

[ -n "${SIGN:-}" ] || stop "SIGN is not set."
case "$SIGN" in "Developer ID Application: "*) ;; *) stop "SIGN has to be a Developer ID Application certificate. Apple does not notarize any other kind.";; esac
grep -qF "\"$SIGN\"" <<<"$(security find-identity -v -p codesigning)" || stop "this certificate is not in the keychain, or its private key is missing."
if [ -n "${NOTARY_PROFILE:-}" ]; then WHO=(--keychain-profile "$NOTARY_PROFILE"); else
  for n in NOTARY_KEY NOTARY_KEY_ID NOTARY_ISSUER; do [ -n "${!n:-}" ] || stop "$n is not set."; done
  [ -r "$NOTARY_KEY" ] || stop "NOTARY_KEY does not point to a file."
  case "$(cd "$(dirname "$NOTARY_KEY")" && pwd -P)/" in "$(pwd -P)"/*) stop "keep the key outside this folder, so it is never published.";; esac
  WHO=(--key "$NOTARY_KEY" --key-id "$NOTARY_KEY_ID" --issuer "$NOTARY_ISSUER")
fi
xcrun --find notarytool >/dev/null && xcrun --find stapler >/dev/null || stop "Apple's command line tools are missing. Run: xcode-select --install"
[ "${1:-}" != --check ] || { echo "Ready to build and notarize."; exit; }

SIGN="$SIGN" bash mac/build.sh
APP=dist/Plopboard.app; ZIP="$(ls dist/Plopboard-mac-*.zip)"; [ "$(wc -l <<<"$ZIP")" -eq 1 ] || stop "more than one zip in dist."
LOG=dist/notary-log.json; field() { plutil -extract "$1" raw -o - - 2>/dev/null || true; }

# The three things Apple turns down most often, checked here because an upload takes minutes.
for f in "$APP/Contents/Helpers/node" "$APP"; do
  about="$(codesign -dvv "$f" 2>&1)"
  grep -q 'flags=.*runtime' <<<"$about" || stop "$f is signed without the hardened runtime."
  grep -q '^Timestamp=' <<<"$about" || stop "$f has no secure timestamp."
  ! grep -q get-task-allow <<<"$(codesign -d --entitlements - "$f" 2>/dev/null)" || stop "$f still has the debugging right."
done
"$APP/Contents/Helpers/node" -e 'let n=0;for(let i=0;i<1e7;i++)n+=i%7;fetch("data:,ok").then(r=>r.text()).then(t=>process.exit(t==="ok"&&n?0:1))' || stop "the signed Node.js does not run."

echo "Sending to Apple. This takes a few minutes."; rm -f "$LOG"
ANSWER="$(xcrun notarytool submit "$ZIP" "${WHO[@]}" --wait --timeout 30m --output-format json)" || true
ID="$(field id <<<"$ANSWER")"; STATUS="$(field status <<<"$ANSWER")"
# Apple asks to read the log even after a yes, because warnings show up only there.
[ -z "$ID" ] || xcrun notarytool log "$ID" "${WHO[@]}" "$LOG" >/dev/null 2>&1 || true
[ "$STATUS" = Accepted ] || stop "Apple answered \"${STATUS:-nothing}\". Reasons, if there are any: $LOG"

# A zip cannot carry the ticket. It goes into the app, and the app is packed again.
xcrun stapler staple "$APP"; xcrun stapler validate "$APP"
codesign --verify --deep --strict "$APP"
spctl --assess --type execute --verbose=2 "$APP"
rm -f "$ZIP"; ditto -c -k --norsrc --keepParent "$APP" "$ZIP"

# Look once more at what people will download, not at what was built.
TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT
ditto -x -k "$ZIP" "$TMP"; xcrun stapler validate "$TMP/Plopboard.app"; spctl --assess --type execute "$TMP/Plopboard.app"
echo "Notarized: $ZIP"; shasum -a 256 "$ZIP"
echo "Now shorten the Mac steps in README.md: double-click Plopboard and choose Open. Open Anyway is no longer needed."
