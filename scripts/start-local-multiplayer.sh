#!/usr/bin/env bash
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$REPO_ROOT"

ARTIFACTS_DIR="/home/huguitto/capital-boss-research/phase-2.3.1/artifacts"
APK_PATH="${APK_PATH:-$(ls -t "$ARTIFACTS_DIR"/capital-boss-dev-multiplayer-*.apk 2>/dev/null | head -n1 || true)}"
PROXY_LOG="/tmp/capital-boss-lan-proxy.log"
API_PORT="54321"
WSL_VM_CREATOR_ID="{40E0AC32-46A5-438A-A0B2-2B479E8F2E90}"
WIN_RULE_NAME="Capital Boss Local Supabase API 54321"
HV_RULE_NAME="Capital-Boss-WSL-Supabase-54321"

echo "=== 1. Starting / verifying local Supabase (preserving data & Google OAuth) ==="
"$REPO_ROOT/scripts/start-local-supabase.sh"

LOCAL_CODE="$(curl -sS -m 5 -o /dev/null -w '%{http_code}' "http://127.0.0.1:${API_PORT}/auth/v1/health" || echo "000")"
echo "LOCALHOST_HEALTH=${LOCAL_CODE}"
if [ "$LOCAL_CODE" != "200" ]; then
  echo "ERROR: Local Auth health check failed on http://127.0.0.1:${API_PORT}/auth/v1/health (HTTP ${LOCAL_CODE})."
  exit 1
fi

# Detect active private LAN IPv4 (override via LOCAL_LAN_IP)
if [ -n "${LOCAL_LAN_IP:-}" ]; then
  LAN_IP="$LOCAL_LAN_IP"
else
  LAN_IP="$(ip -4 route get 1.1.1.1 2>/dev/null | awk '{for (i=1;i<=NF;i++) if ($i=="src") {print $(i+1); exit}}' || true)"
  if [ -z "$LAN_IP" ]; then
    LAN_IP="$(hostname -I 2>/dev/null | tr ' ' '\n' | grep -E '^(10\.|192\.168\.|172\.(1[6-9]|2[0-9]|3[01])\.)' | head -n1 || true)"
  fi
fi

if [ -z "$LAN_IP" ] || ! echo "$LAN_IP" | grep -qE '^(10\.|192\.168\.|172\.(1[6-9]|2[0-9]|3[01])\.|100\.(6[4-9]|[7-9][0-9]|1[01][0-9]|12[0-7])\.)'; then
  echo "ERROR: Could not detect a valid private LAN IPv4 (got '${LAN_IP:-empty}'). Set LOCAL_LAN_IP explicitly."
  exit 1
fi

echo "=== 2. Checking APK embedded backend IP ==="
echo "DETECTED_LAN_IP=${LAN_IP}"
if [ -f "$APK_PATH" ]; then
  APK_URL="$(unzip -p "$APK_PATH" assets/index.android.bundle | grep -aoE "http://[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+:${API_PORT}" | sort -u | head -n1 || true)"
  echo "APK_EMBEDDED_URL=${APK_URL:-NOT_FOUND}"
  if [ "$APK_URL" = "http://${LAN_IP}:${API_PORT}" ]; then
    echo "APK_IP_MATCH=true"
  else
    echo "APK_IP_MATCH=false"
    echo "WARNING: DHCP changed the host IP (APK has '${APK_URL:-none}', host is 'http://${LAN_IP}:${API_PORT}')."
    echo "         Rebuild the dev APK with: LOCAL_LAN_IP=${LAN_IP} ./scripts/build-local-dev-apk.sh"
  fi
else
  echo "APK_EMBEDDED_URL=APK_NOT_FOUND"
fi

echo "=== 3. Ensuring narrow LAN API proxy (${LAN_IP}:${API_PORT} -> 127.0.0.1:${API_PORT}) ==="
if ss -tln 2>/dev/null | grep -qE "[[:space:]]${LAN_IP}:${API_PORT}[[:space:]]"; then
  echo "LAN_PROXY_STATUS=ALREADY_RUNNING"
else
  # Stop any stale proxy bound to an old IP
  pkill -f "node scripts/lan-api-proxy.js" 2>/dev/null || true
  nohup node "$REPO_ROOT/scripts/lan-api-proxy.js" "$LAN_IP" "$API_PORT" > "$PROXY_LOG" 2>&1 < /dev/null &
  PROXY_PID=$!
  READY=0
  for _ in 1 2 3 4 5 6 7 8 9 10; do
    if ss -tln 2>/dev/null | grep -qE "[[:space:]]${LAN_IP}:${API_PORT}[[:space:]]"; then
      READY=1
      break
    fi
    sleep 0.5
  done
  if [ "$READY" -ne 1 ]; then
    echo "ERROR: LAN API proxy (PID ${PROXY_PID}) failed to bind ${LAN_IP}:${API_PORT}. Log:"
    cat "$PROXY_LOG" 2>/dev/null || true
    exit 1
  fi
  echo "LAN_PROXY_STATUS=STARTED (PID=${PROXY_PID}, log=${PROXY_LOG})"
fi

LAN_CODE="$(curl -sS -m 5 -o /dev/null -w '%{http_code}' "http://${LAN_IP}:${API_PORT}/auth/v1/health" || echo "000")"
echo "LAN_PROXY_HEALTH=${LAN_CODE}"
if [ "$LAN_CODE" != "200" ]; then
  echo "ERROR: Health check via LAN proxy failed on http://${LAN_IP}:${API_PORT}/auth/v1/health (HTTP ${LAN_CODE})."
  exit 1
fi

echo "=== 4. Verifying PostgreSQL (54322) & Studio (29989) remain loopback-only ==="
EXPOSED_SENSITIVE="$(ss -tln 2>/dev/null | grep -E ':(54322|29989)[[:space:]]' | grep -vE '[[:space:]]127\.0\.0\.1:(54322|29989)[[:space:]]' || true)"
if [ -n "$EXPOSED_SENSITIVE" ]; then
  echo "CRITICAL: Sensitive port is NOT loopback-only!"
  echo "$EXPOSED_SENSITIVE"
  exit 1
fi
echo "DB_AND_STUDIO_ISOLATED=true"

echo "=== 5. Checking Windows host firewall (read-only) ==="
if command -v powershell.exe >/dev/null 2>&1; then
  FW_CHECK="$(timeout 12 powershell.exe -NoProfile -NonInteractive -InputFormat None -Command "
    \$lanIp = '${LAN_IP}';
    \$alias = (Get-NetIPAddress -AddressFamily IPv4 -IPAddress \$lanIp -ErrorAction SilentlyContinue | Select-Object -First 1 -ExpandProperty InterfaceAlias);
    \$prof = if (\$alias) { Get-NetConnectionProfile -InterfaceAlias \$alias -ErrorAction SilentlyContinue | Select-Object -First 1 -ExpandProperty NetworkCategory } else { 'Unknown' };
    \$defRule = [bool](Get-NetFirewallRule -DisplayName '${WIN_RULE_NAME}' -ErrorAction SilentlyContinue | Where-Object { \$_.Enabled -eq 'True' -and \$_.Action -eq 'Allow' });
    \$hvRule = [bool](Get-NetFirewallHyperVRule -Name '${HV_RULE_NAME}' -ErrorAction SilentlyContinue | Where-Object { \$_.Enabled -eq 'True' -and \$_.Action -eq 'Allow' });
    Write-Output \"ALIAS=\$alias\";
    Write-Output \"NET_PROFILE=\$prof\";
    Write-Output \"DEFENDER_RULE_54321=\$defRule\";
    Write-Output \"HYPERV_RULE_54321=\$hvRule\";
  " < /dev/null 2>/dev/null | tr -d '\r' || true)"

  if [ -n "$FW_CHECK" ]; then
    echo "$FW_CHECK"
    NET_PROFILE="$(echo "$FW_CHECK" | awk -F= '/^NET_PROFILE=/{print $2}')"
    DEF_OK="$(echo "$FW_CHECK" | awk -F= '/^DEFENDER_RULE_54321=/{print $2}')"
    HV_OK="$(echo "$FW_CHECK" | awk -F= '/^HYPERV_RULE_54321=/{print $2}')"
    ALIAS="$(echo "$FW_CHECK" | awk -F= '/^ALIAS=/{print $2}')"
    if [ "$NET_PROFILE" = "Private" ] && [ "$DEF_OK" = "True" ] && [ "$HV_OK" = "True" ]; then
      echo "WINDOWS_FIREWALL_READY=true"
    else
      echo "WINDOWS_FIREWALL_READY=false"
      echo "ACTION REQUIRED (run once in Windows PowerShell as Administrator):"
      if [ "$NET_PROFILE" != "Private" ]; then
        echo "  Set-NetConnectionProfile -InterfaceAlias \"${ALIAS:-Ethernet}\" -NetworkCategory Private"
      fi
      if [ "$DEF_OK" != "True" ]; then
        echo "  New-NetFirewallRule -DisplayName \"${WIN_RULE_NAME}\" -Direction Inbound -Protocol TCP -LocalPort ${API_PORT} -RemoteAddress LocalSubnet -Profile Private -Action Allow"
      fi
      if [ "$HV_OK" != "True" ]; then
        echo "  New-NetFirewallHyperVRule -Name \"${HV_RULE_NAME}\" -DisplayName \"Capital Boss WSL Supabase API ${API_PORT}\" -Direction Inbound -VMCreatorId \"${WSL_VM_CREATOR_ID}\" -Protocol TCP -LocalPorts ${API_PORT} -RemoteAddresses LocalSubnet -Profiles Private -Action Allow"
      fi
    fi
  else
    echo "WINDOWS_FIREWALL_READY=UNKNOWN (PowerShell check timed out)"
  fi
else
  echo "WINDOWS_FIREWALL_READY=SKIPPED (non-WSL environment)"
fi

echo "=== READY ==="
echo "Android verification URL: http://${LAN_IP}:${API_PORT}/auth/v1/health"
