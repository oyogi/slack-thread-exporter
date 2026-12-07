/* Watch the one saved export without overlapping reads or reviving stale data. */
(() => {
  "use strict";
  if (globalThis.SlackExportJobs) return;
  const t = (key, fallback, values = []) => globalThis.SlackExportI18n?.t(key, fallback, values) ?? fallback.replace(/\$(\d+)/g, (_, n) => String(values[Number(n) - 1] ?? ""));
  const active = job => ["running", "stopping"].includes(job?.state);

  function watch({ request, onChange, onError = () => {}, visible = () => !document.hidden, intervalMs = 2000 }) {
    let version = 0;
    let timer = null;
    let inFlight = null;
    let again = false;
    let paused = false;
    let disposed = false;
    let needsPoll = false;

    function cancelTimer() { clearTimeout(timer); timer = null; }
    function schedule(delay = intervalMs, force = false) {
      cancelTimer();
      if (!disposed && !paused && visible() && (force || needsPoll)) timer = setTimeout(refresh, delay);
    }
    function refresh() {
      cancelTimer();
      if (disposed || paused || !visible()) return Promise.resolve();
      if (inFlight) { again = true; return inFlight; }
      again = false;
      const requestedVersion = version;
      inFlight = Promise.resolve().then(request).then(response => {
        if (disposed || paused || requestedVersion !== version) { again = true; return; }
        const job = response?.job && typeof response.job === "object" ? response.job : null;
        needsPoll = active(job) || response?.retryable === true;
        onChange(job, response);
      }).catch(error => {
        if (disposed || paused || requestedVersion !== version) { again = true; return; }
        needsPoll = true;
        onError(error);
      }).finally(() => {
        inFlight = null;
        const immediately = again;
        again = false;
        schedule(immediately ? 0 : intervalMs, immediately);
      });
      return inFlight;
    }
    return Object.freeze({
      refresh,
      invalidate() { version++; if (inFlight) again = true; else schedule(0, true); },
      pause() { version++; paused = true; cancelTimer(); },
      resume() { paused = false; version++; return refresh(); },
      visibilityChanged() { if (visible()) return refresh(); cancelTimer(); return Promise.resolve(); },
      dispose() { disposed = true; version++; cancelTimer(); },
    });
  }

  function snapshot(raw, state) {
    const result = { ...raw };
    if (active({ state })) {
      result.status = "partial";
      result.stop_reason = "in_progress";
      result.warnings = [...new Set([...(raw.warnings || []), t("activeSnapshotWarning", "This snapshot was saved while collection was still running. More messages or replies may become available.")])];
    } else if (state === "interrupted") {
      result.status = "partial";
      result.warnings = [...new Set([...(raw.warnings || []), t("interruptedSnapshotWarning", "Collection was interrupted. This file contains the last captured snapshot; collection has not resumed.")])];
    }
    return result;
  }

  globalThis.SlackExportJobs = Object.freeze({ watch, snapshot, active });
})();
