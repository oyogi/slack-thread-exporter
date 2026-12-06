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
  let dataset = null;
  let timer = null;
  let inFlight = null;
  let refreshAgain = false;
  let closed = false;
  let viewVersion = 0;
  let refreshError = "";
  let actionError = "";
  let actionNotice = "";
  let noticeState = "";
  let stoppingRun = null;
  let clearing = false;
  let downloading = false;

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

  function render() {
    const previousFocus = document.activeElement;
    dataset = null;
    let dataError = "";
    if (job?.dataset) {
      try { dataset = format.enrich(job.dataset); }
      catch (error) { dataError = t("snapshotReadFailed", "The saved snapshot could not be read: $1", [message(error)]); }
    }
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

    const captured = dataset ? dataset.counts.captured_threads : count(job?.progress?.collected);
    const replies = dataset ? dataset.counts.captured_replies : count(job?.progress?.replies);
    const requested = count(dataset?.counts.requested_threads ?? job?.options?.count ?? job?.progress?.requested);
    $("summary").hidden = !job;
    text("summary", replies === 1 ? t("threadSummaryOneReply", "$1 / $2 threads · $3 reply", [captured, requested || "?", replies]) : t("threadSummary", "$1 / $2 threads · $3 replies", [captured, requested || "?", replies]));
    $("progress").hidden = !job || !requested;
    $("progress").max = Math.max(1, requested);
    $("progress").value = Math.min(captured, requested);

    const updated = job?.updatedAt ? new Date(job.updatedAt) : null;
    const validTime = updated && Number.isFinite(updated.getTime());
    $("updated").hidden = !validTime;
    text("updated", validTime ? t("lastUpdate", "Last update: $1", [updated.toLocaleString(i18n?.language || "en")]) : "");

    const hasData = Boolean(dataset?.threads?.length);
    const partial = active() || job?.state === "interrupted" || dataset?.status !== "complete";
    $("downloads").hidden = !hasData;
    text("json", partial ? t("downloadPartialExport", "Download partial export") : t("downloadExport", "Download export"));
    $("json").setAttribute("aria-disabled", String(downloading));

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
      : job?.state === "interrupted" ? t("newExportToCollectMore", "To collect more, start a new export in Slack.") : t("jsonHint", "JSON file, ready for an LLM."));
    const warnings = [...(dataset?.warnings || [])];
    if (!active() && dataset) {
      const unverified = dataset.counts.partial_threads + dataset.counts.unknown_threads;
      if (unverified) warnings.unshift(t("unverifiedThreads", "Threads with missing or unverified replies: $1. The export includes details.", [unverified]));
    }
    if (job?.state === "interrupted" && interruptedNotes[dataset?.stop_reason]) warnings.unshift(interruptedNotes[dataset.stop_reason]);
    const warning = [...new Set(warnings.map(String).filter(Boolean))].join("\n");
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

  function schedule(delay = 2000) {
    clearTimeout(timer);
    if (!closed) timer = setTimeout(refresh, delay);
  }

  function refresh() {
    if (closed) return Promise.resolve();
    if (inFlight) { refreshAgain = true; return inFlight; }
    clearTimeout(timer);
    const requestVersion = viewVersion;
    inFlight = (async () => {
      try {
        const response = await request("SE_GET_JOB");
        if (requestVersion !== viewVersion) { refreshAgain = true; return; }
        const next = response.job && typeof response.job === "object" ? response.job : null;
        if (next?.id !== job?.id) {
          actionError = "";
          actionNotice = "";
          stoppingRun = null;
        }
        job = next;
        if (!active()) stoppingRun = null;
        refreshError = "";
      } catch (error) {
        refreshError = t("savedExportRefreshFailed", "Could not update the saved export. $1", [message(error)]);
      }
      render();
    })().finally(() => {
      inFlight = null;
      const delay = refreshAgain ? 100 : 2000;
      refreshAgain = false;
      schedule(delay);
    });
    return inFlight;
  }

  function exportSnapshot() {
    if (!job?.dataset?.threads?.length) return null;
    const snapshot = structuredClone(job.dataset);
    if (active()) {
      snapshot.status = "partial";
      snapshot.stop_reason = "in_progress";
      snapshot.warnings = [...new Set([...(snapshot.warnings || []), t("activeSnapshotWarning", "This snapshot was saved while collection was still running. More messages or replies may become available.")])];
    } else if (job.state === "interrupted") {
      snapshot.status = "partial";
      snapshot.warnings = [...new Set([...(snapshot.warnings || []), t("interruptedSnapshotWarning", "Collection was interrupted. This file contains the last captured snapshot; collection has not resumed.")])];
    }
    return snapshot;
  }

  async function download() {
    if (downloading) return;
    const snapshot = exportSnapshot();
    if (!snapshot) return;
    const runId = job.id;
    actionError = "";
    downloading = true;
    render();
    try {
      await request("SE_DOWNLOAD", {
        text: format.toJSON(snapshot),
        filename: format.filename(snapshot, "json"),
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
    if (!job) return;
    const runId = job.id;
    actionError = "";
    try { await request("SE_FOCUS_SOURCE", { runId }); }
    catch (error) { if (job?.id === runId) actionError = t("sourceTabOpenFailed", "Could not open the Slack tab. $1", [message(error)]); }
    render();
  });
  $("clear").addEventListener("click", async () => {
    if (!job || !finalStates.has(job.state) || clearing) return;
    const runId = job.id;
    clearing = true;
    actionError = "";
    render();
    try {
      await request("SE_CLEAR_JOB", { runId });
      viewVersion++;
      if (job?.id === runId) {
        job = null;
        stoppingRun = null;
        announce(t("savedExportCleared", "Saved export cleared."));
      }
    } catch (error) { actionError = t("clearSavedFailed", "Could not clear the saved export. $1", [message(error)]); }
    finally { clearing = false; render(); }
    await refresh();
  });

  api?.storage?.onChanged?.addListener((changes, area) => {
    if (area === "local" && Object.hasOwn(changes, "slackExportJob")) {
      if (inFlight) refreshAgain = true;
      else schedule(100);
    }
  });
  document.addEventListener("visibilitychange", () => { if (!document.hidden) refresh(); });
  window.addEventListener("pagehide", () => { closed = true; clearTimeout(timer); });
  window.addEventListener("pageshow", () => { if (closed) { closed = false; refresh(); } });
  refresh();
})();
