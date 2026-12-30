#!/bin/bash
# Builds dist/Plopboard.app and a zip. Bundles the Node.js that runs this script, so use an official build from nodejs.org.
set -euo pipefail
cd "$(dirname "$0")/.."
# An official Node.js kept in dist/node is used first. Raise MIN_NODE after each Node.js security release.
[ -x dist/node/bin/node ] && export PATH="$PWD/dist/node/bin:$PATH"
MIN_NODE=22.24.0
node -e "const n=s=>s.split('.').reduce((a,b)=>a*1000+ +b,0);process.exit(n(process.versions.node)<n('$MIN_NODE')?1:0)" || { echo "Node.js $(node -v) has known security problems. Use $MIN_NODE or later from nodejs.org." >&2; exit 1; }
NODE="$(node -p process.execPath)"; VERSION="$(node -p "JSON.parse(fs.readFileSync('package.json')).version")"
ARCH="$(node -p "process.arch==='arm64'?'arm64':'x86_64'")"; NAME="$([ "$ARCH" = arm64 ] && echo apple-silicon || echo intel)"
if otool -L "$NODE" | tail -n +2 | grep -qvE '^\s+(/usr/lib|/System)/'; then echo "This Node.js needs libraries other Macs do not have. Use the official build." >&2; exit 1; fi
NOTICE="${NODE_LICENSE:-$(dirname "$NODE")/../LICENSE}"
APP=dist/Plopboard.app; TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT
rm -rf "$APP" "dist/Plopboard-mac-$NAME.zip"
mkdir -p "$APP/Contents/"{MacOS,Helpers,Resources/app/{lib,web,helper}} "$TMP/Plop.iconset"
swiftc -O -target "$ARCH-apple-macos13.5" mac/main.swift -o "$APP/Contents/MacOS/Plopboard"
swiftc mac/icon.swift -o "$TMP/icon" && "$TMP/icon" "$TMP/Plop.iconset" && iconutil -c icns "$TMP/Plop.iconset" -o "$APP/Contents/Resources/Plopboard.icns"
cp "$NODE" "$APP/Contents/Helpers/node"
cp server.js index.html package.json LICENSE "$APP/Contents/Resources/app/"; cp lib/*.js "$APP/Contents/Resources/app/lib/"; cp web/apple-touch-icon.png web/icon.png "$APP/Contents/Resources/app/web/"; cp helper/index.js "$APP/Contents/Resources/app/helper/"
cp "$NOTICE" "$APP/Contents/Resources/Node.js-LICENSE.txt"
cat > "$APP/Contents/Info.plist" <<P
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleName</key><string>Plopboard</string>
<key>CFBundleIdentifier</key><string>app.plopboard.mac</string>
<key>CFBundleExecutable</key><string>Plopboard</string>
<key>CFBundleIconFile</key><string>Plopboard</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleShortVersionString</key><string>$VERSION</string>
<key>CFBundleVersion</key><string>$VERSION</string>
<key>LSMinimumSystemVersion</key><string>13.5</string>
<key>LSApplicationCategoryType</key><string>public.app-category.productivity</string>
<key>NSHighResolutionCapable</key><true/>
</dict></plist>
P
# Without SIGN, other Macs warn about the app when it is downloaded in a browser. SIGN is the name of a Developer ID Application certificate.
# Node.js comes with a debugging right that Apple does not notarize, so it is signed again with only what it needs. The inner program goes first.
if [ "${SIGN:--}" = - ]; then codesign --force --sign - "$APP"; else
  codesign --force --options runtime --timestamp --entitlements mac/node.entitlements --sign "$SIGN" "$APP/Contents/Helpers/node"
  codesign --force --options runtime --timestamp --sign "$SIGN" "$APP"
fi
codesign --verify --deep --strict "$APP"
ditto -c -k --norsrc --keepParent "$APP" "dist/Plopboard-mac-$NAME.zip"
du -sh "$APP" "dist/Plopboard-mac-$NAME.zip"
