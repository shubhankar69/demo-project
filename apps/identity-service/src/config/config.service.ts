import { Injectable } from '@nestjs/common';

import { readDuration, readInt, readRequired } from '@demo/platform';

export interface AppConfig {
  port: number;
  databaseUrl: string;
  jwtSecret: string;
  jwtTtlSeconds: number;
  refreshTtlSeconds: number;
  bcryptRounds: number;
  nodeEnv: string;
}

const SERVICE = 'identity-service';

/**
 * Reads and validates the environment once, at boot. A missing or malformed
 * value stops the service from starting rather than failing later on the
 * first request.
 *
 * This is a plain function so it can be tested without starting Nest.
 */
export function loadConfig(env: NodeJS.ProcessEnv): AppConfig {
  return {
    port: readInt(env, 'PORT', 3001, SERVICE),
    databaseUrl: readRequired(env, 'DATABASE_URL', SERVICE),
    jwtSecret: readRequired(env, 'JWT_SECRET', SERVICE),
    jwtTtlSeconds: readDuration(env, 'JWT_TTL', '15m', SERVICE),
    refreshTtlSeconds: readDuration(env, 'REFRESH_TTL', '7d', SERVICE),
    bcryptRounds: readInt(env, 'BCRYPT_ROUNDS', 12, SERVICE),
    nodeEnv: env.NODE_ENV ?? 'development',
  };
}

@Injectable()
export class ConfigService {
  private readonly config: AppConfig = loadConfig(process.env);

  get<K extends keyof AppConfig>(key: K): AppConfig[K] {
    return this.config[key];
  }
}
