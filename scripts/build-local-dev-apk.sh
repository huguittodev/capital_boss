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

# Extract ONLY public Google Web Client ID (prefer .env.multiplayer.local, fallback .env).
# NEVER load or expose SUPABASE_AUTH_GOOGLE_SECRET into the Android build process!
ENV_FILE=""
if [ -f "$REPO_ROOT/.env.multiplayer.local" ]; then
  ENV_FILE="$REPO_ROOT/.env.multiplayer.local"
elif [ -f "$REPO_ROOT/.env" ]; then
  ENV_FILE="$REPO_ROOT/.env"
fi

if [ -z "${EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID:-}" ] && [ -n "$ENV_FILE" ]; then
  EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID="$(grep -E '^EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID=' "$ENV_FILE" | tail -n1 | cut -d= -f2- | tr -d '\r' | sed -e 's/^"//' -e 's/"$//' -e "s/^'//" -e "s/'$//")"
fi

# Capture secret hash fingerprint ONLY in memory for post-build zero-leak verification (never exported!)
SECRET_FOR_LEAK_CHECK=""
if [ -n "$ENV_FILE" ]; then
  SECRET_FOR_LEAK_CHECK="$(grep -E '^SUPABASE_AUTH_GOOGLE_SECRET=' "$ENV_FILE" | tail -n1 | cut -d= -f2- | tr -d '\r' | sed -e 's/^"//' -e 's/"$//' -e "s/^'//" -e "s/'$//")"
fi

# Explicitly scrub server-side OAuth variables from build env
unset SUPABASE_AUTH_GOOGLE_SECRET SUPABASE_AUTH_GOOGLE_CLIENT_ID || true

if [ -z "${EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID:-}" ]; then
  echo "ERROR: EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID is required in .env.multiplayer.local or .env (fail-closed)."
  exit 1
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

ANDROID_ARCHS="${ANDROID_ARCHS:-arm64-v8a}"

export EXPO_PUBLIC_APP_ENV="development"
export EXPO_PUBLIC_ADMOB_TEST_MODE="true"
export EXPO_PUBLIC_MULTIPLAYER_ENABLED="true"
export EXPO_PUBLIC_ANDROID_DEV_PACKAGE="com.capitalboss.app.dev"
export EXPO_PUBLIC_ALLOW_LOCAL_CLEARTEXT="true"
export EXPO_PUBLIC_LOCAL_CLEARTEXT_HOST="$LOCAL_LAN_IP"
export EXPO_PUBLIC_SUPABASE_URL
export EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY
export EXPO_PUBLIC_PLAY_GAMES_APP_ID="${EXPO_PUBLIC_PLAY_GAMES_APP_ID:-145149838632}"
export EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID

echo "=== Build Configuration ==="
echo "  Package:     $EXPO_PUBLIC_ANDROID_DEV_PACKAGE (side-by-side)"
echo "  ABIs:        $ANDROID_ARCHS"
echo "  Backend URL: $EXPO_PUBLIC_SUPABASE_URL"
echo "  Cleartext:   $EXPO_PUBLIC_ALLOW_LOCAL_CLEARTEXT (host=$EXPO_PUBLIC_LOCAL_CLEARTEXT_HOST)"
echo "  AdMob Test:  $EXPO_PUBLIC_ADMOB_TEST_MODE"
echo "  Google CID:  CONFIGURED (len=${#EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID})"
echo "  Server Sec:  UNSET (never passed to Expo/Gradle)"

cd "$REPO_ROOT"
if [ "${CLEAN_PREBUILD:-0}" = "1" ] || [ ! -d "$REPO_ROOT/android" ]; then
  npx expo prebuild --platform android --clean --no-install
else
  npx expo prebuild --platform android --no-install
fi

# Ensure local debug keystore exists and capture its SHA-1 / SHA-256
DEBUG_KS="$REPO_ROOT/android/app/debug.keystore"
if [ -f "$DEBUG_KS" ]; then
  echo "=== Local Debug Keystore Fingerprints ==="
  keytool -list -v -keystore "$DEBUG_KS" -alias androiddebugkey -storepass android -keypass android | grep -E "SHA1:|SHA256:|Owner:|Valid" | tee "$BUILD_LOG_DIR/debug-keystore-fingerprints.txt"
fi

# Force Expo/Metro JS bundle regeneration so updated env vars are always embedded!
rm -rf "$REPO_ROOT/android/app/build/generated/assets/createBundleReleaseJsAndAssets" \
       "$REPO_ROOT/android/app/build/intermediates/assets/release"

# Compile standalone local APK (release bundle with embedded Hermes JS, signed with debug keystore — NEVER production key)
T0=$(date +%s)
cd "$REPO_ROOT/android"
./gradlew assembleRelease -PreactNativeArchitectures="$ANDROID_ARCHS" --no-daemon 2>&1 | tee "$BUILD_LOG_DIR/gradle-assembleRelease-2.3.1.1.log"
T1=$(date +%s)
DURATION=$((T1 - T0))

APK_FILENAME="${APK_FILENAME:-capital-boss-dev-multiplayer-2.3.1.3.apk}"
APK_SRC="$REPO_ROOT/android/app/build/outputs/apk/release/app-release.apk"
APK_DST="$OUT_DIR/${APK_FILENAME}"
if [ ! -f "$APK_SRC" ]; then
  echo "ERROR: APK not found at $APK_SRC"
  exit 1
fi

cp -f "$APK_SRC" "$APK_DST"
sha256sum "$APK_DST" > "${APK_DST}.sha256"

# Inspect APK with build-tools (write to temp file first to avoid SIGPIPE under pipefail)
BUILD_TOOLS_DIR="$(ls -d "$ANDROID_HOME/build-tools/"* | sort -V | tail -n1)"
"$BUILD_TOOLS_DIR/apksigner" verify --verbose --print-certs "$APK_DST" > "$BUILD_LOG_DIR/apksigner-verify-${APK_FILENAME%.apk}.txt"
"$BUILD_TOOLS_DIR/aapt2" dump badging "$APK_DST" > "$BUILD_LOG_DIR/aapt2-badging-${APK_FILENAME%.apk}.txt"
"$BUILD_TOOLS_DIR/aapt2" dump xmltree "$APK_DST" --file AndroidManifest.xml > "$BUILD_LOG_DIR/aapt2-manifest-${APK_FILENAME%.apk}.txt"

# Verify embedded Hermes bundle configuration (NEVER print secret values!)
echo "=== Bundle Verification ==="
CID_MATCHES="$(unzip -p "$APK_DST" assets/index.android.bundle | grep -aoF "$EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID" | wc -l || true)"
URL_MATCHES="$(unzip -p "$APK_DST" assets/index.android.bundle | grep -aoF "$EXPO_PUBLIC_SUPABASE_URL" | wc -l || true)"
SECRET_LEAK=0
if [ -n "$SECRET_FOR_LEAK_CHECK" ]; then
  SECRET_LEAK="$(unzip -p "$APK_DST" assets/index.android.bundle | grep -aoF "$SECRET_FOR_LEAK_CHECK" | wc -l || true)"
fi
echo "BUNDLE_WEB_CLIENT_ID_EMBEDDED=$CID_MATCHES"
echo "BUNDLE_SUPABASE_URL_EMBEDDED=$URL_MATCHES"
echo "BUNDLE_GOOGLE_SECRET_LEAKED=$SECRET_LEAK"

if [ "$CID_MATCHES" -lt 1 ]; then
  echo "ERROR: EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID was NOT embedded in Hermes bundle!"
  exit 1
fi
if [ "$URL_MATCHES" -lt 1 ]; then
  echo "ERROR: EXPO_PUBLIC_SUPABASE_URL was NOT embedded in Hermes bundle!"
  exit 1
fi
if [ "$SECRET_LEAK" -ne 0 ]; then
  echo "CRITICAL: SUPABASE_AUTH_GOOGLE_SECRET leaked into APK bundle!"
  exit 1
fi

echo "=== BUILD COMPLETE ==="
echo "DURATION_SEC=$DURATION"
echo "APK=$APK_DST"
echo "APK_BYTES=$(stat -c%s "$APK_DST")"
cat "${APK_DST}.sha256"
grep -E "^(package:|minSdkVersion:|targetSdkVersion:|application-label:)" "$BUILD_LOG_DIR/aapt2-badging-${APK_FILENAME%.apk}.txt"
grep -E "Verified using v2|V2 Signer: certificate (DN|SHA-1|SHA-256)" "$BUILD_LOG_DIR/apksigner-verify-${APK_FILENAME%.apk}.txt"
