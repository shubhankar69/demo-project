import { loadConfig } from './config.service';

describe('loadConfig', () => {
  const base = {
    DATABASE_URL: 'postgres://primerica:primerica@localhost:5432/identity_db',
    JWT_SECRET: 'a-secret',
  } as NodeJS.ProcessEnv;

  it('reads the required values', () => {
    const config = loadConfig(base);

    expect(config.databaseUrl).toBe(base.DATABASE_URL);
    expect(config.jwtSecret).toBe('a-secret');
  });

  it('falls back to the documented defaults', () => {
    const config = loadConfig(base);

    expect(config.port).toBe(3001);
    expect(config.jwtTtlSeconds).toBe(900);
    expect(config.refreshTtlSeconds).toBe(604800);
    expect(config.bcryptRounds).toBe(12);
    expect(config.nodeEnv).toBe('development');
  });

  it('refuses to start without DATABASE_URL', () => {
    expect(() => loadConfig({ JWT_SECRET: 'a-secret' })).toThrow(/DATABASE_URL/);
  });

  it('refuses to start without JWT_SECRET', () => {
    expect(() => loadConfig({ DATABASE_URL: base.DATABASE_URL })).toThrow(/JWT_SECRET/);
  });

  it('refuses a blank value', () => {
    expect(() => loadConfig({ ...base, JWT_SECRET: '   ' })).toThrow(/JWT_SECRET/);
  });

  it('rejects a non-numeric PORT', () => {
    expect(() => loadConfig({ ...base, PORT: 'three thousand' })).toThrow(/PORT/);
  });

  describe('durations', () => {
    const duration = (value: string): number => loadConfig({ ...base, JWT_TTL: value }).jwtTtlSeconds;

    it('reads minutes', () => expect(duration('15m')).toBe(900));
    it('reads days', () => expect(duration('7d')).toBe(604800));
    it('reads hours', () => expect(duration('2h')).toBe(7200));
    it('reads seconds', () => expect(duration('90s')).toBe(90));
    it('reads a bare number as seconds', () => expect(duration('900')).toBe(900));
    it('tolerates whitespace', () => expect(duration(' 15m ')).toBe(900));

    it('rejects nonsense', () => {
      expect(() => duration('fifteen minutes')).toThrow(/JWT_TTL/);
      expect(() => duration('-5m')).toThrow(/JWT_TTL/);
    });
  });
});
