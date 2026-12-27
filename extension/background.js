/* Firefox event page. Collection stays in Slack; the last snapshot stays local. */
"use strict";
const t = (key, fallback, values = []) => globalThis.SlackExportI18n?.t(key, fallback, values) ?? fallback.replace(/\$(\d+)/g, (_, n) => String(values[Number(n) - 1] ?? ""));

const pendingDownloads = new Map();
const latestReceipt = new Map();
const slackChannelURL = /^https:\/\/app\.slack\.com\/client\/([A-Z0-9]+)\/([CDG][A-Z0-9]+)(?:[/?#]|$)/;
const slackClientURL = /^https:\/\/app\.slack\.com\/client\//i;
const jobKey = "slackExportJob";
const enabledKey = "slackExportPanelEnabled";
const preferencesKey = "slackExportPreferences";
const isActive = (job) => job && ["running", "stopping"].includes(job.state);
const panelInjections = new Map();
let mutationQueue = Promise.resolve();
let saveError = null;

// storage.local survives the event page being unloaded; serialize live writes.
function serialized(task) {
  const result = mutationQueue.then(task);
  mutationQueue = result.catch(() => {});
  return result;
}

function isSlackClientSender(sender) {
  return sender?.id === browser.runtime.id && sender.tab && !sender.tab.incognito && sender.frameId === 0 && slackClientURL.test(sender.url || "");
}

function requireTrusted(sender) {
  if (!isSlackClientSender(sender)) throw new Error(t("background_open_exporter", "Open the exporter to use this action."));
}

async function readJob() { return (await browser.storage.local.get(jobKey))[jobKey] || null; }

async function badge(job) {
  const count = job?.dataset?.threads?.length || 0;
  const active = isActive(job);
  const complete = count > 0 && job.state === "finished" && job.dataset.status === "complete";
  const text = active ? String(count || "…") : complete ? "✓" : count ? "!" : "";
  let title = t("background_action_title", "Export Slack threads");
  if (active) title = t("background_collecting_title", "Slack export is collecting — open panel");
  else if (complete) title = t("background_saved_title", "Export ready. Open the panel to download the JSON file.");
  else if (count) title = t("background_partial_title", "Partial export available. Open the panel to download the JSON file.");
  try {
    await browser.action.setBadgeText({ text });
    await browser.action.setTitle({ title });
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

// Keep one durable result until the replacement has actually captured a parent.
// Never send the fallback alongside a running job or include it in its JSON.
function panelJob(job) {
  if (!job?.previous) return job;
  const current = { ...job };
  delete current.previous;
  return current;
}

function keptResult(job) {
  return { ...job.previous, restored: true };
}

async function interrupt(job, reason) {
  if (!isActive(job)) return job;
  const note = interruptionNotes[reason] || interruptionNotes.collector_unavailable;
  const dataset = job.dataset ? {
    ...job.dataset,
    status: job.dataset.threads.length ? "partial" : "error",
    stop_reason: reason,
    warnings: [...new Set([...(job.dataset.warnings || []), note])]
  } : null;
  const recovered = job.previous && !dataset?.threads.length
    ? keptResult(job)
    : { ...panelJob(job), state: "interrupted", dataset, error: note };
  try { return await writeJob(recovered); }
  catch (error) {
    // Even if the disk is full, let the panel download the durable snapshot.
    return { ...recovered, error: note + "\n" + error.message };
  }
}

async function reconcile(job, { force = false, missingReason = "collector_unavailable" } = {}) {
  if (!isActive(job)) return job;
  try { await browser.tabs.get(job.tabId); }
  catch (_) { return interrupt(job, "source_tab_closed"); }
  // BEGIN returns before the panel assigns its run ID.
  if (!force && Date.now() - Date.parse(job.startedAt) < 3000) return job;
  try {
    const reply = await browser.tabs.sendMessage(job.tabId, { type: "SE_RUN_STATUS", runId: job.id });
    if (reply?.ok && reply.runId === job.id && reply.running) return job;
  } catch (_) { /* Reloaded/discarded tabs have no content listener. */ }
  return interrupt(job, missingReason);
}

function validPageId(value) {
  return typeof value === "string" && /^[a-zA-Z0-9_-]{8,100}$/.test(value);
}

async function ensurePanel(tabId, { focus = false, context = false, activationWarning = "" } = {}) {
  const tab = await browser.tabs.get(tabId);
  if (tab.incognito || !slackChannelURL.test(tab.url || "")) return { ok: false };
  const message = focus ? { type: "SE_SHOW", focus: true } : context ? { type: "SE_CONTEXT_CHANGED" } : { type: "SE_SHOW", focus: false };
  if (activationWarning) message.activationWarning = activationWarning;
  try {
    const answer = await browser.tabs.sendMessage(tabId, message);
    if (answer?.ok) return { ok: true };
  } catch (_) { /* Inject only when this document has no panel listener. */ }
  let injection = panelInjections.get(tabId);
  if (!injection) {
    injection = (async () => {
      // All initial injections are quiet. Explicit toolbar activation focuses
      // only after every script is ready, including when it joins an autoload.
      await browser.scripting.executeScript({ target: { tabId }, func: () => { globalThis.__SlackExportAutoload = true; } });
      const results = await browser.scripting.executeScript({
        target: { tabId },
        files: ["bootstrap.js", "i18n.js", "dom.js", "export.js", "collector.js", "checkpoints.js", "jobs.js", "panel.js"],
      });
      if (results.some(entry => entry.error)) throw new Error(t("background_inject_failed", "Could not inject the exporter."));
    })().finally(() => { if (panelInjections.get(tabId) === injection) panelInjections.delete(tabId); });
    panelInjections.set(tabId, injection);
  }
  await injection;
  const answer = await browser.tabs.sendMessage(tabId, message);
  if (!answer?.ok) throw new Error(t("background_inject_failed", "Could not inject the exporter."));
  return { ok: true };
}

async function pageReady(message, sender) {
  if (!isSlackClientSender(sender) || !validPageId(message.pageId)) throw new Error(t("background_open_exporter", "Open the exporter to use this action."));
  const tabId = sender.tab.id;
  const enabled = await serialized(async () => {
    // A delayed READY from an old document must not interrupt a newer run.
    const current = await browser.tabs.sendMessage(tabId, { type: "SE_PAGE_ID" });
    if (!current?.ok || current.pageId !== message.pageId) return false;
    const job = await readJob();
    if (isActive(job) && job.tabId === tabId) {
      if (job.pageId && job.pageId !== message.pageId) await interrupt(job, "source_tab_reloaded");
      else if (!job.pageId) await reconcile(job, { force: true, missingReason: "source_tab_reloaded" });
    }
    return (await browser.storage.local.get(enabledKey))[enabledKey] === true;
  });
  if (enabled) {
    try { await ensurePanel(tabId); }
    catch (_) { await ensurePanel(tabId); } // A reload may have ended an older injection.
  }
  return { ok: true, enabled };
}

async function routeChanged(message, sender) {
  if (!isSlackClientSender(sender) || !validPageId(message.pageId)) throw new Error(t("background_open_exporter", "Open the exporter to use this action."));
  // A stale route notification must not wake the previous document.
  let current;
  try { current = await browser.tabs.sendMessage(sender.tab.id, { type: "SE_PAGE_ID" }); }
  catch (_) { return { ok: true, ignored: true }; }
  if (!current?.ok || current.pageId !== message.pageId) return { ok: true, ignored: true };
  if ((await browser.storage.local.get(enabledKey))[enabledKey] !== true) return { ok: true, enabled: false };
  // The panel exists in the same Slack document across SPA navigation. Retry
  // its setup only if the listener disappeared, without opening a new tab.
  try { return await ensurePanel(sender.tab.id, { context: true }); }
  catch (_) { return { ok: false }; }
}

async function sourceFor(sender, source) {
  // Firefox keeps a content script alive while Slack navigates between channels
  // with History.pushState(). sender.url can describe the original document;
  // tabs.get() verifies the actual URL visible in this tab at BEGIN time.
  const tab = await browser.tabs.get(sender.tab.id);
  const match = String(tab.url || "").match(slackChannelURL);
  if (!match || source?.workspace_id !== match[1] || source?.channel_id !== match[2]) throw new Error(t("background_channel_changed", "The channel changed. Open the exporter in the desired channel again."));
  return { workspace_id: match[1], channel_id: match[2], channel_name: String(source.channel_name || "").slice(0, 200), url: "https://app.slack.com/client/" + match[1] + "/" + match[2] };
}

function checkedOptions(options) {
  if (!Number.isInteger(options?.count) || options.count < 1 || options.count > 1000 || !["latest", "current"].includes(options.position)) throw new Error(t("background_invalid_options", "Choose 1–1,000 messages and a starting point."));
  return { count: options.count, position: options.position, mode: ["auto", "threads", "questions", "reviews"].includes(options.mode) ? options.mode : "auto", delayMs: Math.min(5000, Math.max(300, Number(options.delayMs) || 500)) };
}

// Keep accepting legacy mode patches from a tab still running an older panel.
// New panels store explicit layouts under a workspace-and-channel key.
function safePreferences(value = {}) {
  return {
    count: Number.isInteger(value?.count) && value.count >= 1 && value.count <= 1000 ? value.count : 10,
    position: ["latest", "current"].includes(value?.position) ? value.position : "latest",
    mode: ["threads", "questions", "reviews"].includes(value?.mode) ? value.mode : "threads",
    delayMs: Number.isInteger(value?.delayMs) && value.delayMs >= 300 && value.delayMs <= 5000 && value.delayMs % 100 === 0 ? value.delayMs : 500,
    minimized: value?.minimized === true,
  };
}

async function savePreferences(message) {
  const patch = message.patch === undefined ? {} : message.patch;
  const valid = {
    count: value => Number.isInteger(value) && value >= 1 && value <= 1000,
    position: value => ["latest", "current"].includes(value),
    mode: value => ["threads", "questions", "reviews"].includes(value),
    delayMs: value => Number.isInteger(value) && value >= 300 && value <= 5000 && value % 100 === 0,
    minimized: value => typeof value === "boolean",
  };
  if (!patch || typeof patch !== "object" || Array.isArray(patch) || Object.entries(patch).some(([key, value]) => !Object.hasOwn(valid, key) || !valid[key](value))) {
    throw new Error(t("background_invalid_preferences", "One or more saved settings are invalid."));
  }
  const preferences = { ...safePreferences((await browser.storage.local.get(preferencesKey))[preferencesKey]), ...patch };
  // Each caller sends only fields it changed. Read and merge inside the same
  // serialized mutation so minimizing an older tab cannot restore old settings.
  if (Object.keys(patch).length) await browser.storage.local.set({ [preferencesKey]: preferences });
  return { ok: true, preferences };
}

function checkedDataset(dataset, job) {
  if (!dataset || dataset.source?.workspace_id !== job.source.workspace_id || dataset.source?.channel_id !== job.source.channel_id || !Array.isArray(dataset.threads) || dataset.threads.length > job.options.count || !Array.isArray(dataset.warnings)) throw new Error(t("background_wrong_dataset", "The saved export does not match this collection."));
  if (JSON.stringify(dataset).length > 150000000) throw new Error(t("background_snapshot_too_large", "This export is too large to save. Stop and download from the Slack panel."));
  return dataset;
}

async function requireCurrent(message, sender, contentOnly = false) {
  const job = await readJob();
  if (!job || message.runId !== job.id) throw new Error(t("background_stale_run", "This collection has changed. Reopen the panel to see the latest export."));
  if (contentOnly && (!isSlackClientSender(sender) || sender.tab.id !== job.tabId || !isActive(job))) throw new Error(t("background_inactive_collector", "This collector is no longer active."));
  return job;
}

async function handleJobMessage(message, sender) {
  requireTrusted(sender);
  return serialized(async () => {
    if (message.type === "SE_SAVE_PREFERENCES") return savePreferences(message);
    if (message.type === "SE_GET_JOB") {
      const job = panelJob(await reconcile(await readJob()));
      return { ok: true, job: job && saveError ? { ...job, error: saveError } : job, retryable: Boolean(saveError) };
    }
    if (message.type === "SE_RUN_BEGIN") {
      const current = await reconcile(await readJob());
      if (isActive(current)) throw new Error(t("background_already_running", "Another export is running. Stop it in the panel or wait for it to finish."));
      if (current?.dataset?.threads?.length && Object.hasOwn(message, "expectedId") && message.expectedId !== current.id) {
        throw new Error(t("background_result_changed", "Another tab saved a different result. Review it before starting a new collection."));
      }
      const source = await sourceFor(sender, message.source);
      const options = checkedOptions(message.options);
      const fallback = current?.dataset?.threads?.length ? { previous: panelJob(current) } : {};
      const job = await writeJob({ ...fallback, id: crypto.randomUUID(), tabId: sender.tab.id, pageId: validPageId(message.pageId) ? message.pageId : null, source, options, state: "running", dataset: null, progress: null, startedAt: new Date().toISOString() });
      return { ok: true, runId: job.id };
    }
    if (["SE_RUN_CHECKPOINT", "SE_RUN_END"].includes(message.type)) {
      const job = await requireCurrent(message, sender, true);
      const final = message.type === "SE_RUN_END";
      let dataset = message.dataset ? checkedDataset(message.dataset, job) : job.dataset;
      if (!dataset?.threads?.length && job.dataset?.threads?.length) {
        // A failure after a successful checkpoint must not erase that checkpoint.
        if (!final) return { ok: true };
        const note = t("background_checkpoint_kept", "The last checkpoint was kept because the final result was empty.");
        dataset = { ...job.dataset, status: "partial", stop_reason: "collection_error", warnings: [...new Set([...job.dataset.warnings, note])] };
        const saved = await writeJob({ ...panelJob(job), state: "finished", dataset, error: null });
        return { ok: true, recoveredJob: saved };
      }
      if (final && job.previous && !dataset?.threads?.length) {
        const saved = await writeJob(keptResult(job));
        return { ok: true, recoveredJob: saved };
      }
      if (!final && !dataset) throw new Error(t("background_no_progress", "No progress to save yet."));
      if (!final) dataset = { ...dataset, status: "partial", stop_reason: "in_progress" };
      let error = final && !message.dataset ? String(message.error || message.progress?.detail || t("background_start_failed", "Collection could not start.")) : null;
      if (error && dataset) dataset = { ...dataset, status: "partial", stop_reason: "collection_error", warnings: [...new Set([...(dataset.warnings || []), error])] };
      const interrupted = final && dataset?.stop_reason === "source_tab_reloaded";
      if (interrupted) {
        // pagehide can finish saving before the new bootstrap arrives. Both
        // event orders must expose the same interrupted state to the panel.
        error = interruptionNotes.source_tab_reloaded;
        dataset = { ...dataset, status: dataset.threads.length ? "partial" : "error", warnings: [...new Set([...(dataset.warnings || []), error])] };
      }
      const base = dataset?.threads?.length ? panelJob(job) : job;
      await writeJob({ ...base, state: final ? interrupted ? "interrupted" : "finished" : job.state, dataset, progress: message.progress || job.progress, error });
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
      await forgetDownload(sender.tab.id);
      saveError = null;
      await badge(null);
      return { ok: true };
    }
    throw new Error(t("background_unknown_action", "Unknown exporter action."));
  });
}

browser.action.onClicked.addListener(async (tab) => {
  if (tab.id == null || tab.incognito) return;
  try {
    let target = slackChannelURL.test(tab.url || "") ? tab : null;
    if (!target) {
      const job = await serialized(readJob).catch(() => null);
      const candidates = (await browser.tabs.query({})).filter(item => !item.incognito && slackChannelURL.test(item.url || ""));
      target = candidates.find(item => item.id === job?.tabId) || candidates.find(item => item.active) || candidates[0];
    }
    if (!target) {
      await browser.action.setBadgeText({ tabId: tab.id, text: "!" });
      await browser.action.setTitle({ tabId: tab.id, title: t("background_open_channel", "Open a Slack channel at app.slack.com, then click again.") });
      return;
    }
    let activationWarning = "";
    try {
      await serialized(async () => {
        if ((await browser.storage.local.get(enabledKey))[enabledKey] !== true) await browser.storage.local.set({ [enabledKey]: true });
      });
    } catch (_) {
      activationWarning = t("background_activation_unsaved", "Automatic panel restoration could not be saved. You can still use this panel; open it with the extension button after reloading Slack.");
    }
    if (target.id !== tab.id) {
      await browser.tabs.update(target.id, { active: true });
      if (target.windowId != null) await browser.windows.update(target.windowId, { focused: true });
    }
    // Remove only this tab's error. Inherit subsequent job updates from the action.
    await browser.action.setBadgeText({ tabId: tab.id, text: null });
    await browser.action.setTitle({ tabId: tab.id, title: null });
    await ensurePanel(target.id, { focus: true, activationWarning });
  } catch (_) {
    await browser.action.setBadgeText({ tabId: tab.id, text: "!" });
    await browser.action.setTitle({ tabId: tab.id, title: t("background_open_failed", "Could not open exporter. Reload Slack and click the extension again.") });
  }
});

function lifecycle(task) { return serialized(task).catch(() => { /* Keep the last successfully saved snapshot on a storage error. */ }); }
browser.tabs.onRemoved.addListener((tabId) => {
  void forgetDownload(tabId);
  panelInjections.delete(tabId);
  return lifecycle(async () => {
    const job = await readJob();
    if (job?.tabId === tabId) await interrupt(job, "source_tab_closed");
  });
});
browser.tabs.onUpdated.addListener(async (tabId, change) => {
  // Slack may report loading during a same-document route change. The new
  // bootstrap token (or a missing listener after load) proves a real reload.
  if (change.discarded) {
    panelInjections.delete(tabId);
    await lifecycle(async () => {
      const job = await readJob();
      if (job?.tabId === tabId) await interrupt(job, "source_tab_reloaded");
    });
    return;
  }
  // A same-document URL update only needs the panel's context refreshed.
  // Avoid loading the entire local export for every Slack navigation event.
  if (change.status !== "complete" && !slackChannelURL.test(change.url || "")) return;
  if (change.status === "complete") await lifecycle(async () => {
    const job = await readJob();
    if (isActive(job) && job.tabId === tabId) {
      let current = null;
      try { current = await browser.tabs.sendMessage(tabId, { type: "SE_PAGE_ID" }); } catch (_) { /* The new document may not be Slack. */ }
      if (job.pageId && current?.pageId && job.pageId !== current.pageId) await interrupt(job, "source_tab_reloaded");
      else await reconcile(job, { force: !current?.pageId, missingReason: "source_tab_reloaded" });
    }
  });
  try {
    if ((await browser.storage.local.get(enabledKey))[enabledKey] === true) await ensurePanel(tabId, { context: true });
  } catch (_) { /* A new document's bootstrap, or the toolbar, can retry. */ }
});
browser.runtime.onStartup.addListener(() => lifecycle(async () => interrupt(await readJob(), "browser_restarted")));
browser.runtime.onInstalled.addListener(() => lifecycle(async () => interrupt(await readJob(), "extension_restarted")));

// The panel gets an opaque receipt. It never supplies a path or Firefox download ID.
const downloadKey = tabId => "exportReceipt:" + tabId;
async function forgetDownload(tabId) {
  latestReceipt.delete(tabId);
  try { await browser.storage.session?.remove(downloadKey(tabId)); } catch (_) { /* Session-only convenience. */ }
}

async function finishDownload(id, state) {
  if (!["complete", "interrupted"].includes(state)) return;
  const entry = pendingDownloads.get(id);
  if (!entry) return;
  pendingDownloads.delete(id);
  URL.revokeObjectURL(entry.url);
  entry.state = state;
  if (!entry.receipt || latestReceipt.get(entry.tabId) !== entry.receipt) return;
  latestReceipt.delete(entry.tabId);
  if (state === "complete" && browser.storage.session && typeof browser.downloads.show === "function") {
    try {
      await browser.storage.session.set({ [downloadKey(entry.tabId)]: { id, receipt: entry.receipt } });
      entry.canShow = true;
    } catch (_) { /* A confirmed download remains valid without the shortcut. */ }
  }
  try {
    await browser.tabs.sendMessage(entry.tabId, {
      type: "SE_DOWNLOAD_STATE", receipt: entry.receipt, state, canShow: entry.canShow
    });
  } catch (_) { /* The originating document may have closed. */ }
}
browser.downloads.onChanged.addListener(delta => finishDownload(delta.id, delta.state?.current));

async function showDownload(message, sender) {
  requireTrusted(sender);
  const key = downloadKey(sender.tab.id);
  const unavailable = t("background_folder_unavailable", "Open Downloads in Firefox to locate this file.");
  try {
    const record = (await browser.storage.session.get(key))[key];
    if (!record || !validPageId(message.receipt) || record.receipt !== message.receipt) throw new Error(unavailable);
    if ((await browser.downloads.show(record.id)) === false) throw new Error(unavailable);
    return { ok: true };
  } catch (_) { throw new Error(unavailable); }
}

async function download(message, sender) {
  requireTrusted(sender);
  if (typeof message.text !== "string" || message.text.length > 150000000) throw new Error(t("background_download_too_large", "The export is too large. Collect fewer threads per file."));
  if (String(message.mime || "").split(";")[0] !== "application/json") throw new Error(t("background_unsupported_format", "Unsupported export format."));
  const mime = "application/json;charset=utf-8";
  const filename = String(message.filename || "slack-export.json").replace(/[^a-zA-Z0-9._-]/g, "_").replace(/^\.+/, "").slice(0, 180) || "slack-export.json";
  const url = URL.createObjectURL(new Blob([message.text], { type: mime }));
  let id;
  try {
    id = await browser.downloads.download({ url, filename, saveAs: true, conflictAction: "uniquify" });
  } catch (error) {
    URL.revokeObjectURL(url);
    throw error;
  }
  const entry = { url, tabId: sender.tab.id, receipt: validPageId(message.receipt) ? message.receipt : null, state: "in_progress", canShow: false };
  pendingDownloads.set(id, entry);
  if (entry.receipt) latestReceipt.set(entry.tabId, entry.receipt);
  try {
    // The terminal event can precede the download promise. This lookup only
    // handles that cleanup race; its failure must not cancel a started download.
    const [item] = await browser.downloads.search({ id });
    if (item) await finishDownload(id, item.state);
  } catch (_) { /* Keep the URL alive for downloads.onChanged to clean up. */ }
  return { ok: true, id, state: entry.state, canShow: entry.canShow };
}

const jobMessages = new Set(["SE_RUN_BEGIN", "SE_RUN_CHECKPOINT", "SE_RUN_END", "SE_GET_JOB", "SE_STOP", "SE_CLEAR_JOB", "SE_SAVE_PREFERENCES"]);
browser.runtime.onMessage.addListener((message, sender) => {
  const action = message?.type === "SE_PAGE_READY" ? pageReady : message?.type === "SE_ROUTE_CHANGED" ? routeChanged : message?.type === "SE_DOWNLOAD" ? download : message?.type === "SE_SHOW_DOWNLOAD" ? showDownload : jobMessages.has(message?.type) ? handleJobMessage : null;
  if (!action) return undefined;
  return action(message, sender).catch((error) => ({ ok: false, error: String(error.message || error) }));
});
