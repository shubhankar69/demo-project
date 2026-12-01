import { Injectable } from '@nestjs/common';

import { readInt, readOneOf, readRequired } from '@demo/platform';
import type { ResilienceConfig } from '@demo/platform';

export interface AppConfig {
  port: number;
  databaseUrl: string;
  jwtSecret: string;
  gatewayBaseUrl: string;
  gatewayMode: 'mock' | 'stripe';
  gatewayTimeoutMs: number;
  gatewayMaxRetries: number;
  gatewayBackoffBaseMs: number;
  gatewayBackoffMaxMs: number;
  circuitErrorThresholdPercentage: number;
  circuitVolumeThreshold: number;
  circuitRollingCountTimeoutMs: number;
  circuitResetMs: number;
  stripeSecretKey?: string;
  nodeEnv: string;
}

const SERVICE = 'payment-service';

/**
 * Reads and validates the environment once, at boot. A missing or malformed
 * value stops the service from starting rather than failing later on the
 * first request.
 *
 * This is a plain function so it can be tested without starting Nest.
 */
export function loadConfig(env: NodeJS.ProcessEnv): AppConfig {
  return {
    port: readInt(env, 'PORT', 3002, SERVICE),
    databaseUrl: readRequired(env, 'DATABASE_URL', SERVICE),
    jwtSecret: readRequired(env, 'JWT_SECRET', SERVICE),
    gatewayBaseUrl: (env.GATEWAY_BASE_URL ?? 'http://localhost:3003').replace(/\/$/, ''),
    gatewayMode: readOneOf(env, 'GATEWAY_MODE', ['mock', 'stripe'] as const, 'mock', SERVICE),
    gatewayTimeoutMs: readInt(env, 'GATEWAY_TIMEOUT_MS', 3000, SERVICE),
    gatewayMaxRetries: readInt(env, 'GATEWAY_MAX_RETRIES', 2, SERVICE),
    gatewayBackoffBaseMs: readInt(env, 'GATEWAY_BACKOFF_BASE_MS', 250, SERVICE),
    gatewayBackoffMaxMs: readInt(env, 'GATEWAY_BACKOFF_MAX_MS', 2000, SERVICE),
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
    stripeSecretKey: env.STRIPE_SECRET_KEY,
    nodeEnv: env.NODE_ENV ?? 'development',
  };
}

/**
 * The resilience rules for the gateway.
 *
 * The timeout is the deadline for the whole call to the gateway, and the
 * cap on any one attempt. A failure that comes back fast leaves room for
 * another attempt; a failure that used the budget leaves none.
 *
 * The budget has to fit inside the caller's own deadline: the aggregator
 * gives this service five seconds for a charge, so the gateway gets less.
 */
export function gatewayResilience(config: ConfigService): ResilienceConfig {
  return {
    timeoutMs: config.get('gatewayTimeoutMs'),
    maxAttempts: config.get('gatewayMaxRetries') + 1,
    backoffBaseMs: config.get('gatewayBackoffBaseMs'),
    backoffMaxMs: config.get('gatewayBackoffMaxMs'),
    errorThresholdPercentage: config.get('circuitErrorThresholdPercentage'),
    volumeThreshold: config.get('circuitVolumeThreshold'),
    rollingCountTimeoutMs: config.get('circuitRollingCountTimeoutMs'),
    circuitResetMs: config.get('circuitResetMs'),
  };
}

@Injectable()
export class ConfigService {
  private readonly config: AppConfig = loadConfig(process.env);

  get<K extends keyof AppConfig>(key: K): AppConfig[K] {
    return this.config[key];
  }
}
