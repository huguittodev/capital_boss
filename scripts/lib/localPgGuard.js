/**
 * Fail-closed safety guard for local PostgreSQL test/reset/concurrency scripts.
 * Rejects ANY non-loopback host, ANY `.supabase.co` URL, and the remote Capital Boss
 * project reference `hflwlsbqehbvjwfzzesu`.
 */
'use strict';

const ALLOWED_LOCAL_HOSTS = new Set(['127.0.0.1', 'localhost', '::1']);
const FORBIDDEN_MARKERS = ['supabase.co', 'hflwlsbqehbvjwfzzesu', 'pooler.supabase.com'];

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
    const lower = rawConnection.toLowerCase();
    for (const marker of FORBIDDEN_MARKERS) {
      if (lower.includes(marker)) {
        throw new Error(`[LocalPgGuard] Refusing remote Supabase target matching "${marker}".`);
      }
    }
    const parsed = new URL(rawConnection);
    if (!ALLOWED_LOCAL_HOSTS.has(parsed.hostname.toLowerCase())) {
      throw new Error(`[LocalPgGuard] Host "${parsed.hostname}" is not in local loopback allowlist.`);
    }
    return { host: parsed.hostname, port: Number(parsed.port || 5432), database: parsed.pathname.replace(/^\//, '') };
  }

  const host = String(target.host || '').trim().toLowerCase();
  const port = Number(target.port);
  const database = String(target.database || '').trim();

  for (const marker of FORBIDDEN_MARKERS) {
    if (host.includes(marker) || database.toLowerCase().includes(marker)) {
      throw new Error(`[LocalPgGuard] Refusing remote Supabase target matching "${marker}".`);
    }
  }

  if (!ALLOWED_LOCAL_HOSTS.has(host)) {
    throw new Error(`[LocalPgGuard] Host "${host}" is not allowed. Only 127.0.0.1 / localhost / ::1 permitted.`);
  }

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

  return { host, port, database };
}

module.exports = {
  ALLOWED_LOCAL_HOSTS,
  FORBIDDEN_MARKERS,
  assertLocalDisposableTarget,
};
