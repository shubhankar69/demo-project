import { Injectable } from '@nestjs/common';

import { readInt, readOneOf, readRequired } from '@demo/platform';
import type { ResilienceConfig } from '@demo/platform';

export interface AppConfig {
  port: number;
  jwtSecret: string;
  identityBaseUrl: string;
  paymentBaseUrl: string;
  identityTimeoutMs: number;
  paymentTimeoutMs: number;
  identityMaxAttempts: number;
  paymentMaxAttempts: number;
  retryBackoffBaseMs: number;
  retryBackoffMaxMs: number;
  circuitErrorThresholdPercentage: number;
  circuitVolumeThreshold: number;
  circuitRollingCountTimeoutMs: number;
  circuitResetMs: number;
  corsOrigins: string[];
  rateLimitEnabled: boolean;
  rateLimitWindowMs: number;
  rateLimitMax: number;
  authRateLimitMax: number;
  nodeEnv: string;
}

const SERVICE = 'aggregator-service';

/**
 * Reads and validates the environment once, at boot. A missing or malformed
 * value stops the service from starting rather than failing later on the
 * first request.
 *
 * This is a plain function so it can be tested without starting Nest.
 */
export function loadConfig(env: NodeJS.ProcessEnv): AppConfig {
  return {
    port: readInt(env, 'PORT', 3000, SERVICE),
    jwtSecret: readRequired(env, 'JWT_SECRET', SERVICE),
    identityBaseUrl: (env.IDENTITY_BASE_URL ?? 'http://localhost:3001').replace(/\/$/, ''),
    paymentBaseUrl: (env.PAYMENT_BASE_URL ?? 'http://localhost:3002').replace(/\/$/, ''),
    identityTimeoutMs: readInt(env, 'IDENTITY_TIMEOUT_MS', 3000, SERVICE),
    paymentTimeoutMs: readInt(env, 'PAYMENT_TIMEOUT_MS', 5000, SERVICE),
    identityMaxAttempts: readInt(env, 'IDENTITY_MAX_ATTEMPTS', 3, SERVICE),
    paymentMaxAttempts: readInt(env, 'PAYMENT_MAX_ATTEMPTS', 3, SERVICE),
    retryBackoffBaseMs: readInt(env, 'RETRY_BACKOFF_BASE_MS', 100, SERVICE),
    retryBackoffMaxMs: readInt(env, 'RETRY_BACKOFF_MAX_MS', 2000, SERVICE),
    circuitErrorThresholdPercentage: readInt(
      env,
      'CIRCUIT_ERROR_THRESHOLD_PERCENTAGE',
      50,
      SERVICE,
    ),
    circuitVolumeThreshold: readInt(env, 'CIRCUIT_VOLUME_THRESHOLD', 5, SERVICE),
    circuitRollingCountTimeoutMs: readInt(
      env,
      'CIRCUIT_ROLLING_COUNT_TIMEOUT_MS',
      10_000,
      SERVICE,
    ),
    circuitResetMs: readInt(env, 'CIRCUIT_RESET_MS', 30_000, SERVICE),
    corsOrigins: readOrigins(env),
    rateLimitEnabled: readBoolean(env, 'RATE_LIMIT_ENABLED', true, SERVICE),
    rateLimitWindowMs: readInt(env, 'RATE_LIMIT_WINDOW_MS', 60_000, SERVICE),
    rateLimitMax: readInt(env, 'RATE_LIMIT_MAX', 120, SERVICE),
    authRateLimitMax: readInt(env, 'AUTH_RATE_LIMIT_MAX', 10, SERVICE),
    nodeEnv: env.NODE_ENV ?? 'development',
  };
}

/**
 * The resilience rules for one upstream.
 *
 * The timeout is the deadline for the whole call, and the cap on any one
 * attempt. A failure that comes back fast leaves room for another attempt;
 * a failure that used the budget leaves none.
 */
export function resilienceFor(
  timeoutMs: number,
  maxAttempts: number,
  config: ConfigService,
): ResilienceConfig {
  return {
    timeoutMs,
    maxAttempts,
    backoffBaseMs: config.get('retryBackoffBaseMs'),
    backoffMaxMs: config.get('retryBackoffMaxMs'),
    errorThresholdPercentage: config.get('circuitErrorThresholdPercentage'),
    volumeThreshold: config.get('circuitVolumeThreshold'),
    rollingCountTimeoutMs: config.get('circuitRollingCountTimeoutMs'),
    circuitResetMs: config.get('circuitResetMs'),
  };
}

/**
 * The browser origins allowed to call the public API.
 *
 * `CORS_ALLOWED_ORIGINS` is the name the security document uses. The
 * frontend document calls it `CORS_ORIGIN`, so a single origin may be given
 * either way.
 *
 * Both web-app origins are allowed by default: `:5173` is the Vite dev
 * server and `:4173` is the Vite preview server, which serves the built
 * app. A browser on an origin that is not on the list is blocked, and the
 * symptom is a CORS error in the browser console.
 */
function readOrigins(env: NodeJS.ProcessEnv): string[] {
  const raw =
    env.CORS_ALLOWED_ORIGINS ??
    env.CORS_ORIGIN ??
    'http://localhost:5173,http://localhost:4173';

  return raw
    .split(',')
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0);
}

function readBoolean(
  env: NodeJS.ProcessEnv,
  key: string,
  fallback: boolean,
  service: string,
): boolean {
  const raw = env[key];
  if (raw === undefined || raw.trim() === '') return fallback;

  const value = readOneOf(env, key, ['true', 'false'] as const, fallback ? 'true' : 'false', service);
  return value === 'true';
}

@Injectable()
export class ConfigService {
  private readonly config: AppConfig = loadConfig(process.env);

  get<K extends keyof AppConfig>(key: K): AppConfig[K] {
    return this.config[key];
  }
}
