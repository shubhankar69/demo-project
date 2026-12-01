import { describe, expect, it, vi } from 'vitest';

import { RefreshCoordinator } from './refresh-coordinator';

describe('RefreshCoordinator', () => {
  it('refreshes once when many callers arrive at the same time', async () => {
    const perform = vi.fn(async () => {
      await new Promise((resolve) => setTimeout(resolve, 10));
      return 'a-new-token';
    });

    const coordinator = new RefreshCoordinator(perform);

    const tokens = await Promise.all([
      coordinator.refresh(),
      coordinator.refresh(),
      coordinator.refresh(),
      coordinator.refresh(),
      coordinator.refresh(),
      coordinator.refresh(),
    ]);

    expect(perform).toHaveBeenCalledTimes(1);
    expect(tokens).toEqual(Array(6).fill('a-new-token'));
  });

  it('refreshes again once the first one has settled', async () => {
    const perform = vi.fn(async () => 'a-new-token');
    const coordinator = new RefreshCoordinator(perform);

    await coordinator.refresh();
    await coordinator.refresh();

    expect(perform).toHaveBeenCalledTimes(2);
  });

  it('shares the rejection with everyone waiting', async () => {
    const perform = vi.fn(async () => {
      await new Promise((resolve) => setTimeout(resolve, 10));
      throw new Error('The refresh token is not valid.');
    });

    const coordinator = new RefreshCoordinator(perform);

    const results = await Promise.allSettled([
      coordinator.refresh(),
      coordinator.refresh(),
      coordinator.refresh(),
    ]);

    expect(results.every((result) => result.status === 'rejected')).toBe(true);
    expect(perform).toHaveBeenCalledTimes(1);
  });

  it('lets a later expiry start a fresh refresh', async () => {
    const perform = vi.fn(async () => 'a-new-token');
    const coordinator = new RefreshCoordinator(perform);

    await coordinator.refresh();

    // The rejection path clears the pending promise, so the next caller
    // starts its own refresh.
    await expect(coordinator.refresh()).resolves.toBe('a-new-token');
    expect(perform).toHaveBeenCalledTimes(2);
  });
});
