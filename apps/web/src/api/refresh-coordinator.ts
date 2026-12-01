/**
 * One refresh at a time, however many requests are waiting.
 *
 * When a dashboard load fires six requests and the access token has just
 * expired, six 401s arrive at once. Without coordination each would send its
 * own refresh, and the refresh tokens rotate, so five of the six would fail
 * and log the user out.
 *
 * The coordinator holds a single promise. The first 401 starts it; every
 * other 401 that arrives while it is pending attaches to the same promise
 * instead of starting a new one. The result is exactly one refresh per
 * expiry, however many requests were in flight.
 */
export class RefreshCoordinator {
  private pending: Promise<string> | null = null;

  constructor(private readonly performRefresh: () => Promise<string>) {}

  /** Refreshes, or joins the refresh that is already running. */
  refresh(): Promise<string> {
    if (!this.pending) {
      this.pending = this.performRefresh().finally(() => {
        this.pending = null;
      });
    }

    return this.pending;
  }

  /** True while a refresh is in flight. */
  get isRefreshing(): boolean {
    return this.pending !== null;
  }
}
