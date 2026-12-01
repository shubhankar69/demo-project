/**
 * Reading configuration from the environment.
 *
 * Every service reads its configuration the same way, so the rules live in one
 * place: a missing value stops the service from starting, a malformed value
 * says what was wrong, and a duration can be written the way a human writes
 * it.
 */

/** Reads a value that has no sensible default. */
export function readRequired(env: NodeJS.ProcessEnv, key: string, service: string): string {
  const value = env[key];
  if (!value || value.trim().length === 0) {
    throw new Error(`[${service}] ${key} is not set. It has no default and is required.`);
  }
  return value;
}

/** Reads a whole number, falling back to a default. */
export function readInt(
  env: NodeJS.ProcessEnv,
  key: string,
  fallback: number,
  service: string,
): number {
  const raw = env[key];
  if (raw === undefined || raw.trim() === '') return fallback;

  const parsed = Number.parseInt(raw, 10);
  if (Number.isNaN(parsed)) {
    throw new Error(`[${service}] ${key} must be a number, got "${raw}".`);
  }
  return parsed;
}

/** Reads one of a fixed set of values, falling back to a default. */
export function readOneOf<T extends string>(
  env: NodeJS.ProcessEnv,
  key: string,
  allowed: readonly T[],
  fallback: T,
  service: string,
): T {
  const raw = (env[key] ?? fallback).trim().toLowerCase();
  const value = allowed.find((option) => option === raw);

  if (!value) {
    throw new Error(
      `[${service}] ${key} must be one of ${allowed.join(', ')}, got "${raw}".`,
    );
  }
  return value;
}

/**
 * Parses a duration such as `15m`, `7d`, `90s` or a plain number of seconds.
 */
export function readDuration(
  env: NodeJS.ProcessEnv,
  key: string,
  fallback: string,
  service: string,
): number {
  const raw = (env[key] ?? fallback).trim();
  const match = /^(\d+)\s*([smhd])?$/.exec(raw);

  if (!match) {
    throw new Error(
      `[${service}] ${key} must look like 15m, 7d, 90s or a number of seconds, got "${raw}".`,
    );
  }

  const amount = Number.parseInt(match[1], 10);
  switch (match[2]) {
    case 'd':
      return amount * 24 * 60 * 60;
    case 'h':
      return amount * 60 * 60;
    case 'm':
      return amount * 60;
    case 's':
    case undefined:
      return amount;
    default:
      return amount;
  }
}
