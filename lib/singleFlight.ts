// Coalesce concurrent invocations into a single in-flight call. While one call is
// pending, further calls return the SAME promise and resolve/reject with it; once it
// settles, the next call starts fresh.
//
// Used to guard Arbor token refresh: two requests hitting refresh at the same instant
// must produce ONE network POST so they never both present (and replay) the same
// refresh token — which under REFRESH_ROTATION=strict would burn the token and revoke
// the whole session. Mirrors the web client's refreshArborToken coalescing.
export function singleFlight<T>(fn: () => Promise<T>): () => Promise<T> {
  let inFlight: Promise<T> | null = null;
  return () => {
    if (!inFlight) {
      inFlight = fn().finally(() => {
        inFlight = null;
      });
    }
    return inFlight;
  };
}
