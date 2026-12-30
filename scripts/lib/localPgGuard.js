/**
 * Fail-closed safety guard for local PostgreSQL, Auth, PostgREST, and Supabase test/reset scripts.
 * Rejects ANY non-loopback host, 0.0.0.0, malformed URLs, ANY `.supabase.co` URL, and the remote
 * Capital Boss project reference `hflwlsbqehbvjwfzzesu`.
 */
'use strict';

const ALLOWED_LOCAL_HOSTS = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);
const FORBIDDEN_MARKERS = ['supabase.co', 'supabase.in', 'hflwlsbqehbvjwfzzesu', 'pooler.supabase.com'];

function normalizeHost(rawHost) {
  return String(rawHost || '').trim().toLowerCase().replace(/^\[|\]$/g, '');
}

function assertNoForbiddenMarkers(value, label) {
  const lower = String(value || '').toLowerCase();
  for (const marker of FORBIDDEN_MARKERS) {
    if (lower.includes(marker)) {
      throw new Error(`[LocalPgGuard] Refusing remote Supabase target (${label}) matching "${marker}".`);
    }
  }
}

function assertLoopbackHost(hostname, label) {
  const norm = normalizeHost(hostname);
  if (!norm || norm === '0.0.0.0' || norm === '::') {
    throw new Error(`[LocalPgGuard] Host "${hostname}" (${label}) is not an explicit loopback address.`);
  }
  if (!ALLOWED_LOCAL_HOSTS.has(norm) && !/^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(norm)) {
    throw new Error(`[LocalPgGuard] Host "${hostname}" (${label}) is not allowed. Only loopback addresses permitted.`);
  }
  return norm;
}

/**
 * Validates that a target database config strictly points to a disposable local PostgreSQL instance.
 * Throws loudly on any ambiguity or remote indicator.
 */
function assertLocalDisposableTarget(target) {
  if (!target || typeof target !== 'object') {
    throw new Error('[LocalPgGuard] Missing target configuration (fail-closed).');
  }

  const envMode = String(process.env.CAPITAL_BOSS_DB_TEST_ENV || 'local_disposable').trim().toLowerCase();
  if (envMode !== 'local_disposable') {
    throw new Error(`[LocalPgGuard] Refusing to run with CAPITAL_BOSS_DB_TEST_ENV=${envMode}. Must be local_disposable.`);
  }

  const rawConnection = String(target.connectionString || '');
  if (rawConnection) {
    assertNoForbiddenMarkers(rawConnection, 'connectionString');
    let parsed;
    try {
      parsed = new URL(rawConnection);
    } catch {
      throw new Error('[LocalPgGuard] Malformed PostgreSQL connectionString (fail-closed).');
    }
    if (parsed.protocol !== 'postgres:' && parsed.protocol !== 'postgresql:') {
      throw new Error(`[LocalPgGuard] Disallowed protocol "${parsed.protocol}" in connectionString.`);
    }
    const host = assertLoopbackHost(parsed.hostname, 'connectionString');
    const port = Number(parsed.port || 5432);
    if (!Number.isInteger(port) || port < 1024 || port > 65535) {
      throw new Error(`[LocalPgGuard] Port "${port}" must be a non-privileged local port (1024..65535).`);
    }
    const database = parsed.pathname.replace(/^\//, '');
    if (database && !/^cb_mp_local_test(?:_[a-z0-9_]+)?$/.test(database)) {
      throw new Error(`[LocalPgGuard] Database "${database}" must match disposable test naming pattern cb_mp_local_test*.`);
    }
    return { host, port, database };
  }

  const host = String(target.host || '').trim();
  const port = Number(target.port);
  const database = String(target.database || '').trim();

  assertNoForbiddenMarkers(host, 'host');
  assertNoForbiddenMarkers(database, 'database');
  const normHost = assertLoopbackHost(host, 'host');

  if (!Number.isInteger(port) || port < 1024 || port > 65535) {
    throw new Error(`[LocalPgGuard] Port "${port}" must be a non-privileged local port (1024..65535).`);
  }

  if (!database || !/^cb_mp_local_test(?:_[a-z0-9_]+)?$/.test(database)) {
    throw new Error(
      `[LocalPgGuard] Database "${database}" must match disposable test naming pattern cb_mp_local_test*.`,
    );
  }

  if (target.disposable !== true) {
    throw new Error('[LocalPgGuard] Target must explicitly declare disposable: true.');
  }

  return { host: normHost, port, database };
}

/**
 * Validates that an HTTP Auth / PostgREST / Supabase endpoint strictly targets local loopback.
 */
function assertLocalHttpEndpoint(urlStr, label = 'http_endpoint') {
  if (typeof urlStr !== 'string' || !urlStr.trim()) {
    throw new Error(`[LocalPgGuard] Empty ${label} (fail-closed).`);
  }
  assertNoForbiddenMarkers(urlStr, label);
  let parsed;
  try {
    parsed = new URL(urlStr.trim());
  } catch {
    throw new Error(`[LocalPgGuard] Malformed URL for ${label} (fail-closed).`);
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error(`[LocalPgGuard] Disallowed protocol "${parsed.protocol}" for ${label}.`);
  }
  if (parsed.username || parsed.password) {
    throw new Error(`[LocalPgGuard] Embedded credentials forbidden in ${label}.`);
  }
  const host = assertLoopbackHost(parsed.hostname, label);
  return { origin: parsed.origin, host, port: parsed.port ? Number(parsed.port) : parsed.protocol === 'https:' ? 443 : 80 };
}

module.exports = {
  ALLOWED_LOCAL_HOSTS,
  FORBIDDEN_MARKERS,
  assertLocalDisposableTarget,
  assertLocalHttpEndpoint,
};
