// Terminal auth-failure signal. When a session cannot be recovered — a revoked session
// or a 401 that refresh can't fix — the api layer clears the stored tokens and emits here
// so the app root can route cleanly back to LoginScreen, instead of leaving a screen
// spinning or showing a dead-end error. Offline / recoverable cases do NOT emit.
type Listener = () => void;

let listeners: Listener[] = [];

export function onAuthFailure(listener: Listener): () => void {
  listeners.push(listener);
  return () => {
    listeners = listeners.filter((l) => l !== listener);
  };
}

export function emitAuthFailure(): void {
  for (const l of [...listeners]) {
    try {
      l();
    } catch {
      /* a listener throwing must not break the auth path */
    }
  }
}
