"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const crypto = require("node:crypto");
const { test } = require("node:test");

const script = fs.readFileSync(path.join(__dirname, "../extension/background.js"), "utf8");
const bootstrapScript = fs.readFileSync(path.join(__dirname, "../extension/bootstrap.js"), "utf8");
const manifest = JSON.parse(fs.readFileSync(path.join(__dirname, "../extension/manifest.json"), "utf8"));
const addonId = "slack-thread-exporter@oyogi";
const source = { workspace_id: "TEXAMPLE", channel_id: "CEXAMPLE", channel_name: "Invented channel", url: "https://app.slack.com/client/TEXAMPLE/CEXAMPLE" };
const slackSender = { id: addonId, frameId: 0, url: source.url, tab: { id: 7, windowId: 1, url: source.url } };
const extensionSender = { id: addonId, frameId: 0, url: "moz-extension://example-exporter/monitor.html", tab: { id: 8, windowId: 1 } };
const options = { count: 3, position: "latest", mode: "threads", delayMs: 500 };

function dataset(status = "partial") {
  return {
    schema_version: "1.0", exported_at: "2026-12-06T12:00:00.000Z",
    source, selection: { requested_count: 3, position: "latest", mode: "threads" },
    status, stop_reason: status === "complete" ? "requested_count_collected" : "in_progress", warnings: [],
    threads: [{ parent: { ts: "1796000000.100000", text: "Invented question" }, replies: [{ ts: "1796000001.100000", text: "Invented reply" }], expected_replies: 1, completeness: "complete", warnings: [] }]
  };
}

function event() {
  const listeners = [];
  return { addListener(fn) { listeners.push(fn); }, async emit(...args) { return Promise.all(listeners.map(fn => fn(...args))); }, listeners };
}

function harness(saved = {}) {
  const tabs = new Map([[7, { ...slackSender.tab }]]);
  const panels = new Set([7]);
  const pageIds = new Map([[7, "invented-page-first"]]);
  const state = { saved, receipts: {}, shown: [], failSave: false, running: true, writes: [], tabMessages: [], downloads: [], revoked: [], badges: [], titles: [], injection: [], created: [], focusedWindows: [] };
  class TrackedURL extends URL {
    static revokeObjectURL(value) { state.revoked.push(value); super.revokeObjectURL(value); }
  }
  const browser = {
    runtime: { id: addonId, getURL: name => "moz-extension://example-exporter/" + name, onMessage: event(), onStartup: event(), onInstalled: event() },
    storage: { session: {
      async set(values) { Object.assign(state.receipts, structuredClone(values)); },
      async get(key) { return { [key]: state.receipts[key] }; },
      async remove(key) { delete state.receipts[key]; },
    }, local: {
      async get(key) { return structuredClone({ [key]: state.saved[key] }); },
      async set(value) { state.writes.push(structuredClone(value)); if (state.failSave) throw new Error("Quota"); Object.assign(state.saved, structuredClone(value)); },
      async remove(key) { delete state.saved[key]; }
    } },
    action: {
      onClicked: event(),
      async setBadgeText(value) { state.badges.push(structuredClone(value)); },
      async setTitle(value) { state.titles.push(structuredClone(value)); },
    },
    tabs: {
      onRemoved: event(), onUpdated: event(),
      async get(id) { if (!tabs.has(id)) throw new Error("No tab"); return structuredClone(tabs.get(id)); },
      async query() { return structuredClone([...tabs.values()]); },
      async update(id, value) { if (!tabs.has(id)) throw new Error("No tab"); Object.assign(tabs.get(id), value); return tabs.get(id); },
      async create(value) { state.created.push(value); throw new Error("The exporter must never create tabs."); },
      async sendMessage(id, message) {
        state.tabMessages.push({ id, message: structuredClone(message) });
        if (!tabs.has(id)) throw new Error("No tab");
        if (message.type === "SE_PAGE_ID" && pageIds.has(id)) return { ok: true, pageId: pageIds.get(id) };
        if (!panels.has(id)) throw new Error("Not injected");
        if (message.type === "SE_RUN_STATUS") return { ok: true, runId: message.runId, running: state.running };
        if (message.type === "SE_STOP_RUN") { state.running = false; return { ok: true }; }
        if (["SE_SHOW", "SE_CONTEXT_CHANGED"].includes(message.type)) return { ok: true };
        throw new Error("Unknown content message");
      }
    },
    windows: { async update(id, options) { state.focusedWindows.push({ id, options }); } },
    scripting: { async executeScript(input) {
      state.injection.push(input);
      if (input.files) {
        if (state.injectionBarrier) await state.injectionBarrier;
        if (state.failInjectionOnce) { state.failInjectionOnce = false; throw new Error("Previous document unloaded"); }
        panels.add(input.target.tabId);
        if (!pageIds.has(input.target.tabId)) pageIds.set(input.target.tabId, "invented-injected-page");
      }
      return [{}];
    } },
    downloads: {
      onChanged: event(),
      async download(value) { state.downloads.push(value); return state.downloads.length; },
      async show(id) { state.shown.push(id); return true; },
      async search() { return [{ state: "complete" }]; }
    }
  };
  vm.runInNewContext(script, { browser, crypto, URL: TrackedURL, Blob, console, Date, Map, Set }, { filename: "background.js" });
  const send = (message, sender = slackSender) => browser.runtime.onMessage.listeners[0](structuredClone(message), structuredClone(sender));
  return { state, browser, tabs, panels, pageIds, send, job: () => structuredClone(state.saved.slackExportJob) };
}

async function begin(h) {
  const result = await h.send({ type: "SE_RUN_BEGIN", source, options, pageId: h.pageIds.get(7) }, slackSender);
  assert.equal(result.ok, true, result.error);
  return result.runId;
}

test("rejects untrusted pages, wrong frames and source-channel mismatches before storing messages", async () => {
  const h = harness();
  for (const sender of [
    { ...slackSender, id: "another-extension" },
    { ...slackSender, frameId: 3 },
    { ...slackSender, url: "https://example.com/" },
    extensionSender,
    { ...slackSender, tab: { ...slackSender.tab, incognito: true } },
    { ...slackSender, url: "https://app.slack.com.evil.example/client/TEXAMPLE/CEXAMPLE" },
  ]) {
    assert.equal((await h.send({ type: "SE_RUN_BEGIN", source, options }, sender)).ok, false);
    assert.equal((await h.send({ type: "SE_GET_JOB" }, sender)).ok, false);
    assert.equal((await h.send({ type: "SE_PAGE_READY", pageId: "invented-page-first" }, sender)).ok, false);
    assert.equal((await h.send({ type: "SE_SAVE_PREFERENCES", patch: { minimized: true } }, sender)).ok, false);
  }
  assert.equal((await h.send({ type: "SE_RUN_BEGIN", source: { ...source, channel_id: "COTHER" }, options }, slackSender)).ok, false);
  assert.equal(h.job(), undefined);
  assert.equal(h.state.saved.slackExportPreferences, undefined);
});

test("preferences return sanitized defaults without writing until a field changes", async () => {
  const defaults = { count: 10, position: "latest", mode: "threads", delayMs: 500, minimized: false };
  for (const saved of [undefined, null, { count: "30", position: "elsewhere", mode: "auto", delayMs: 350, minimized: "true", unrelated: "ignored" }]) {
    const h = harness({ slackExportPreferences: saved });
    for (const request of [{ type: "SE_SAVE_PREFERENCES" }, { type: "SE_SAVE_PREFERENCES", patch: {} }]) {
      const result = await h.send(request);
      assert.equal(result.ok, true, result.error);
      assert.deepEqual(structuredClone(result.preferences), defaults);
    }
    assert.equal(h.state.writes.length, 0);
    assert.deepEqual(h.state.saved.slackExportPreferences, saved);
  }
});

test("simultaneous preference patches from two tabs retain each other's fields", async () => {
  const h = harness({ slackExportPreferences: { count: 10, position: "current", mode: "questions", delayMs: 500, minimized: false } });
  const otherTab = { ...slackSender, tab: { ...slackSender.tab, id: 9 } };
  const answers = await Promise.all([
    h.send({ type: "SE_SAVE_PREFERENCES", patch: { count: 30, delayMs: 1200 } }, otherTab),
    h.send({ type: "SE_SAVE_PREFERENCES", patch: { minimized: true } }),
  ]);
  assert.ok(answers.every(answer => answer.ok));
  const expected = { count: 30, position: "current", mode: "questions", delayMs: 1200, minimized: true };
  assert.deepEqual(h.state.saved.slackExportPreferences, expected);
  assert.deepEqual(structuredClone(answers[1].preferences), expected);
  assert.equal(h.state.writes.length, 2);
});

test("invalid preference patches never write or change any saved settings", async () => {
  const previous = { count: 30, position: "current", mode: "reviews", delayMs: 1200, minimized: false };
  const h = harness({ slackExportPreferences: structuredClone(previous) });
  const invalid = [null, [], "invalid", { unexpected: true }, { count: 0 }, { count: 1001 }, { count: 1.5 }, { count: "20" }, { position: "top" }, { mode: "auto" }, { delayMs: 200 }, { delayMs: 5100 }, { delayMs: 350 }, { delayMs: "500" }, { minimized: 1 }];
  for (const patch of invalid) {
    const result = await h.send({ type: "SE_SAVE_PREFERENCES", patch });
    assert.equal(result.ok, false, JSON.stringify(patch));
    assert.match(result.error, /saved settings are invalid/);
    assert.deepEqual(h.state.saved.slackExportPreferences, previous);
  }
  assert.equal(h.state.writes.length, 0);
  h.state.failSave = true;
  assert.equal((await h.send({ type: "SE_SAVE_PREFERENCES", patch: { count: 40 } })).ok, false);
  assert.deepEqual(h.state.saved.slackExportPreferences, previous);
  h.state.failSave = false;
  assert.equal((await h.send({ type: "SE_SAVE_PREFERENCES", patch: { minimized: true } })).ok, true);
  assert.deepEqual(h.state.saved.slackExportPreferences, { ...previous, minimized: true });
});

test("stores partial snapshots across event-page lifetimes, then atomically finishes and rejects late writes", async () => {
  const h = harness();
  const runId = await begin(h);
  assert.equal((await h.send({ type: "SE_RUN_CHECKPOINT", runId, dataset: dataset("complete"), progress: { collected: 1 } }, slackSender)).ok, true);
  assert.equal(h.job().dataset.status, "partial");
  const awake = harness(h.state.saved);
  assert.equal((await awake.send({ type: "SE_GET_JOB" })).job.dataset.threads[0].parent.text, "Invented question");
  const final = { ...dataset(), status: "stopped", stop_reason: "user_stopped" };
  assert.equal((await awake.send({ type: "SE_RUN_END", runId, dataset: final }, slackSender)).ok, true);
  assert.equal(awake.job().state, "finished");
  assert.equal(awake.job().dataset.status, "stopped");
  assert.equal((await awake.send({ type: "SE_RUN_CHECKPOINT", runId, dataset: dataset() }, slackSender)).ok, false);
  assert.equal(awake.job().state, "finished");
});

test("a different tab or stale run cannot replace, stop, or erase the current export", async () => {
  const h = harness();
  const first = await begin(h);
  assert.equal((await h.send({ type: "SE_RUN_BEGIN", source, options }, slackSender)).ok, false);
  assert.equal((await h.send({ type: "SE_CLEAR_JOB", runId: first })).ok, false);
  assert.equal((await h.send({ type: "SE_RUN_CHECKPOINT", runId: first, dataset: dataset() }, { ...slackSender, tab: { ...slackSender.tab, id: 9 } })).ok, false);
  await h.send({ type: "SE_RUN_END", runId: first, dataset: dataset("complete") }, slackSender);
  const second = await begin(h);
  assert.notEqual(first, second);
  for (const type of ["SE_STOP", "SE_CLEAR_JOB"]) {
    assert.equal((await h.send({ type, runId: first })).ok, false);
  }
  assert.equal((await h.send({ type: "SE_RUN_CHECKPOINT", runId: first, dataset: dataset() }, slackSender)).ok, false);
  assert.equal(h.job().id, second);
});

test("Stop relays to the source and keeps subsequent checkpoint writes in stopping state", async () => {
  const h = harness();
  const runId = await begin(h);
  await h.send({ type: "SE_RUN_CHECKPOINT", runId, dataset: dataset() }, slackSender);
  assert.equal((await h.send({ type: "SE_STOP", runId })).ok, true);
  assert.equal(h.state.tabMessages.at(-1).message.type, "SE_STOP_RUN");
  await h.send({ type: "SE_RUN_CHECKPOINT", runId, dataset: dataset() }, slackSender);
  assert.equal(h.job().state, "stopping");
  await h.send({ type: "SE_RUN_END", runId, dataset: { ...dataset(), status: "stopped", stop_reason: "user_stopped" } }, slackSender);
  assert.equal(h.job().dataset.status, "stopped");
});

test("reload, close and browser restart preserve a clearly interrupted snapshot without restarting collection", async () => {
  for (const reason of ["source_tab_reloaded", "source_tab_closed", "browser_restarted"]) {
    const h = harness();
    const runId = await begin(h);
    await h.send({ type: "SE_RUN_CHECKPOINT", runId, dataset: dataset() }, slackSender);
    if (reason === "source_tab_reloaded") {
      h.panels.delete(7);
      h.pageIds.set(7, "invented-page-reloaded");
      await h.send({ type: "SE_PAGE_READY", pageId: "invented-page-reloaded" });
    }
    if (reason === "source_tab_closed") { h.tabs.delete(7); await h.browser.tabs.onRemoved.emit(7, {}); }
    if (reason === "browser_restarted") await h.browser.runtime.onStartup.emit();
    const job = (await h.send({ type: "SE_GET_JOB" })).job;
    assert.equal(job.state, "interrupted");
    assert.equal(job.dataset.status, "partial");
    assert.equal(job.dataset.stop_reason, reason);
    assert.equal(job.dataset.threads.length, 1);
    assert.match(job.dataset.warnings.at(-1), /last saved progress/);
    assert.equal(h.state.injection.length, 0);
  }
});

test("lost content listener is detected when the panel reads saved progress", async () => {
  const h = harness();
  const runId = await begin(h);
  await h.send({ type: "SE_RUN_CHECKPOINT", runId, dataset: dataset() }, slackSender);
  h.state.saved.slackExportJob.startedAt = "2026-01-01T00:00:00.000Z";
  h.state.running = false;
  const job = (await h.send({ type: "SE_GET_JOB" })).job;
  assert.equal(job.state, "interrupted");
  assert.equal(job.dataset.stop_reason, "collector_unavailable");
});

test("storage failure reports a useful error and does not overwrite the last durable checkpoint", async () => {
  const h = harness();
  const runId = await begin(h);
  await h.send({ type: "SE_RUN_CHECKPOINT", runId, dataset: dataset() }, slackSender);
  const previous = h.job();
  h.state.failSave = true;
  const result = await h.send({ type: "SE_RUN_END", runId, dataset: dataset("complete") }, slackSender);
  assert.equal(result.ok, false);
  assert.match(result.error, /last saved snapshot/);
  assert.deepEqual(h.job(), previous);
  const read = await h.send({ type: "SE_GET_JOB" });
  assert.match(read.job.error, /could not be saved/);
  assert.equal(read.retryable, true);
  h.state.saved.slackExportJob.startedAt = "2026-01-01T00:00:00.000Z";
  h.state.running = false;
  const recovered = await h.send({ type: "SE_GET_JOB" });
  assert.equal(recovered.ok, true);
  assert.equal(recovered.job.state, "interrupted");
  assert.equal(recovered.job.dataset.threads.length, 1);
  h.state.failSave = false;
  assert.equal((await h.send({ type: "SE_RUN_END", runId, dataset: dataset("complete") }, slackSender)).ok, true);
  assert.equal(h.job().state, "finished");
  assert.equal((await h.send({ type: "SE_GET_JOB" })).retryable, false);
});

test("toolbar stays in the current Slack tab even during a run and reuses an existing Slack tab elsewhere", async () => {
  const h = harness();
  const runId = await begin(h);
  h.tabs.set(9, { id: 9, windowId: 1, url: "https://app.slack.com/client/TEXAMPLE/COTHER" });
  h.panels.add(9);
  await h.browser.action.onClicked.emit(h.tabs.get(9));
  assert.equal(h.state.tabMessages.at(-1).id, 9);
  assert.deepEqual(h.state.tabMessages.at(-1).message, { type: "SE_SHOW", focus: true });
  assert.equal(h.job().id, runId);
  assert.equal(h.state.saved.slackExportPanelEnabled, true);
  await h.browser.action.onClicked.emit({ id: 99, url: "about:blank" });
  assert.equal(h.tabs.get(7).active, true);
  assert.equal(h.state.tabMessages.at(-1).id, 7);
  assert.equal(h.state.created.length, 0);
  assert.equal(h.state.injection.length, 0);
  await h.send({ type: "SE_RUN_END", runId, dataset: dataset("complete") }, slackSender);
  assert.equal((await h.send({ type: "SE_CLEAR_JOB", runId })).ok, true);
  assert.equal((await h.send({ type: "SE_GET_JOB" })).job, null);
  assert.equal(await h.send({ type: "SE_OPEN_MONITOR" }), undefined);
  assert.equal(await h.send({ type: "SE_FOCUS_SOURCE", runId }), undefined);
});

test("a recovered interrupted job can be cleared even when storage writes fail", async () => {
  const h = harness();
  const runId = await begin(h);
  await h.send({ type: "SE_RUN_CHECKPOINT", runId, dataset: dataset() }, slackSender);
  h.state.failSave = true;
  h.tabs.delete(7);
  assert.equal((await h.send({ type: "SE_GET_JOB" })).job.state, "interrupted");
  assert.equal(h.job().state, "running");
  assert.equal((await h.send({ type: "SE_CLEAR_JOB", runId })).ok, true);
  assert.equal((await h.send({ type: "SE_GET_JOB" })).job, null);
});

test("toolbar with no eligible Slack tab only explains where to open the panel", async () => {
  const h = harness();
  h.tabs.get(7).url = "https://example.com/";
  h.tabs.set(10, { id: 10, url: source.url, incognito: true });
  await h.browser.action.onClicked.emit({ id: 99, url: "about:blank" });
  assert.equal(h.tabs.get(7).url, "https://example.com/");
  assert.equal(h.state.created.length, 0);
  assert.equal(h.state.injection.length, 0);
  assert.equal(h.state.saved.slackExportPanelEnabled, undefined);
  assert.equal(h.state.badges.at(-1).text, "!");
  assert.match(h.state.titles.at(-1).title, /Open a Slack channel/);
});

test("an already-enabled panel opens without rewriting activation when storage writes fail", async () => {
  const h = harness({ slackExportPanelEnabled: true });
  h.state.failSave = true;
  await h.browser.action.onClicked.emit(h.tabs.get(7));
  assert.deepEqual(h.state.tabMessages.at(-1).message, { type: "SE_SHOW", focus: true });
  assert.equal(h.state.writes.length, 0);
  assert.equal(h.state.badges.at(-1).text, null);
  assert.equal(h.state.created.length, 0);
});

test("failed activation storage still opens the panel with an accurate persistence warning", async () => {
  for (const storageReadFails of [false, true]) {
    const h = harness();
    h.panels.delete(7);
    if (storageReadFails) h.browser.storage.local.get = async () => { throw new Error("Invented read failure"); };
    else h.state.failSave = true;
    // From another page, an optional saved-job lookup must not prevent finding
    // the existing Slack tab when the storage service is unavailable.
    await h.browser.action.onClicked.emit({ id: 99, url: "about:blank" });
    assert.equal(h.tabs.get(7).active, true);
    assert.equal(h.panels.has(7), true);
    const shown = h.state.tabMessages.at(-1).message;
    assert.equal(shown.type, "SE_SHOW");
    assert.equal(shown.focus, true);
    assert.match(shown.activationWarning, /restoration could not be saved/);
    assert.equal(h.state.saved.slackExportPanelEnabled, undefined);
    assert.equal(h.state.badges.at(-1).text, null);
    assert.equal(h.state.titles.at(-1).title, null);
    assert.equal(h.state.created.length, 0);
  }
});

test("panel downloads use local Blobs; extension pages, private tabs and non-JSON MIME types are refused", async () => {
  const h = harness();
  const msg = { type: "SE_DOWNLOAD", text: '{"invented":true}', filename: "../invented.json", mime: "application/json" };
  assert.equal((await h.send(msg)).ok, true);
  assert.equal(h.state.downloads.length, 1);
  assert.equal(h.state.downloads[0].saveAs, true);
  assert.match(h.state.downloads[0].url, /^blob:/);
  assert.doesNotMatch(h.state.downloads[0].filename, /\//);
  assert.equal((await h.send({ ...msg, mime: "text/html" })).ok, false);
  assert.equal((await h.send({ ...msg, mime: "text/markdown" })).ok, false);
  assert.equal((await h.send({ ...msg, mime: "constructor" })).ok, false);
  assert.equal((await h.send(msg, { ...slackSender, url: "https://example.com/" })).ok, false);
  assert.equal((await h.send(msg, extensionSender)).ok, false);
  assert.equal((await h.send(msg, { ...slackSender, tab: { ...slackSender.tab, incognito: true } })).ok, false);
  assert.equal(h.state.downloads.length, 1);
});

test("a failed auxiliary download lookup keeps the accepted file alive until a terminal event", async () => {
  const h = harness();
  h.browser.downloads.search = async () => { throw new Error("Invented search failure"); };
  const result = await h.send({ type: "SE_DOWNLOAD", text: '{"invented":true}', filename: "invented.json", mime: "application/json" });
  assert.equal(result.ok, true, result.error);
  assert.equal(result.id, 1);
  assert.equal(h.state.downloads.length, 1);
  assert.deepEqual(h.state.revoked, []);
  await h.browser.downloads.onChanged.emit({ id: result.id, state: { current: "in_progress" } });
  assert.deepEqual(h.state.revoked, []);
  await h.browser.downloads.onChanged.emit({ id: result.id, state: { current: "complete" } });
  assert.deepEqual(h.state.revoked, [h.state.downloads[0].url]);
  await h.browser.downloads.onChanged.emit({ id: result.id, state: { current: "complete" } });
  assert.equal(h.state.revoked.length, 1);
});

test("a rejected download creation reports failure and releases its unused Blob", async () => {
  const h = harness();
  h.browser.downloads.download = async value => { h.state.downloads.push(value); throw new Error("Invented creation failure"); };
  const result = await h.send({ type: "SE_DOWNLOAD", text: '{"invented":true}', filename: "invented.json", mime: "application/json" });
  assert.equal(result.ok, false);
  assert.match(result.error, /Invented creation failure/);
  assert.deepEqual(h.state.revoked, [h.state.downloads[0].url]);
});

test("autoload requires explicit activation and reloads quietly without starting another collection", async () => {
  const h = harness();
  h.panels.delete(7);
  const ready = { type: "SE_PAGE_READY", pageId: h.pageIds.get(7) };
  assert.equal((await h.send(ready)).enabled, false);
  assert.equal(h.state.injection.length, 0);
  await h.browser.action.onClicked.emit(h.tabs.get(7));
  assert.equal(h.state.saved.slackExportPanelEnabled, true);
  assert.equal(h.state.injection.filter(call => call.files).length, 1);
  assert.deepEqual(h.state.tabMessages.at(-1).message, { type: "SE_SHOW", focus: true });
  h.panels.delete(7);
  h.pageIds.set(7, "invented-next-document");
  assert.equal((await h.send({ type: "SE_PAGE_READY", pageId: h.pageIds.get(7) })).enabled, true);
  assert.equal(h.state.injection.filter(call => call.files).length, 2);
  assert.deepEqual(h.state.tabMessages.at(-1).message, { type: "SE_SHOW", focus: false });
  assert.equal(h.job(), undefined);
  assert.equal(h.state.created.length, 0);
  assert.ok(h.state.injection.find(call => call.files)?.files.includes("jobs.js"));
});

test("simultaneous autoload and toolbar calls share one injection and preserve explicit focus", async () => {
  const h = harness({ slackExportPanelEnabled: true });
  h.panels.delete(7);
  let release;
  h.state.injectionBarrier = new Promise(resolve => { release = resolve; });
  const auto = h.send({ type: "SE_PAGE_READY", pageId: h.pageIds.get(7) });
  const explicit = h.browser.action.onClicked.emit(h.tabs.get(7));
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(h.state.injection.filter(call => call.files).length, 1);
  release();
  await Promise.all([auto, explicit]);
  assert.ok(h.state.tabMessages.some(({ message }) => message.type === "SE_SHOW" && message.focus === true));
  assert.equal(h.state.injection.filter(call => call.files).length, 1);
  assert.equal(h.state.created.length, 0);
});

test("same-document loading preserves the live run and permits its old-source tail after a channel change", async () => {
  const h = harness({ slackExportPanelEnabled: true });
  const runId = await begin(h);
  await h.send({ type: "SE_RUN_CHECKPOINT", runId, dataset: dataset() });
  // The listener may not yet have assigned BEGIN's returned ID during this
  // same-document loading event; the initial grace must still apply.
  h.state.running = false;
  await h.browser.tabs.onUpdated.emit(7, { status: "loading" });
  await h.browser.tabs.onUpdated.emit(7, { status: "complete" });
  assert.equal(h.job().state, "running");
  h.state.running = true;
  const moved = { ...slackSender, url: "https://app.slack.com/client/TEXAMPLE/COTHER" };
  h.tabs.get(7).url = moved.url;
  await h.browser.tabs.onUpdated.emit(7, { url: moved.url, status: "loading" });
  assert.equal(h.job().state, "running");
  assert.ok(h.state.tabMessages.some(({ message }) => message.type === "SE_CONTEXT_CHANGED"));
  const final = { ...dataset(), status: "partial", stop_reason: "channel_changed" };
  assert.equal((await h.send({ type: "SE_RUN_CHECKPOINT", runId, dataset: final }, moved)).ok, true);
  const workspaceHome = { ...moved, url: "https://app.slack.com/client/TEXAMPLE" };
  assert.equal((await h.send({ type: "SE_RUN_END", runId, dataset: final }, workspaceHome)).ok, true);
  assert.equal(h.job().state, "finished");
  assert.equal(h.job().dataset.source.channel_id, source.channel_id);
  assert.equal(h.job().dataset.stop_reason, "channel_changed");
});

test("a new document interrupts even a recent run; a delayed older READY cannot interrupt its replacement", async () => {
  const h = harness({ slackExportPanelEnabled: true });
  const runId = await begin(h);
  await h.send({ type: "SE_RUN_CHECKPOINT", runId, dataset: dataset() });
  h.panels.delete(7);
  h.pageIds.set(7, "invented-reloaded-document");
  await h.send({ type: "SE_PAGE_READY", pageId: h.pageIds.get(7) });
  assert.equal(h.job().state, "interrupted");
  assert.equal(h.job().dataset.stop_reason, "source_tab_reloaded");
  assert.equal(h.job().dataset.threads.length, 1);
  h.state.running = true;
  const nextId = await begin(h);
  await h.send({ type: "SE_PAGE_READY", pageId: "invented-page-first" });
  assert.equal(h.job().id, nextId);
  assert.equal(h.job().state, "running");
  assert.equal((await h.send({ type: "SE_RUN_CHECKPOINT", runId, dataset: dataset() })).ok, false);
});

test("reload remains interrupted whether pagehide END or the new bootstrap arrives first", async () => {
  for (const endFirst of [true, false]) {
    const h = harness({ slackExportPanelEnabled: true });
    const runId = await begin(h);
    await h.send({ type: "SE_RUN_CHECKPOINT", runId, dataset: dataset() });
    const final = { ...dataset(), status: "partial", stop_reason: "source_tab_reloaded", warnings: ["Invented earlier warning"] };
    final.threads[0].replies.push({ ts: "1796000002.100000", text: "Last reply captured before reload" });
    const unchanged = structuredClone(final);
    if (endFirst) {
      assert.equal((await h.send({ type: "SE_RUN_END", runId, dataset: final })).ok, true);
      assert.equal(h.job().state, "interrupted");
    }
    h.panels.delete(7);
    h.pageIds.set(7, "invented-reload-order-document");
    await h.send({ type: "SE_PAGE_READY", pageId: h.pageIds.get(7) });
    if (!endFirst) assert.equal((await h.send({ type: "SE_RUN_END", runId, dataset: final })).ok, false);
    const recovered = (await h.send({ type: "SE_GET_JOB" })).job;
    assert.equal(recovered.state, "interrupted");
    assert.equal(recovered.dataset.status, "partial");
    assert.equal(recovered.dataset.stop_reason, "source_tab_reloaded");
    assert.match(recovered.error, /reloaded/);
    assert.equal(recovered.dataset.threads[0].replies.length, endFirst ? 2 : 1);
    if (endFirst) assert.ok(recovered.dataset.warnings.includes("Invented earlier warning"));
    assert.deepEqual(final, unchanged);
  }
});

test("autoload retries a document-race injection failure without creating a tab", async () => {
  const h = harness({ slackExportPanelEnabled: true });
  h.panels.delete(7);
  h.state.failInjectionOnce = true;
  const result = await h.send({ type: "SE_PAGE_READY", pageId: h.pageIds.get(7) });
  assert.equal(result.ok, true);
  assert.equal(h.panels.has(7), true);
  assert.equal(h.state.injection.filter(call => call.files).length, 2);
  assert.equal(h.state.created.length, 0);
});

test("missing delay defaults to 500ms and the manifest limits persistent access to desktop Slack", async () => {
  const h = harness();
  const result = await h.send({ type: "SE_RUN_BEGIN", source, options: { count: 3, position: "latest" } });
  assert.equal(result.ok, true);
  assert.equal(h.job().options.delayMs, 500);
  assert.equal(manifest.browser_specific_settings.gecko.id, addonId);
  assert.equal(manifest.version, JSON.parse(fs.readFileSync(path.join(__dirname, "../package.json"), "utf8")).version);
  assert.equal(manifest.browser_specific_settings.gecko_android, undefined);
  assert.equal(manifest.incognito, "not_allowed");
  assert.deepEqual(manifest.host_permissions, ["https://app.slack.com/*"]);
  assert.deepEqual(manifest.content_scripts, [{ matches: ["https://app.slack.com/client/*"], js: ["bootstrap.js"], run_at: "document_idle" }]);
  assert.deepEqual(manifest.web_accessible_resources, [{ resources: ["icons/icon.svg"], matches: ["https://app.slack.com/*"] }]);
});


test("new SPA channel can start without reload when the sender retains the old document URL", async () => {
  const h = harness({ slackExportPanelEnabled: true });
  const movedUrl = "https://app.slack.com/client/TEXAMPLE/CNEWCHANNEL";
  // Chromium/Firefox may retain the original content-script URL even though
  // the tab's real URL changed via History.pushState().
  h.tabs.get(7).url = movedUrl;
  const newSource = { ...source, channel_id: "CNEWCHANNEL", channel_name: "New invented channel", url: movedUrl };
  const route = await h.send({ type: "SE_ROUTE_CHANGED", pageId: h.pageIds.get(7), route: "/client/TEXAMPLE/CNEWCHANNEL" });
  assert.equal(route.ok, true, route.error);
  assert.ok(h.state.tabMessages.some(({message}) => message.type === "SE_CONTEXT_CHANGED"));
  const begin = await h.send({ type: "SE_RUN_BEGIN", source: newSource, options, pageId: h.pageIds.get(7) }, slackSender);
  assert.equal(begin.ok, true, begin.error);
  assert.equal(h.job().source.channel_id, "CNEWCHANNEL");
  assert.equal(h.state.injection.length, 0);
  assert.equal(h.state.created.length, 0);
  const oldSource = await h.send({ type: "SE_RUN_BEGIN", source, options }, slackSender);
  assert.equal(oldSource.ok, false);
});

test("a late SPA route notice from a previous page ID cannot inject or change the current panel", async () => {
  const h = harness({ slackExportPanelEnabled: true });
  h.pageIds.set(7, "invented-current-page");
  const stale = await h.send({ type: "SE_ROUTE_CHANGED", pageId: "invented-page-first", route: "/client/TEXAMPLE/COTHER" });
  assert.equal(stale.ok, true);
  assert.equal(stale.ignored, true);
  assert.equal(h.state.injection.length, 0);
  assert.ok(!h.state.tabMessages.some(({message}) => message.type === "SE_CONTEXT_CHANGED"));
});

test("bootstrap is idempotent, stays isolated, and never starts collection", async () => {
  const calls = [], listeners = [], pageEvents = new Map();
  const browser = { runtime: {
    id: addonId,
    onMessage: { addListener(listener) { listeners.push(listener); } },
    async sendMessage(message) { calls.push(structuredClone(message)); return { ok: true, enabled: false }; },
  } };
  const location = { pathname: "/client/TEXAMPLE/CEXAMPLE" };
  let routeTick;
  const context = vm.createContext({ browser, crypto, location,
    setInterval(callback, delay) { assert.equal(delay, 500); routeTick = callback; },
    window: { addEventListener(name, callback) { pageEvents.set(name, callback); } } });
  vm.runInContext(bootstrapScript, context);
  vm.runInContext(bootstrapScript, context);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].type, "SE_PAGE_READY");
  assert.equal(calls[0].pageId, context.__SlackExportPageId);
  assert.equal(listeners.length, 1);
  assert.equal((await listeners[0]({ type: "SE_PAGE_ID" }, { id: addonId })).pageId, context.__SlackExportPageId);
  assert.equal(listeners[0]({ type: "SE_PAGE_ID" }, { id: "other-extension" }), undefined);
  pageEvents.get("pageshow")({ persisted: true });
  assert.equal(calls.length, 2);
  assert.equal(calls[1].pageId, calls[0].pageId);
  location.pathname = "/client/TEXAMPLE/COTHER";
  routeTick();
  routeTick();
  assert.equal(calls.length, 3);
  assert.equal(calls[2].type, "SE_ROUTE_CHANGED");
  assert.equal(calls[2].route, "/client/TEXAMPLE/COTHER");
  assert.equal(calls[2].pageId, calls[0].pageId);
  assert.equal(pageEvents.has("popstate"), true);
  assert.equal(pageEvents.has("hashchange"), true);
  // Thread query changes do not need an injection or route notification.
  routeTick();
  assert.equal(calls.length, 3);
});

test("toolbar identifies partial exports separately and releases tab overrides after opening", async () => {
  for (const status of ["complete", "partial", "stopped"]) {
    const h = harness();
    const runId = await begin(h);
    assert.equal(h.state.badges.at(-1).text, "…");
    const data = dataset(status);
    if (status === "stopped") data.stop_reason = "user_stopped";
    assert.equal((await h.send({ type: "SE_RUN_END", runId, dataset: data }, slackSender)).ok, true);
    assert.equal(h.state.badges.at(-1).text, status === "complete" ? "✓" : "!");
    assert.match(h.state.titles.at(-1).title, status === "complete" ? /Export ready/i : /Partial export/i);
    await h.browser.action.onClicked.emit(h.tabs.get(7));
    assert.deepEqual(h.state.badges.at(-1), { tabId: 7, text: null });
    assert.deepEqual(h.state.titles.at(-1), { tabId: 7, title: null });
  }
});

test("a replacement that saves zero parents keeps the prior export across worker restarts", async () => {
  for (const result of ["empty", "manual_stop", "reload", "restart"]) {
    let h = harness();
    const original = await begin(h);
    const full = dataset("complete");
    await h.send({ type: "SE_RUN_END", runId: original, dataset: full });
    const next = await begin(h);
    assert.notEqual(next, original);
    const blank = { ...dataset(), threads: [] };
    await h.send({ type: "SE_RUN_CHECKPOINT", runId: next, dataset: blank });
    const live = (await h.send({ type: "SE_GET_JOB" })).job;
    assert.equal(live.id, next);
    assert.equal(live.previous, undefined);
    assert.equal(live.dataset.threads.length, 0);
    h = harness(h.state.saved);
    if (result === "reload") await h.browser.tabs.onRemoved.emit(7);
    else if (result === "restart") await h.browser.runtime.onStartup.emit();
    else {
      const stopped = result === "manual_stop";
      const response = await h.send({ type: "SE_RUN_END", runId: next, dataset: {
        ...blank, status: stopped ? "stopped" : "error", stop_reason: stopped ? "user_stopped" : "collection_error"
      } });
      assert.equal(response.recoveredJob.id, original);
    }
    assert.equal(h.job().id, original);
    assert.equal(h.job().restored, true);
    assert.equal(h.job().previous, undefined);
    assert.deepEqual(h.job().dataset, full);
    assert.equal((await h.send({ type: "SE_RUN_END", runId: next, dataset: blank })).ok, false);
    assert.equal((await h.send({ type: "SE_CLEAR_JOB", runId: original })).ok, true);
    assert.equal(h.job(), undefined);
  }
});

test("the first captured parent drops the fallback and a late empty result keeps that parent", async () => {
  const h = harness();
  const a = await begin(h);
  await h.send({ type: "SE_RUN_END", runId: a, dataset: dataset("complete") });
  const b = await begin(h);
  const partial = dataset("partial");
  partial.threads[0].parent.text = "Different synthetic parent";
  await h.send({ type: "SE_RUN_CHECKPOINT", runId: b, dataset: partial });
  assert.equal(h.job().previous, undefined);
  const blank = { ...dataset(), threads: [], status: "error", stop_reason: "collection_error" };
  await h.send({ type: "SE_RUN_CHECKPOINT", runId: b, dataset: blank });
  assert.deepEqual(h.job().dataset.threads, partial.threads);
  const result = await h.send({ type: "SE_RUN_END", runId: b, dataset: blank });
  assert.equal(result.recoveredJob.id, b);
  assert.equal(h.job().dataset.status, "partial");
  assert.deepEqual(h.job().dataset.threads, partial.threads);
  assert.match(h.job().dataset.warnings.join(" "), /checkpoint/i);
});

test("a stale panel cannot silently replace a result just saved by another tab", async () => {
  const h = harness();
  const current = await begin(h);
  await h.send({ type: "SE_RUN_END", runId: current, dataset: dataset("complete") });
  for (const expectedId of [null, "other-synthetic-job"]) {
    const result = await h.send({ type: "SE_RUN_BEGIN", source, options, expectedId });
    assert.equal(result.ok, false);
    assert.match(result.error, /another tab/i);
    assert.equal(h.job().id, current);
  }
  assert.equal((await h.send({ type: "SE_RUN_BEGIN", source, options, expectedId: current })).ok, true);
});

const fakeDownload = receipt => ({
  type: "SE_DOWNLOAD", text: '{"sample":1}', filename: "synthetic.json", mime: "application/json", receipt
});

test("the folder shortcut only reveals the completed export for its own tab and receipt", async () => {
  const h = harness();
  const receipt = "synthetic-file-receipt";
  const received = await h.send(fakeDownload(receipt));
  assert.equal(received.state, "complete");
  assert.equal(received.canShow, true);
  assert.equal(h.state.tabMessages.at(-1).message.type, "SE_DOWNLOAD_STATE");
  assert.doesNotMatch(JSON.stringify(h.state.receipts), /sample|synthetic.json|blob:/);
  const show = { type: "SE_SHOW_DOWNLOAD", receipt, id: 345 };
  assert.equal((await h.send({ ...show, receipt: "invented-other-token" })).ok, false);
  assert.equal((await h.send(show, { ...slackSender, tab: { ...slackSender.tab, id: 29 } })).ok, false);
  assert.equal((await h.send(show, extensionSender)).ok, false);
  assert.equal((await h.send(show)).ok, true);
  assert.deepEqual(h.state.shown, [received.id]);
  await h.browser.tabs.onRemoved.emit(7);
  assert.equal((await h.send(show)).ok, false);
  assert.deepEqual(h.state.receipts, {});
});

test("an interrupted download releases its Blob without presenting the folder action", async () => {
  const h = harness();
  h.browser.downloads.search = async () => [{ state: "in_progress" }];
  const receipt = "synthetic-pending-file";
  const started = await h.send(fakeDownload(receipt));
  assert.equal(started.state, "in_progress");
  assert.equal(started.canShow, false);
  assert.equal(h.state.revoked.length, 0);
  await h.browser.downloads.onChanged.emit({ id: started.id, state: { current: "interrupted" } });
  assert.equal(h.state.tabMessages.at(-1).message.state, "interrupted");
  assert.equal(h.state.tabMessages.at(-1).message.canShow, false);
  assert.equal((await h.send({ type: "SE_SHOW_DOWNLOAD", receipt })).ok, false);
  assert.equal(h.state.revoked.length, 1);
});

test("a late partial download cannot replace the newer confirmed folder shortcut", async () => {
  const h = harness();
  h.browser.downloads.search = async () => [{ state: "in_progress" }];
  const a = await h.send(fakeDownload("synthetic-earlier"));
  const b = await h.send(fakeDownload("synthetic-recent"));
  await h.browser.downloads.onChanged.emit({ id: b.id, state: { current: "complete" } });
  await h.browser.downloads.onChanged.emit({ id: a.id, state: { current: "complete" } });
  assert.equal(h.state.revoked.length, 2);
  assert.equal((await h.send({ type: "SE_SHOW_DOWNLOAD", receipt: "synthetic-recent" })).ok, true);
  assert.deepEqual(h.state.shown, [b.id]);
});

test("folder unavailability never changes the outcome of the accepted download", async () => {
  const h = harness();
  h.browser.storage.session.set = async () => { throw new Error("Synthetic quota"); };
  const result = await h.send(fakeDownload("synthetic-no-ticket"));
  assert.equal(result.ok, true);
  assert.equal(result.state, "complete");
  assert.equal(result.canShow, false);
  assert.equal(h.state.revoked.length, 1);
  assert.equal(h.state.downloads.length, 1);
});
