#!/usr/bin/env bash
set -euo pipefail

# Capital Boss — Standalone Cloud Staging Android APK Builder (Phase 2.3.3)
#
# Builds an isolated, HTTPS-only standalone APK targeting Capital Boss Cloud Staging
# (`https://hflwlsbqehbvjwfzzesu.supabase.co`) with ZERO dependency on WSL2, LAN proxy,
# local IPs, Metro, or EAS cloud builds.
#
# Supports:
#   ANDROID_ARCHS=arm64-v8a  -> capital-boss-staging-multiplayer-2.3.3-arm64.apk (physical phone)
#   ANDROID_ARCHS=x86_64     -> capital-boss-staging-multiplayer-2.3.3-x86_64.apk (Windows emulator)

REPO_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
export JAVA_HOME="${JAVA_HOME:-$HOME/local-tools/jdk-17}"
export ANDROID_HOME="${ANDROID_HOME:-$HOME/Android/Sdk}"
export ANDROID_SDK_ROOT="$ANDROID_HOME"
export PATH="$JAVA_HOME/bin:$ANDROID_HOME/platform-tools:$HOME/.local/bin:$PATH"

OUT_DIR="${OUT_DIR:-/home/huguitto/capital-boss-research/phase-2.3.4/artifacts}"
BUILD_LOG_DIR="${BUILD_LOG_DIR:-/home/huguitto/capital-boss-research/phase-2.3.4/android-build}"
mkdir -p "$OUT_DIR" "$BUILD_LOG_DIR"

EXPECTED_STAGING_REF="hflwlsbqehbvjwfzzesu"
DEFAULT_STAGING_URL="https://${EXPECTED_STAGING_REF}.supabase.co"
DEFAULT_STAGING_PUB_KEY="sb_publishable_gQTCp77_0-uympsI5mKzMw_BSXx9TyE"

# Extract ONLY public Google Web Client ID (prefer .env.multiplayer.staging, fallback .env)
ENV_FILE=""
if [ -f "$REPO_ROOT/.env.multiplayer.staging" ]; then
  ENV_FILE="$REPO_ROOT/.env.multiplayer.staging"
elif [ -f "$REPO_ROOT/.env" ]; then
  ENV_FILE="$REPO_ROOT/.env"
fi

if [ -z "${EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID:-}" ] && [ -n "$ENV_FILE" ]; then
  EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID="$(grep -E '^EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID=' "$ENV_FILE" | tail -n1 | cut -d= -f2- | tr -d '\r' | sed -e 's/^"//' -e 's/"$//' -e "s/^'//" -e "s/'$//")"
fi

SECRET_FOR_LEAK_CHECK=""
if [ -n "$ENV_FILE" ]; then
  SECRET_FOR_LEAK_CHECK="$(grep -E '^SUPABASE_AUTH_GOOGLE_SECRET=' "$ENV_FILE" | tail -n1 | cut -d= -f2- | tr -d '\r' | sed -e 's/^"//' -e 's/"$//' -e "s/^'//" -e "s/'$//")"
fi
if [ -z "$SECRET_FOR_LEAK_CHECK" ] && [ -f "$REPO_ROOT/.env" ]; then
  SECRET_FOR_LEAK_CHECK="$(grep -E '^SUPABASE_AUTH_GOOGLE_SECRET=' "$REPO_ROOT/.env" | tail -n1 | cut -d= -f2- | tr -d '\r' | sed -e 's/^"//' -e 's/"$//' -e "s/^'//" -e "s/'$//")"
fi

# Scrub ALL server-side secrets from build env
unset SUPABASE_AUTH_GOOGLE_SECRET SUPABASE_AUTH_GOOGLE_CLIENT_ID SUPABASE_DB_PASSWORD SUPABASE_ACCESS_TOKEN STAGING_SUPABASE_SERVICE_ROLE_KEY || true

if [ -z "${EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID:-}" ]; then
  echo "ERROR: EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID is required in .env.multiplayer.staging or .env."
  exit 1
fi

EXPO_PUBLIC_SUPABASE_URL="${EXPO_PUBLIC_SUPABASE_URL:-$DEFAULT_STAGING_URL}"
EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY="${EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY:-$DEFAULT_STAGING_PUB_KEY}"

# Fail-closed staging safety checks
if ! echo "$EXPO_PUBLIC_SUPABASE_URL" | grep -qE "^https://"; then
  echo "CRITICAL: Staging APK requires HTTPS backend URL (got $EXPO_PUBLIC_SUPABASE_URL)."
  exit 1
fi
if ! echo "$EXPO_PUBLIC_SUPABASE_URL" | grep -qF "$EXPECTED_STAGING_REF"; then
  echo "CRITICAL: Staging URL does not match expected project ref ${EXPECTED_STAGING_REF}."
  exit 1
fi
if echo "$EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY" | grep -qiE "^sb_secret_|service_role"; then
  echo "CRITICAL: Privileged key rejected for staging APK build!"
  exit 1
fi

ANDROID_ARCHS="${ANDROID_ARCHS:-arm64-v8a}"
if [ "$ANDROID_ARCHS" = "arm64-v8a" ]; then
  ABI_LABEL="arm64"
elif [ "$ANDROID_ARCHS" = "x86_64" ]; then
  ABI_LABEL="x86_64"
else
  ABI_LABEL="$(echo "$ANDROID_ARCHS" | tr ',' '_')"
fi
APK_FILENAME="${APK_FILENAME:-capital-boss-staging-multiplayer-2.3.4-${ABI_LABEL}.apk}"

export EXPO_PUBLIC_APP_ENV="development"
export EXPO_PUBLIC_ADMOB_TEST_MODE="true"
export EXPO_PUBLIC_MULTIPLAYER_ENABLED="true"
export EXPO_PUBLIC_MULTIPLAYER_ENV="staging"
export EXPO_PUBLIC_STAGING_PROJECT_REF="$EXPECTED_STAGING_REF"
export EXPO_PUBLIC_ANDROID_DEV_PACKAGE="com.capitalboss.app.dev"
export EXPO_PUBLIC_ALLOW_LOCAL_CLEARTEXT="false"
export EXPO_PUBLIC_LOCAL_CLEARTEXT_HOST=""
export EXPO_PUBLIC_SUPABASE_URL
export EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY
export EXPO_PUBLIC_PLAY_GAMES_APP_ID="${EXPO_PUBLIC_PLAY_GAMES_APP_ID:-145149838632}"
export EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID

echo "=== Staging Build Configuration ==="
echo "  Package:     $EXPO_PUBLIC_ANDROID_DEV_PACKAGE (side-by-side)"
echo "  MP Env:      $EXPO_PUBLIC_MULTIPLAYER_ENV"
echo "  ABIs:        $ANDROID_ARCHS"
echo "  Backend URL: $EXPO_PUBLIC_SUPABASE_URL"
echo "  Cleartext:   $EXPO_PUBLIC_ALLOW_LOCAL_CLEARTEXT (HTTPS-only)"
echo "  AdMob Test:  $EXPO_PUBLIC_ADMOB_TEST_MODE"
echo "  Google CID:  CONFIGURED (len=${#EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID})"
echo "  Server Sec:  UNSET"
echo "  Output APK:  $OUT_DIR/$APK_FILENAME"

cd "$REPO_ROOT"
if [ "${CLEAN_PREBUILD:-0}" = "1" ] || [ ! -d "$REPO_ROOT/android" ]; then
  npx expo prebuild --platform android --clean --no-install
else
  npx expo prebuild --platform android --no-install
fi

# Force Expo/Metro JS bundle regeneration so staging env vars are always freshly embedded
rm -rf "$REPO_ROOT/android/app/build/generated/assets/createBundleReleaseJsAndAssets" \
       "$REPO_ROOT/android/app/build/intermediates/assets/release"

T0=$(date +%s)
cd "$REPO_ROOT/android"
./gradlew assembleRelease -PreactNativeArchitectures="$ANDROID_ARCHS" --no-daemon 2>&1 | tee "$BUILD_LOG_DIR/gradle-${ABI_LABEL}.log"
T1=$(date +%s)
DURATION=$((T1 - T0))

APK_SRC="$REPO_ROOT/android/app/build/outputs/apk/release/app-release.apk"
APK_DST="$OUT_DIR/${APK_FILENAME}"
if [ ! -f "$APK_SRC" ]; then
  echo "ERROR: APK not found at $APK_SRC"
  exit 1
fi

cp -f "$APK_SRC" "$APK_DST"
sha256sum "$APK_DST" > "${APK_DST}.sha256"

BUILD_TOOLS_DIR="$(ls -d "$ANDROID_HOME/build-tools/"* | sort -V | tail -n1)"
"$BUILD_TOOLS_DIR/apksigner" verify --verbose --print-certs "$APK_DST" > "$BUILD_LOG_DIR/apksigner-${ABI_LABEL}.txt"
"$BUILD_TOOLS_DIR/aapt2" dump badging "$APK_DST" > "$BUILD_LOG_DIR/aapt2-badging-${ABI_LABEL}.txt"
"$BUILD_TOOLS_DIR/aapt2" dump xmltree "$APK_DST" --file AndroidManifest.xml > "$BUILD_LOG_DIR/aapt2-manifest-${ABI_LABEL}.txt"

echo "=== Staging Bundle & Security Gates ==="
CID_MATCHES="$(unzip -p "$APK_DST" assets/index.android.bundle | grep -aoF "$EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID" | wc -l || true)"
URL_MATCHES="$(unzip -p "$APK_DST" assets/index.android.bundle | grep -aoF "$EXPO_PUBLIC_SUPABASE_URL" | wc -l || true)"
LOCAL_IP_LEAK="$(unzip -p "$APK_DST" assets/index.android.bundle | grep -aoE "192\.168\.0\.17:54321|127\.0\.0\.1:54321" | wc -l || true)"
SECRET_LEAK=0
if [ -n "$SECRET_FOR_LEAK_CHECK" ]; then
  SECRET_LEAK="$(unzip -p "$APK_DST" assets/index.android.bundle | grep -aoF "$SECRET_FOR_LEAK_CHECK" | wc -l || true)"
fi
CLEARTEXT_ATTR="$(grep -c "networkSecurityConfig" "$BUILD_LOG_DIR/aapt2-manifest-${ABI_LABEL}.txt" || true)"
CRED_MOD_PRESENT="$(unzip -p "$APK_DST" assets/index.android.bundle | grep -aoF "CapitalBossGoogleAuth" | wc -l || true)"
FEEDBACK_URL_CFG="$(grep -E '^EXPO_PUBLIC_FEEDBACK_FORM_ACTION_URL=' "$REPO_ROOT/.env" 2>/dev/null | tail -n1 | cut -d= -f2- | tr -d '\r' | sed -e 's/^"//' -e 's/"$//' -e "s/^'//" -e "s/'$//" || true)"
FEEDBACK_FORM_EMBEDDED="$(unzip -p "$APK_DST" assets/index.android.bundle | grep -aoF "forms/d/e/" | wc -l || true)"

echo "BUNDLE_WEB_CLIENT_ID_EMBEDDED=$CID_MATCHES"
echo "BUNDLE_STAGING_URL_EMBEDDED=$URL_MATCHES"
echo "BUNDLE_LOCAL_IP_LEAKED=$LOCAL_IP_LEAK"
echo "BUNDLE_GOOGLE_SECRET_LEAKED=$SECRET_LEAK"
echo "MANIFEST_DEV_CLEARTEXT_XML_COUNT=$CLEARTEXT_ATTR"
echo "CREDENTIAL_MANAGER_MODULE_REFS=$CRED_MOD_PRESENT"
echo "BUNDLE_FEEDBACK_FORM_EMBEDDED=$FEEDBACK_FORM_EMBEDDED"

[ "$CID_MATCHES" -ge 1 ] || { echo "FAIL: Google Web Client ID missing"; exit 1; }
[ "$URL_MATCHES" -ge 1 ] || { echo "FAIL: Staging URL missing"; exit 1; }
[ "$LOCAL_IP_LEAK" -eq 0 ] || { echo "FAIL: Local IP leaked into staging bundle!"; exit 1; }
[ "$SECRET_LEAK" -eq 0 ] || { echo "CRITICAL: Google OAuth secret leaked into staging APK!"; exit 1; }
[ "$CLEARTEXT_ATTR" -eq 0 ] || { echo "FAIL: Dev cleartext networkSecurityConfig leaked into staging manifest!"; exit 1; }
if [ -n "$FEEDBACK_URL_CFG" ]; then
  [ "$FEEDBACK_FORM_EMBEDDED" -ge 1 ] || { echo "FAIL: Feedback Google Form endpoint missing from compiled bundle!"; exit 1; }
fi

echo "=== STAGING BUILD COMPLETE ==="
echo "DURATION_SEC=$DURATION"
echo "APK=$APK_DST"
echo "APK_BYTES=$(stat -c%s "$APK_DST")"
cat "${APK_DST}.sha256"
grep -E "^(package:|minSdkVersion:|targetSdkVersion:|application-label:|native-code:)" "$BUILD_LOG_DIR/aapt2-badging-${ABI_LABEL}.txt"
grep -E "Verified using v2|V2 Signer: certificate (DN|SHA-1|SHA-256)" "$BUILD_LOG_DIR/apksigner-${ABI_LABEL}.txt"
