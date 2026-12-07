/* Watches the latest local export. Only the background page manages storage. */
(() => {
  "use strict";
  const api = globalThis.browser || globalThis.chrome;
  const format = globalThis.SlackExportFormat;
  const i18n = globalThis.SlackExportI18n;
  const t = i18n?.t || ((_key, fallback, values = []) => fallback.replace(/\$(\d+)/g, (match, index) => String(values[Number(index) - 1] ?? match)));
  i18n?.localize(document);
  document.documentElement.lang = i18n?.language || "en";
  const $ = (id) => document.getElementById(id);
  const finalStates = new Set(["finished", "interrupted"]);
  const interruptedNotes = Object.freeze({
    source_tab_closed: t("interruptedTabClosed", "The Slack tab was closed. You can save the last captured messages below."),
    source_tab_reloaded: t("interruptedTabReloaded", "The Slack tab was reloaded. You can save the last captured messages below."),
    collector_unavailable: t("interruptedCollectorUnavailable", "The collector is no longer available in the Slack tab. The last captured messages were kept."),
    browser_restarted: t("interruptedBrowserRestarted", "Firefox restarted before collection finished. The last saved snapshot is available below."),
  });
  let job = null;
  let snapshotView = { key: null, dataset: null, counts: null, error: "", updated: "", warning: "" };
  let timer = null;
  let inFlight = null;
  let refreshAgain = false;
  let closed = false;
  let viewVersion = 0;
  let storageVersion = 0;
  let refreshError = "";
  let retryable = false;
  let actionError = "";
  let actionNotice = "";
  let noticeState = "";
  let stoppingRun = null;
  let clearing = false;
  let downloading = false;
  let openingSource = null;

  function text(id, value) {
    const node = $(id);
    const content = String(value ?? "");
    if (node.textContent !== content) node.textContent = content;
  }

  function message(error) {
    return typeof error === "string" ? error : error?.message || t("requestFailed", "The request could not be completed.");
  }

  function count(value) {
    const n = Number(value);
    return Number.isFinite(n) && n >= 0 ? Math.floor(n) : 0;
  }

  function active() { return job?.state === "running" || job?.state === "stopping"; }

  function announce(value) {
    actionNotice = value;
    noticeState = `${job?.id || ""}:${job?.state || ""}`;
  }

  async function request(type, fields = {}) {
    if (!api?.runtime?.sendMessage) throw new Error(t("openFromExtension", "Open this page from the Slack Thread Exporter extension."));
    const response = await api.runtime.sendMessage({ type, ...fields });
    if (!response?.ok) throw new Error(response?.error || t("requestNoResponse", "The extension did not return a response."));
    return response;
  }

  function acceptJob(next) {
    if (next?.id !== job?.id) {
      actionError = "";
      actionNotice = "";
      stoppingRun = null;
    }
    job = next;
    if (!active()) stoppingRun = null;
    // Storage events invalidate even two writes within one millisecond. Cheap
    // shape/progress markers also catch a newer response before its event arrives.
    const raw = job?.dataset;
    const key = job?.id && job.updatedAt ? JSON.stringify([
      job.id, job.updatedAt, job.state, storageVersion,
      raw?.status, raw?.stop_reason, raw?.threads?.length, raw?.warnings?.length,
      job.progress?.collected, job.progress?.replies,
    ]) : null;
    if (key !== null && key === snapshotView.key) {
      // Reuse only derived metadata, not a second retained copy of the same
      // message payload returned by a previous runtime request.
      if (snapshotView.dataset) snapshotView.dataset = raw;
      return;
    }
    let dataset = null;
    let counts = null;
    let dataError = "";
    if (raw) {
      try {
        counts = format.counts(raw);
        dataset = raw;
      }
      catch (error) { dataError = t("snapshotReadFailed", "The saved snapshot could not be read: $1", [message(error)]); }
    }
    const updated = job?.updatedAt ? new Date(job.updatedAt) : null;
    const updatedText = updated && Number.isFinite(updated.getTime())
      ? t("lastUpdate", "Last update: $1", [updated.toLocaleString(i18n?.language || "en")]) : "";
    const warnings = Array.isArray(dataset?.warnings) ? [...dataset.warnings] : [];
    if (!active() && counts) {
      const unverified = counts.partial_threads + counts.unknown_threads;
      if (unverified) warnings.unshift(t("unverifiedThreads", "Threads with missing or unverified replies: $1. The export includes details.", [unverified]));
    }
    if (job?.state === "interrupted" && interruptedNotes[dataset?.stop_reason]) warnings.unshift(interruptedNotes[dataset.stop_reason]);
    snapshotView = {
      key, dataset, counts, error: dataError, updated: updatedText,
      warning: [...new Set(warnings.map(String).filter(Boolean))].join("\n"),
    };
  }

  function render() {
    const previousFocus = document.activeElement;
    const { dataset, counts, error: dataError, updated, warning } = snapshotView;
    const state = job?.state || (refreshError ? "error" : "empty");
    $("monitor").dataset.state = state;
    document.title = active() ? t("collectingPageTitle", "Collecting · Slack export") : t("appTitle", "Slack export");
    $("source").hidden = !job;
    text("source", job?.source?.channel_name || job?.source?.channel_id || dataset?.source?.channel_name || dataset?.source?.channel_id || t("slackChannel", "Slack channel"));
    $("empty-note").hidden = Boolean(job);
    $("actions").hidden = !job;
    $("focus-source").hidden = !job;
    $("stop").hidden = !active();
    const isStopping = job?.state === "stopping" || (job && stoppingRun === job.id);
    $("stop").setAttribute("aria-disabled", String(isStopping));
    text("stop", isStopping ? t("stopping", "Stopping…") : t("stopKeepPartial", "Stop & keep partial"));
    $("clear").hidden = !job || !finalStates.has(job.state);
    $("clear").setAttribute("aria-disabled", String(clearing));
    $("clear").setAttribute("aria-busy", String(clearing));
    text("clear", clearing ? t("clearingSavedExport", "Clearing saved export…") : t("clearSavedExport", "Clear saved export"));
    const isOpening = Boolean(job && openingSource === job.id);
    $("focus-source").setAttribute("aria-disabled", String(isOpening));
    $("focus-source").setAttribute("aria-busy", String(isOpening));
    text("focus-source", isOpening ? t("openingSlackTab", "Opening Slack tab…") : t("openSlackTab", "Open Slack tab"));

    const captured = counts ? counts.captured_threads : count(job?.progress?.collected);
    const replies = counts ? counts.captured_replies : count(job?.progress?.replies);
    const requested = count(counts?.requested_threads ?? job?.options?.count ?? job?.progress?.requested);
    $("summary").hidden = !job;
    text("summary", replies === 1 ? t("threadSummaryOneReply", "$1 / $2 threads · $3 reply", [captured, requested || "?", replies]) : t("threadSummary", "$1 / $2 threads · $3 replies", [captured, requested || "?", replies]));
    $("progress").hidden = !job || !requested;
    $("progress").max = Math.max(1, requested);
    $("progress").value = Math.min(captured, requested);
    const detail = active() ? String(job?.progress?.detail || "") : "";
    text("detail", detail);
    $("detail").hidden = !detail;

    $("updated").hidden = !updated;
    text("updated", updated);

    const hasData = Boolean(dataset?.threads?.length);
    const partial = active() || job?.state === "interrupted" || dataset?.status !== "complete";
    $("downloads").hidden = !hasData;
    text("json", downloading ? t("requestingDownload", "Preparing download…") : partial ? t("downloadPartialExport", "Download partial export") : t("downloadExport", "Download export"));
    $("json").setAttribute("aria-disabled", String(downloading));
    $("json").setAttribute("aria-busy", String(downloading));

    let status;
    if (!job) status = refreshError ? t("savedExportUnavailable", "The saved export is temporarily unavailable.") : t("noSavedExport", "No saved export.");
    else if (isStopping) status = t("monitorStopping", "Stopping. Captured messages will be kept.");
    else if (job.state === "running") status = t("collectingMessages", "Collecting messages and replies…");
    else if (job.state === "interrupted") status = hasData ? t("interruptedSnapshotReady", "Collection interrupted. The last snapshot is ready to save.") : t("interruptedBeforeSaved", "Collection interrupted before any messages were saved.");
    else if (!hasData) status = t("noMessagesCaptured", "No messages were captured.");
    else if (dataset.status === "stopped") status = t("stoppedReady", "Stopped. Captured messages are ready.");
    else status = dataset.status === "complete" ? t("monitorReady", "Ready to save.") : t("partialReady", "Partial export ready.");
    if (noticeState !== `${job?.id || ""}:${job?.state || ""}`) actionNotice = "";
    text("status", actionNotice ? `${actionNotice} ${status}` : status);

    $("notice").hidden = !job;
    text("notice", active()
      ? t("keepSourceOpen", "Keep Firefox and the Slack tab open. You can use other tabs.")
      : job?.state === "interrupted" ? t("newExportToCollectMore", "To collect more, start a new export in Slack.") : t("jsonHint", "JSON with messages and replies."));
    text("warning", warning);
    $("warning").hidden = !warning;
    text("error", [...new Set([job?.error && message(job.error), dataError, refreshError, actionError].filter(Boolean))].join("\n"));

    // Transfer focus only if a previously focused action disappeared. Polling
    // never moves focus away from another usable control or from another tab.
    if (document.hasFocus() && previousFocus?.closest?.("[hidden]")) {
      const target = hasData ? $("json") : job ? $("focus-source") : $("title");
      target.focus();
    }
  }

  function schedule(delay = 2000, force = false) {
    clearTimeout(timer);
    timer = null;
    if (!closed && !document.hidden && (force || active() || refreshError || retryable)) {
      timer = setTimeout(refresh, delay);
    }
  }

  function refresh() {
    if (closed || document.hidden) return Promise.resolve();
    clearTimeout(timer);
    timer = null;
    if (clearing) { refreshAgain = true; return inFlight || Promise.resolve(); }
    if (inFlight) { refreshAgain = true; return inFlight; }
    refreshAgain = false;
    const requestVersion = viewVersion;
    inFlight = (async () => {
      try {
        const response = await request("SE_GET_JOB");
        if (requestVersion !== viewVersion) { refreshAgain = true; return; }
        const next = response.job && typeof response.job === "object" ? response.job : null;
        acceptJob(next);
        refreshError = "";
        retryable = response.retryable === true;
      } catch (error) {
        if (requestVersion !== viewVersion) { refreshAgain = true; return; }
        refreshError = t("savedExportRefreshFailed", "Could not update the saved export. $1", [message(error)]);
      }
      render();
    })().finally(() => {
      inFlight = null;
      const again = refreshAgain;
      refreshAgain = false;
      schedule(again ? 0 : 2000, again);
    });
    return inFlight;
  }

  function exportSnapshot(raw, state) {
    // Formatting is immutable. Only these top-level snapshot annotations change;
    // duplicating every message first would needlessly double memory use.
    const snapshot = { ...raw };
    if (state === "running" || state === "stopping") {
      snapshot.status = "partial";
      snapshot.stop_reason = "in_progress";
      snapshot.warnings = [...new Set([...(snapshot.warnings || []), t("activeSnapshotWarning", "This snapshot was saved while collection was still running. More messages or replies may become available.")])];
    } else if (state === "interrupted") {
      snapshot.status = "partial";
      snapshot.warnings = [...new Set([...(snapshot.warnings || []), t("interruptedSnapshotWarning", "Collection was interrupted. This file contains the last captured snapshot; collection has not resumed.")])];
    }
    return snapshot;
  }

  async function download() {
    if (downloading || !snapshotView.dataset?.threads?.length) return;
    const runId = job.id;
    const raw = job.dataset;
    const state = job.state;
    actionError = "";
    downloading = true;
    render();
    try {
      // Yield once so the busy label can render before serializing a large file.
      await new Promise(resolve => setTimeout(resolve, 0));
      const snapshot = exportSnapshot(raw, state);
      await request("SE_DOWNLOAD", {
        text: format.toJSON(snapshot),
        filename: format.filename(snapshot),
        mime: "application/json",
      });
      if (job?.id === runId) announce(t("downloadRequested", "Export download requested."));
    } catch (error) {
      if (job?.id === runId) actionError = t("downloadFailed", "Download failed. $1", [message(error)]);
    } finally { downloading = false; render(); }
  }

  $("json").addEventListener("click", download);
  $("stop").addEventListener("click", async () => {
    if (!active() || job.state === "stopping" || stoppingRun === job.id) return;
    const runId = job.id;
    viewVersion++;
    stoppingRun = runId;
    actionError = "";
    actionNotice = "";
    render();
    try { await request("SE_STOP", { runId }); }
    catch (error) {
      if (job?.id === runId) {
        stoppingRun = null;
        actionError = t("stopFailed", "Could not stop collection. $1", [message(error)]);
      }
    }
    render();
    await refresh();
  });
  $("focus-source").addEventListener("click", async () => {
    if (!job || openingSource === job.id) return;
    const runId = job.id;
    openingSource = runId;
    actionError = "";
    render();
    try { await request("SE_FOCUS_SOURCE", { runId }); }
    catch (error) { if (job?.id === runId) actionError = t("sourceTabOpenFailed", "Could not open the Slack tab. $1", [message(error)]); }
    finally { if (openingSource === runId) openingSource = null; render(); }
  });
  $("clear").addEventListener("click", async () => {
    if (!job || !finalStates.has(job.state) || clearing) return;
    const runId = job.id;
    viewVersion++;
    clearing = true;
    actionError = "";
    render();
    try {
      await request("SE_CLEAR_JOB", { runId });
      viewVersion++;
      if (job?.id === runId) {
        acceptJob(null);
        refreshError = "";
        retryable = false;
        announce(t("savedExportCleared", "Saved export cleared."));
      }
    } catch (error) { if (job?.id === runId) actionError = t("clearSavedFailed", "Could not clear the saved export. $1", [message(error)]); }
    finally { clearing = false; render(); }
    await refresh();
  });

  api?.storage?.onChanged?.addListener((changes, area) => {
    if (area === "local" && Object.hasOwn(changes, "slackExportJob")) {
      storageVersion++;
      viewVersion++;
      if (inFlight) refreshAgain = true;
      else schedule(0, true);
    }
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) { clearTimeout(timer); timer = null; }
    else refresh();
  });
  window.addEventListener("pagehide", () => { closed = true; viewVersion++; clearTimeout(timer); });
  window.addEventListener("pageshow", () => { if (closed) { closed = false; refresh(); } });
  refresh();
})();
