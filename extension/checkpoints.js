/* Coalesce progress before copying large exports; always drain before finishing. */
(() => {
  "use strict";
  if (globalThis.SlackExportCheckpoints) return;

  function create({ capture, send, onError = () => {}, intervalMs = 1000 }) {
    let pending = false;
    let inFlight = null;
    let timer = null;
    let nextWriteAt = 0;
    let accepting = true;
    let flushing = false;
    let flushPromise = null;

    function schedule() {
      if (inFlight || !pending) return;
      clearTimeout(timer);
      const delay = flushing ? 0 : Math.max(0, nextWriteAt - Date.now());
      if (delay) timer = setTimeout(pump, delay);
      else pump();
    }

    function pump() {
      clearTimeout(timer);
      timer = null;
      if (inFlight || !pending) return;
      pending = false;
      nextWriteAt = Date.now() + intervalMs;
      // Assign the promise before invoking callers; synchronous bursts need
      // only one detached snapshot, and no write can overlap another.
      inFlight = Promise.resolve().then(async () => {
        try {
          const checkpoint = capture();
          if (checkpoint) await send(checkpoint);
        } catch (error) {
          try { onError(error); } catch (_) { /* Reporting must not break draining. */ }
        }
      }).finally(() => {
        inFlight = null;
        schedule();
      });
    }

    return Object.freeze({
      push() {
        if (!accepting) return;
        pending = true;
        schedule();
      },
      flush() {
        if (flushPromise) return flushPromise;
        accepting = false;
        flushing = true;
        clearTimeout(timer);
        timer = null;
        flushPromise = (async () => {
          while (pending || inFlight) {
            if (!inFlight) pump();
            if (inFlight) await inFlight;
          }
        })();
        return flushPromise;
      },
    });
  }

  globalThis.SlackExportCheckpoints = Object.freeze({ create });
})();
