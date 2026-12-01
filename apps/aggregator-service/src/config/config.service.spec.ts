import { loadConfig } from './config.service';

describe('loadConfig', () => {
  const base = { JWT_SECRET: 'a-secret' } as NodeJS.ProcessEnv;

  it('reads the required values', () => {
    const config = loadConfig(base);

    expect(config.jwtSecret).toBe('a-secret');
  });

  it('falls back to the documented defaults', () => {
    const config = loadConfig(base);

    expect(config.port).toBe(3000);
    expect(config.identityBaseUrl).toBe('http://localhost:3001');
    expect(config.paymentBaseUrl).toBe('http://localhost:3002');
    expect(config.identityTimeoutMs).toBe(3000);
    expect(config.paymentTimeoutMs).toBe(5000);
    expect(config.corsOrigins).toEqual([
      'http://localhost:5173',
      'http://localhost:4173',
    ]);
    expect(config.nodeEnv).toBe('development');
  });

  it('refuses to start without JWT_SECRET', () => {
    expect(() => loadConfig({})).toThrow(/JWT_SECRET/);
  });

  it('refuses a blank secret', () => {
    expect(() => loadConfig({ JWT_SECRET: '   ' })).toThrow(/JWT_SECRET/);
  });

  it('rejects a non-numeric PORT', () => {
    expect(() => loadConfig({ ...base, PORT: 'three thousand' })).toThrow(/PORT/);
  });

  it('drops a trailing slash from the internal base urls', () => {
    const config = loadConfig({
      ...base,
      IDENTITY_BASE_URL: 'http://localhost:3001/',
      PAYMENT_BASE_URL: 'http://localhost:3002/',
    });

    expect(config.identityBaseUrl).toBe('http://localhost:3001');
    expect(config.paymentBaseUrl).toBe('http://localhost:3002');
  });

  describe('the allowed origins', () => {
    it('reads a list of origins', () => {
      const config = loadConfig({
        ...base,
        CORS_ALLOWED_ORIGINS: 'http://localhost:5173, https://demo.example.com',
      });

      expect(config.corsOrigins).toEqual([
        'http://localhost:5173',
        'https://demo.example.com',
      ]);
    });

    it('accepts the single-origin name the frontend document uses', () => {
      const config = loadConfig({ ...base, CORS_ORIGIN: 'http://localhost:4173' });

      expect(config.corsOrigins).toEqual(['http://localhost:4173']);
    });
  });

  describe('rate limiting', () => {
    it('is switched on by default', () => {
      expect(loadConfig(base).rateLimitEnabled).toBe(true);
    });

    it('can be switched off', () => {
      const config = loadConfig({ ...base, RATE_LIMIT_ENABLED: 'false' });

      expect(config.rateLimitEnabled).toBe(false);
    });

    it('refuses a value that is not a boolean', () => {
      expect(() => loadConfig({ ...base, RATE_LIMIT_ENABLED: 'maybe' })).toThrow(
        /RATE_LIMIT_ENABLED/,
      );
    });
  });
});
