const fs = require('fs');
const path = require('path');
const { AndroidConfig, withAndroidManifest, withDangerousMod } = require('@expo/config-plugins');

const CONFIG_RESOURCE_NAME = 'network_security_config_dev';

/**
 * Resolves development-only cleartext HTTP policy.
 * Strictly disabled in preview and production builds, and disabled by default in development.
 */
function resolveLocalDevCleartextConfig(env = process.env) {
  const appEnv = (env.EXPO_PUBLIC_APP_ENV || 'development').trim().toLowerCase();
  const allowFlag = (env.EXPO_PUBLIC_ALLOW_LOCAL_CLEARTEXT || '').trim().toLowerCase();
  const enabled = appEnv === 'development' && (allowFlag === 'true' || allowFlag === '1');
  if (!enabled) {
    return { enabled: false, hosts: [] };
  }

  const hosts = ['127.0.0.1', 'localhost', '10.0.2.2'];
  const extraHost = (env.EXPO_PUBLIC_LOCAL_CLEARTEXT_HOST || '').trim();
  if (extraHost && /^[a-zA-Z0-9.-]+$/.test(extraHost) && !hosts.includes(extraHost)) {
    hosts.push(extraHost);
  }
  return { enabled: true, hosts };
}

function buildNetworkSecurityConfigXml(hosts) {
  const domains = hosts
    .map((h) => `    <domain includeSubdomains="false">${h}</domain>`)
    .join('\n');
  return `<?xml version="1.0" encoding="utf-8"?>
<network-security-config>
  <!-- DEVELOPMENT-ONLY: allows cleartext HTTP exclusively to explicit local Supabase host(s). -->
  <base-config cleartextTrafficPermitted="false" />
  <domain-config cleartextTrafficPermitted="true">
${domains}
  </domain-config>
</network-security-config>
`;
}

/**
 * Development-only Expo Config Plugin adding narrowly scoped Android networkSecurityConfig.
 * Complete no-op unless EXPO_PUBLIC_APP_ENV=development and EXPO_PUBLIC_ALLOW_LOCAL_CLEARTEXT=true.
 */
function withLocalDevCleartext(config) {
  const resolved = resolveLocalDevCleartextConfig(process.env);
  if (!resolved.enabled) {
    return config;
  }

  let next = withDangerousMod(config, [
    'android',
    async (modConfig) => {
      const xmlDir = path.join(modConfig.modRequest.platformProjectRoot, 'app', 'src', 'main', 'res', 'xml');
      fs.mkdirSync(xmlDir, { recursive: true });
      fs.writeFileSync(
        path.join(xmlDir, `${CONFIG_RESOURCE_NAME}.xml`),
        buildNetworkSecurityConfigXml(resolved.hosts),
        'utf8',
      );
      return modConfig;
    },
  ]);

  next = withAndroidManifest(next, (modConfig) => {
    const mainApp = AndroidConfig.Manifest.getMainApplicationOrThrow(modConfig.modResults);
    mainApp.$['android:networkSecurityConfig'] = `@xml/${CONFIG_RESOURCE_NAME}`;
    return modConfig;
  });

  return next;
}

module.exports = withLocalDevCleartext;
module.exports.resolveLocalDevCleartextConfig = resolveLocalDevCleartextConfig;
module.exports.buildNetworkSecurityConfigXml = buildNetworkSecurityConfigXml;
module.exports.withLocalDevCleartext = withLocalDevCleartext;
