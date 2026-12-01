import { RateLimiter } from './rate-limiter';

describe('RateLimiter', () => {
  let limiter: RateLimiter;

  beforeEach(() => {
    limiter = new RateLimiter();
  });

  it('allows a request inside the limit', () => {
    const outcome = limiter.hit('a', 3, 60_000);

    expect(outcome.allowed).toBe(true);
    expect(outcome.remaining).toBe(2);
  });

  it('refuses the request past the limit', () => {
    expect(limiter.hit('a', 3, 60_000).allowed).toBe(true);
    expect(limiter.hit('a', 3, 60_000).allowed).toBe(true);
    expect(limiter.hit('a', 3, 60_000).allowed).toBe(true);

    const outcome = limiter.hit('a', 3, 60_000);

    expect(outcome.allowed).toBe(false);
    expect(outcome.remaining).toBe(0);
    expect(outcome.retryAfterMs).toBeGreaterThan(0);
  });

  it('counts each key separately', () => {
    limiter.hit('a', 1, 60_000);

    expect(limiter.hit('a', 1, 60_000).allowed).toBe(false);
    expect(limiter.hit('b', 1, 60_000).allowed).toBe(true);
  });

  it('starts a new window once the old one has passed', async () => {
    limiter.hit('a', 1, 20);
    expect(limiter.hit('a', 1, 20).allowed).toBe(false);

    await new Promise((resolve) => setTimeout(resolve, 40));

    expect(limiter.hit('a', 1, 20).allowed).toBe(true);
  });

  it('forgets a key on request', () => {
    limiter.hit('a', 1, 60_000);
    expect(limiter.hit('a', 1, 60_000).allowed).toBe(false);

    limiter.forget('a');

    expect(limiter.hit('a', 1, 60_000).allowed).toBe(true);
  });
});
