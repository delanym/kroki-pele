import { readFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';

export const NAME = 'pele';

// Pele exports its package.json, so the registered version is always the installed one.
export const PELE_VERSION = JSON.parse(readFileSync(new URL(import.meta.resolve('pele/package.json')), 'utf8')).version;

function integer(env, name, fallback, min = 1, max = Number.MAX_SAFE_INTEGER) {
  const value = env[name];
  if (value === undefined || value === '') return fallback;
  const number = Number(value);
  if (!Number.isInteger(number) || number < min || number > max) {
    throw new Error(`${name} must be an integer between ${min} and ${max}, got: '${value}'`);
  }
  return number;
}

function boolean(env, name, fallback) {
  const value = env[name]?.toLowerCase();
  if (value === undefined || value === '') return fallback;
  if (value !== 'true' && value !== 'false') throw new Error(`${name} must be true or false, got: '${value}'`);
  return value === 'true';
}

export function readConfig(env = process.env) {
  const port = integer(env, 'KROKI_PELE_PORT', 8010, 1, 65535);
  const address = env.KROKI_PELE_ADDRESS || NAME;
  const match = /^([^:/\s]+)(?::(\d+))?$/.exec(address);
  if (match === null) throw new Error(`KROKI_PELE_ADDRESS must have the form host[:port], got: '${address}'`);
  return {
    port,
    gatewayUrl: new URL(env.KROKI_GATEWAY_URL || 'http://kroki:8000').href.replace(/\/+$/, ''),
    token: env.KROKI_COMPANION_REGISTRATION_TOKEN || undefined,
    advertisedHost: match[1],
    advertisedPort: match[2] === undefined ? port : integer({ port: match[2] }, 'port', port, 1, 65535),
    heartbeatMs: integer(env, 'KROKI_PELE_HEARTBEAT_INTERVAL_MS', 30_000),
    timeoutMs: integer(env, 'KROKI_PELE_TIMEOUT_MS', 5_000),
    workers: integer(env, 'KROKI_PELE_WORKERS', Math.min(4, Math.max(2, availableParallelism())), 1, 64),
    maxBodySize: integer(env, 'KROKI_PELE_MAX_BODY_SIZE', 1024 * 1024),
    render: {
      limit: integer(env, 'KROKI_PELE_MAX_TEXT_SIZE', 50_000),
      links: boolean(env, 'KROKI_PELE_LINKS', true),
      images: boolean(env, 'KROKI_PELE_IMAGES', false),
    },
  };
}
