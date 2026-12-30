#!/usr/bin/env bash
# Build an isolated standalone local Android QA/development APK (ZERO EAS, ZERO production signing).
# Side-by-side package: com.capitalboss.app.dev (does NOT touch com.capitalboss.app!).
set -euo pipefail

export JAVA_HOME="${JAVA_HOME:-$HOME/local-tools/jdk-17}"
export ANDROID_HOME="${ANDROID_HOME:-$HOME/Android/Sdk}"
export PATH="$HOME/.local/bin:$JAVA_HOME/bin:$ANDROID_HOME/cmdline-tools/latest/bin:$ANDROID_HOME/platform-tools:$PATH"

REPO_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT_DIR="/home/huguitto/capital-boss-research/phase-2.3.1/artifacts"
BUILD_LOG_DIR="/home/huguitto/capital-boss-research/phase-2.3.1/android-build"
mkdir -p "$OUT_DIR" "$BUILD_LOG_DIR"

# Load optional local-only Google OAuth Web Client ID
if [ -f "$REPO_ROOT/.env.multiplayer.local" ]; then
  set -a
  # shellcheck disable=SC1091
  source "$REPO_ROOT/.env.multiplayer.local"
  set +a
fi

# Determine LAN IP for two-device local testing (override via LOCAL_LAN_IP)
LOCAL_LAN_IP="${LOCAL_LAN_IP:-$(ip -4 addr show eth0 2>/dev/null | awk '/inet /{print $2}' | cut -d/ -f1 | head -n1)}"
if [ -z "$LOCAL_LAN_IP" ]; then
  LOCAL_LAN_IP="127.0.0.1"
fi

# Resolve local Supabase API URL & publishable key (never falls back to remote!)
if [ -z "${EXPO_PUBLIC_SUPABASE_URL:-}" ]; then
  EXPO_PUBLIC_SUPABASE_URL="http://${LOCAL_LAN_IP}:54321"
fi

if [ -z "${EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY:-}" ]; then
  SB_JSON="$(SUPABASE_EXPERIMENTAL_STACK_ENABLED=1 supabase --experimental status --stack capital-boss-local --output-format json 2>/dev/null || echo '{}')"
  EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY="$(echo "$SB_JSON" | node -e "const d=JSON.parse(require('fs').readFileSync(0,'utf8')||'{}'); const s=d.env||d; console.log(s.PUBLISHABLE_KEY||s.ANON_KEY||'');")"
fi

if [ -z "$EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY" ]; then
  echo "ERROR: Local Supabase publishable/anon key not found. Start local Supabase first or set EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY."
  exit 1
fi

# Hard safety guard against accidental remote Supabase target
if echo "$EXPO_PUBLIC_SUPABASE_URL" | grep -qiE "supabase\.co|hflwlsbqehbvjwfzzesu"; then
  echo "ERROR: Refusing to build local dev APK against a remote Supabase URL!"
  exit 1
fi

export EXPO_PUBLIC_APP_ENV="development"
export EXPO_PUBLIC_ADMOB_TEST_MODE="true"
export EXPO_PUBLIC_MULTIPLAYER_ENABLED="true"
export EXPO_PUBLIC_ANDROID_DEV_PACKAGE="com.capitalboss.app.dev"
export EXPO_PUBLIC_ALLOW_LOCAL_CLEARTEXT="true"
export EXPO_PUBLIC_LOCAL_CLEARTEXT_HOST="$LOCAL_LAN_IP"
export EXPO_PUBLIC_SUPABASE_URL
export EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY
export EXPO_PUBLIC_PLAY_GAMES_APP_ID="${EXPO_PUBLIC_PLAY_GAMES_APP_ID:-145149838632}"
export EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID="${EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID:-}"

echo "=== Build Configuration ==="
echo "  Package:     $EXPO_PUBLIC_ANDROID_DEV_PACKAGE (side-by-side)"
echo "  Backend URL: $EXPO_PUBLIC_SUPABASE_URL"
echo "  Cleartext:   $EXPO_PUBLIC_ALLOW_LOCAL_CLEARTEXT (host=$EXPO_PUBLIC_LOCAL_CLEARTEXT_HOST)"
echo "  AdMob Test:  $EXPO_PUBLIC_ADMOB_TEST_MODE"
echo "  Google CID:  $( [ -n "$EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID" ] && echo "CONFIGURED" || echo "NOT_SET" )"

cd "$REPO_ROOT"
npx expo prebuild --platform android --clean --no-install

# Ensure local debug keystore exists and capture its SHA-1 / SHA-256
DEBUG_KS="$REPO_ROOT/android/app/debug.keystore"
if [ -f "$DEBUG_KS" ]; then
  echo "=== Local Debug Keystore Fingerprints ==="
  keytool -list -v -keystore "$DEBUG_KS" -alias androiddebugkey -storepass android -keypass android | grep -E "SHA1:|SHA256:|Owner:|Valid" | tee "$BUILD_LOG_DIR/debug-keystore-fingerprints.txt"
fi

# Compile standalone local APK (release bundle with embedded Hermes JS, signed with debug keystore — NEVER production key)
T0=$(date +%s)
cd "$REPO_ROOT/android"
./gradlew assembleRelease --no-daemon 2>&1 | tee "$BUILD_LOG_DIR/gradle-assembleRelease.log"
T1=$(date +%s)
DURATION=$((T1 - T0))

APK_SRC="$REPO_ROOT/android/app/build/outputs/apk/release/app-release.apk"
APK_DST="$OUT_DIR/capital-boss-dev-multiplayer-2.3.1.apk"
if [ ! -f "$APK_SRC" ]; then
  echo "ERROR: APK not found at $APK_SRC"
  exit 1
fi

cp -f "$APK_SRC" "$APK_DST"
sha256sum "$APK_DST" > "${APK_DST}.sha256"

# Inspect APK with build-tools
BUILD_TOOLS_DIR="$(ls -d "$ANDROID_HOME/build-tools/"* | sort -V | tail -n1)"
"$BUILD_TOOLS_DIR/apksigner" verify --verbose --print-certs "$APK_DST" | tee "$BUILD_LOG_DIR/apksigner-verify.txt"
"$BUILD_TOOLS_DIR/aapt2" dump badging "$APK_DST" | head -n 30 | tee "$BUILD_LOG_DIR/aapt2-badging.txt"

echo "=== BUILD COMPLETE ==="
echo "Duration: ${DURATION}s"
echo "APK:      $APK_DST"
echo "Size:     $(stat -c%s "$APK_DST") bytes"
cat "${APK_DST}.sha256"
