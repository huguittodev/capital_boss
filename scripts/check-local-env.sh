#!/usr/bin/env bash
set -euo pipefail

export JAVA_HOME="${JAVA_HOME:-$HOME/local-tools/jdk-17}"
export ANDROID_HOME="${ANDROID_HOME:-$HOME/Android/Sdk}"
export PATH="$HOME/.local/bin:$JAVA_HOME/bin:$ANDROID_HOME/cmdline-tools/latest/bin:$ANDROID_HOME/platform-tools:$PATH"

echo "=== Capital Boss Local Toolchain Check ==="
for tool in node npm npx git psql supabase java javac keytool adb sdkmanager; do
  if command -v "$tool" >/dev/null 2>&1; then
    echo "OK   $tool -> $(command -v "$tool")"
  else
    echo "MISS $tool"
  fi
done

echo "--- Versions ---"
node --version 2>/dev/null || true
npm --version 2>/dev/null || true
supabase --version 2>/dev/null || true
java -version 2>&1 | head -n 2 || true
adb version 2>&1 | head -n 2 || true
echo "--- Connected Android Devices ---"
adb devices 2>/dev/null || true
