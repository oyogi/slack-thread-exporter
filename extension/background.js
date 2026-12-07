/* Firefox event page. Collection stays in Slack; the last snapshot stays local. */
"use strict";
const t = (key, fallback, values = []) => globalThis.SlackExportI18n?.t(key, fallback, values) ?? fallback.replace(/\$(\d+)/g, (_, n) => String(values[Number(n) - 1] ?? ""));

const pendingDownloads = new Map();
const slackChannelURL = /^https:\/\/app\.slack\.com\/client\/([A-Z0-9]+)\/([A-Z0-9]+)(?:[/?#]|$)/i;
const jobKey = "slackExportJob";
const monitorURL = browser.runtime.getURL("monitor.html");
const isActive = (job) => job && ["running", "stopping"].includes(job.state);
let mutationQueue = Promise.resolve();
let saveError = null;
let monitorOpening = null;

// storage.local survives the event page being unloaded; serialize live writes.
function serialized(task) {
  const result = mutationQueue.then(task);
  mutationQueue = result.catch(() => {});
  return result;
}

function isSlackSender(sender) {
  return sender.id === browser.runtime.id && sender.tab && sender.frameId === 0 && slackChannelURL.test(sender.url || "");
}

function isMonitorSender(sender) {
  return sender.id === browser.runtime.id && String(sender.url || "").split(/[?#]/)[0] === monitorURL;
}

function requireTrusted(sender) {
  if (!isSlackSender(sender) && !isMonitorSender(sender)) throw new Error(t("background_open_exporter", "Open the exporter to use this action."));
}

async function readJob() { return (await browser.storage.local.get(jobKey))[jobKey] || null; }

async function badge(job) {
  const count = job?.dataset?.threads?.length || 0;
  const text = isActive(job) ? String(count || "…") : count ? "✓" : "";
  try {
    await browser.action.setBadgeText({ text });
    await browser.action.setTitle({ title: isActive(job) ? t("background_collecting_title", "Slack export is collecting — open progress") : count ? t("background_saved_title", "Slack export saved on this device") : t("background_action_title", "Export Slack threads") });
  } catch (_) { /* A badge failure must not lose the saved export. */ }
}

async function writeJob(job) {
  job.updatedAt = new Date().toISOString();
  try {
    await browser.storage.local.set({ [jobKey]: job });
    saveError = null;
  } catch (_) {
    saveError = t("background_save_failed", "The latest progress could not be saved on this device. Keep the Slack tab open and download from its panel; the last saved snapshot is still available.");
    throw new Error(saveError);
  }
  await badge(job);
  return job;
}

const interruptionNotes = {
  source_tab_closed: t("background_tab_closed", "The Slack tab was closed. Only the last saved progress was recovered; collection did not continue."),
  source_tab_reloaded: t("background_tab_reloaded", "The Slack tab reloaded or navigated away. Only the last saved progress was recovered; collection did not continue."),
  collector_unavailable: t("background_collector_lost", "The collector is no longer available. Only the last saved progress was recovered; collection did not continue."),
  browser_restarted: t("background_browser_restarted", "Firefox restarted. Only the last saved progress was recovered; collection did not restart automatically."),
  extension_restarted: t("background_extension_restarted", "The extension was updated or reloaded. Only the last saved progress was recovered.")
};

async function interrupt(job, reason) {
  if (!isActive(job)) return job;
  const note = interruptionNotes[reason] || interruptionNotes.collector_unavailable;
  const dataset = job.dataset ? {
    ...job.dataset,
    status: job.dataset.threads.length ? "partial" : "error",
    stop_reason: reason,
    warnings: [...new Set([...(job.dataset.warnings || []), note])]
  } : null;
  const recovered = { ...job, state: "interrupted", dataset, error: note };
  try { return await writeJob(recovered); }
  catch (error) {
    // Even if the disk is full, let the monitor download the durable snapshot.
    return { ...recovered, error: note + "\n" + error.message };
  }
}

async function reconcile(job) {
  if (!isActive(job)) return job;
  try { await browser.tabs.get(job.tabId); }
  catch (_) { return interrupt(job, "source_tab_closed"); }
  // BEGIN returns before the panel assigns its run ID.
  if (Date.now() - Date.parse(job.startedAt) < 3000) return job;
  try {
    const reply = await browser.tabs.sendMessage(job.tabId, { type: "SE_RUN_STATUS", runId: job.id });
    if (reply?.ok && reply.runId === job.id && reply.running) return job;
  } catch (_) { /* Reloaded/discarded tabs have no content listener. */ }
  return interrupt(job, "collector_unavailable");
}

function openMonitor() {
  if (monitorOpening) return monitorOpening;
  monitorOpening = (async () => {
    // Own extension URLs are visible without requesting browsing-history access.
    const tab = (await browser.tabs.query({})).find((item) => item.url === monitorURL);
    if (tab) {
      await browser.tabs.update(tab.id, { active: true });
      if (tab.windowId != null) await browser.windows.update(tab.windowId, { focused: true });
    } else {
      await browser.tabs.create({ url: monitorURL, active: true });
    }
    return { ok: true };
  })().finally(() => { monitorOpening = null; });
  return monitorOpening;
}

function sourceFor(sender, source) {
  const match = String(sender.url || "").match(slackChannelURL);
  if (!match || source?.workspace_id !== match[1] || source?.channel_id !== match[2]) throw new Error(t("background_channel_changed", "The channel changed. Open the exporter in the desired channel again."));
  return { workspace_id: match[1], channel_id: match[2], channel_name: String(source.channel_name || "").slice(0, 200), url: "https://app.slack.com/client/" + match[1] + "/" + match[2] };
}

function checkedOptions(options) {
  if (!Number.isInteger(options?.count) || options.count < 1 || options.count > 1000 || !["latest", "current"].includes(options.position)) throw new Error(t("background_invalid_options", "Choose 1–1,000 messages and a starting point."));
  return { count: options.count, position: options.position, mode: ["auto", "threads", "questions", "reviews"].includes(options.mode) ? options.mode : "auto", delayMs: Math.min(5000, Math.max(300, Number(options.delayMs) || 900)) };
}

function checkedDataset(dataset, job) {
  if (!dataset || dataset.source?.workspace_id !== job.source.workspace_id || dataset.source?.channel_id !== job.source.channel_id || !Array.isArray(dataset.threads) || dataset.threads.length > job.options.count || !Array.isArray(dataset.warnings)) throw new Error(t("background_wrong_dataset", "The saved export does not match this collection."));
  if (JSON.stringify(dataset).length > 150000000) throw new Error(t("background_snapshot_too_large", "This export is too large to save. Stop and download from the Slack panel."));
  return dataset;
}

async function requireCurrent(message, sender, contentOnly = false) {
  const job = await readJob();
  if (!job || message.runId !== job.id) throw new Error(t("background_stale_run", "This collection has changed. Reopen progress to see the latest export."));
  if (contentOnly && (!isSlackSender(sender) || sender.tab.id !== job.tabId || !isActive(job))) throw new Error(t("background_inactive_collector", "This collector is no longer active."));
  return job;
}

async function handleJobMessage(message, sender) {
  requireTrusted(sender);
  if (message.type === "SE_OPEN_MONITOR") return openMonitor();
  return serialized(async () => {
    if (message.type === "SE_GET_JOB") {
      const job = await reconcile(await readJob());
      return { ok: true, job: job && saveError ? { ...job, error: saveError } : job, retryable: Boolean(saveError) };
    }
    if (message.type === "SE_RUN_BEGIN") {
      if (!isSlackSender(sender)) throw new Error(t("background_start_in_slack", "Start collection from a Slack channel."));
      if (isActive(await reconcile(await readJob()))) throw new Error(t("background_already_running", "Another export is running. Open progress to stop or finish it first."));
      const source = sourceFor(sender, message.source);
      const options = checkedOptions(message.options);
      const job = await writeJob({ id: crypto.randomUUID(), tabId: sender.tab.id, source, options, state: "running", dataset: null, progress: null, startedAt: new Date().toISOString() });
      return { ok: true, runId: job.id };
    }
    if (["SE_RUN_CHECKPOINT", "SE_RUN_END"].includes(message.type)) {
      const job = await requireCurrent(message, sender, true);
      const final = message.type === "SE_RUN_END";
      let dataset = message.dataset ? checkedDataset(message.dataset, job) : job.dataset;
      if (!final && !dataset) throw new Error(t("background_no_progress", "No progress to save yet."));
      if (!final) dataset = { ...dataset, status: "partial", stop_reason: "in_progress" };
      const error = final && !message.dataset ? String(message.error || message.progress?.detail || t("background_start_failed", "Collection could not start.")) : null;
      if (error && dataset) dataset = { ...dataset, status: "partial", stop_reason: "collection_error", warnings: [...new Set([...(dataset.warnings || []), error])] };
      await writeJob({ ...job, state: final ? "finished" : job.state, dataset, progress: message.progress || job.progress, error });
      return { ok: true };
    }
    if (message.type === "SE_STOP") {
      const job = await requireCurrent(message, sender);
      if (!isActive(job)) return { ok: true };
      try {
        const answer = await browser.tabs.sendMessage(job.tabId, { type: "SE_STOP_RUN", runId: job.id });
        if (!answer?.ok) throw new Error(t("background_unavailable", "Collector unavailable"));
      } catch (_) {
        await interrupt(job, "collector_unavailable");
        return { ok: true };
      }
      await writeJob({ ...job, state: "stopping" });
      return { ok: true };
    }
    if (message.type === "SE_CLEAR_JOB") {
      const job = await reconcile(await requireCurrent(message, sender));
      if (isActive(job)) throw new Error(t("background_stop_before_clear", "Stop collection before clearing its saved export."));
      await browser.storage.local.remove(jobKey);
      saveError = null;
      await badge(null);
      return { ok: true };
    }
    if (message.type === "SE_FOCUS_SOURCE") {
      const job = await requireCurrent(message, sender);
      try {
        const tab = await browser.tabs.get(job.tabId);
        const context = String(tab.url || "").match(slackChannelURL);
        if (!context || context[1] !== job.source.workspace_id || context[2] !== job.source.channel_id) throw new Error(t("background_tab_changed", "The original tab no longer shows this Slack channel."));
        await browser.tabs.update(tab.id, { active: true });
        await browser.windows.update(tab.windowId, { focused: true });
      } catch (_) {
        if (!slackChannelURL.test(job.source.url)) throw new Error(t("background_open_manually", "Open Slack manually to start another collection."));
        await browser.tabs.create({ url: job.source.url, active: true });
      }
      return { ok: true };
    }
    throw new Error(t("background_unknown_action", "Unknown exporter action."));
  });
}

browser.action.onClicked.addListener(async (tab) => {
  if (tab.id == null) return;
  try {
    const job = await serialized(async () => reconcile(await readJob()));
    if (isActive(job) || (!slackChannelURL.test(tab.url || "") && job)) {
      await openMonitor();
      return;
    }
    if (!slackChannelURL.test(tab.url || "")) {
      await browser.action.setBadgeText({ tabId: tab.id, text: "!" });
      await browser.action.setTitle({ tabId: tab.id, title: t("background_open_channel", "Open a Slack channel at app.slack.com, then click again.") });
      return;
    }
    await browser.action.setBadgeText({ tabId: tab.id, text: "" });
    await browser.action.setTitle({ tabId: tab.id, title: t("background_action_title", "Export Slack threads") });
    try {
      const answer = await browser.tabs.sendMessage(tab.id, { type: "SE_SHOW" });
      if (answer?.ok) return;
    } catch (_) { /* This tab has not had the extension injected yet. */ }
    const results = await browser.scripting.executeScript({ target: { tabId: tab.id }, files: ["i18n.js", "dom.js", "export.js", "collector.js", "checkpoints.js", "panel.js"] });
    if (results.some((entry) => entry.error)) throw new Error(t("background_inject_failed", "Could not inject the exporter."));
  } catch (_) {
    await browser.action.setBadgeText({ tabId: tab.id, text: "!" });
    await browser.action.setTitle({ tabId: tab.id, title: t("background_open_failed", "Could not open exporter. Reload Slack and click the extension again.") });
  }
});

function lifecycle(task) { serialized(task).catch(() => { /* Keep the last successfully saved snapshot on a storage error. */ }); }
browser.tabs.onRemoved.addListener((tabId) => lifecycle(async () => {
  const job = await readJob();
  if (job?.tabId === tabId) await interrupt(job, "source_tab_closed");
}));
browser.tabs.onUpdated.addListener((tabId, change) => {
  if (change.status !== "loading" && !change.discarded) return;
  lifecycle(async () => {
    const job = await readJob();
    if (job?.tabId === tabId) await interrupt(job, "source_tab_reloaded");
  });
});
browser.runtime.onStartup.addListener(() => lifecycle(async () => interrupt(await readJob(), "browser_restarted")));
browser.runtime.onInstalled.addListener(() => lifecycle(async () => interrupt(await readJob(), "extension_restarted")));

function cleanupDownload(id) {
  const url = pendingDownloads.get(id);
  if (url) URL.revokeObjectURL(url);
  pendingDownloads.delete(id);
}
browser.downloads.onChanged.addListener((delta) => {
  if (delta.state && ["complete", "interrupted"].includes(delta.state.current)) cleanupDownload(delta.id);
});

async function download(message, sender) {
  requireTrusted(sender);
  if (typeof message.text !== "string" || message.text.length > 150000000) throw new Error(t("background_download_too_large", "The export is too large. Collect fewer threads per file."));
  const mime = { "application/json": "application/json;charset=utf-8" }[String(message.mime || "").split(";")[0]];
  if (!mime) throw new Error(t("background_unsupported_format", "Unsupported export format."));
  const filename = String(message.filename || "slack-export.json").replace(/[^a-zA-Z0-9._-]/g, "_").replace(/^\.+/, "").slice(0, 180) || "slack-export.json";
  const url = URL.createObjectURL(new Blob([message.text], { type: mime }));
  try {
    const id = await browser.downloads.download({ url, filename, saveAs: true, conflictAction: "uniquify" });
    pendingDownloads.set(id, url);
    const [item] = await browser.downloads.search({ id });
    if (item && item.state !== "in_progress") cleanupDownload(id);
    return { ok: true, id };
  } catch (error) {
    URL.revokeObjectURL(url);
    throw error;
  }
}

const jobMessages = new Set(["SE_RUN_BEGIN", "SE_RUN_CHECKPOINT", "SE_RUN_END", "SE_GET_JOB", "SE_OPEN_MONITOR", "SE_STOP", "SE_CLEAR_JOB", "SE_FOCUS_SOURCE"]);
browser.runtime.onMessage.addListener((message, sender) => {
  const action = message?.type === "SE_DOWNLOAD" ? download : jobMessages.has(message?.type) ? handleJobMessage : null;
  if (!action) return undefined;
  return action(message, sender).catch((error) => ({ ok: false, error: String(error.message || error) }));
});
