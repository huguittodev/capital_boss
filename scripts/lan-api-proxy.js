#!/usr/bin/env node
/**
 * Narrow, development-only TCP proxy exposing ONLY the local Supabase API Gateway
 * port (54321) on a specific trusted LAN interface (e.g. 192.168.0.17:54321 -> 127.0.0.1:54321).
 *
 * Security invariants (fail-closed):
 *   - NEVER binds to 0.0.0.0 or :: (wildcard).
 *   - NEVER forwards PostgreSQL (54322), Studio (29989), or any port other than 54321.
 *   - NEVER targets any remote host — target is hardcoded to 127.0.0.1:54321.
 */
'use strict';

const net = require('net');
const os = require('os');

const ALLOWED_PORT = 54321;
const TARGET_HOST = '127.0.0.1';
const TARGET_PORT = 54321;

function detectLanIp() {
  const ifaces = os.networkInterfaces();
  for (const name of Object.keys(ifaces)) {
    for (const info of ifaces[name] || []) {
      if (info.family === 'IPv4' && !info.internal) {
        return info.address;
      }
    }
  }
  return '';
}

const bindHost = (process.argv[2] || process.env.LOCAL_LAN_IP || detectLanIp()).trim();
const bindPort = Number(process.argv[3] || ALLOWED_PORT);

if (!bindHost || bindHost === '0.0.0.0' || bindHost === '::') {
  console.error('[LAN Proxy] Refusing wildcard or empty bind host. Provide an explicit LAN IPv4 (e.g. 192.168.0.17).');
  process.exit(1);
}

if (
  !/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.)/.test(bindHost) &&
  bindHost !== '127.0.0.1'
) {
  console.error(`[LAN Proxy] Refusing non-private bind address "${bindHost}". Only RFC1918/CGNAT/loopback allowed.`);
  process.exit(1);
}

if (!Number.isInteger(bindPort) || bindPort !== ALLOWED_PORT) {
  console.error(`[LAN Proxy] Refusing port ${bindPort}. Only Supabase API Gateway port ${ALLOWED_PORT} may be forwarded.`);
  process.exit(1);
}

const server = net.createServer((clientSocket) => {
  const upstream = net.createConnection({ host: TARGET_HOST, port: TARGET_PORT });
  clientSocket.pipe(upstream);
  upstream.pipe(clientSocket);
  const cleanup = () => {
    clientSocket.destroy();
    upstream.destroy();
  };
  clientSocket.on('error', cleanup);
  upstream.on('error', cleanup);
});

server.on('error', (err) => {
  console.error('[LAN Proxy] Error:', err.message);
  process.exit(1);
});

server.listen(bindPort, bindHost, () => {
  console.log(`[LAN Proxy] Forwarding ONLY ${bindHost}:${bindPort} -> ${TARGET_HOST}:${TARGET_PORT}`);
  console.log('[LAN Proxy] PostgreSQL (54322) and Studio (29989) remain strictly loopback-only.');
});
