"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const crypto = require("node:crypto");
const { test } = require("node:test");

const script = fs.readFileSync(path.join(__dirname, "../extension/background.js"), "utf8");
const addonId = "slack-thread-exporter@yogi.local";
const monitorURL = "moz-extension://example-exporter/monitor.html";
const source = { workspace_id: "TEXAMPLE", channel_id: "CEXAMPLE", channel_name: "Invented channel", url: "https://app.slack.com/client/TEXAMPLE/CEXAMPLE" };
const slackSender = { id: addonId, frameId: 0, url: source.url, tab: { id: 7, windowId: 1, url: source.url } };
const monitorSender = { id: addonId, frameId: 0, url: monitorURL, tab: { id: 8, windowId: 1, url: monitorURL } };
const options = { count: 3, position: "latest", mode: "threads", delayMs: 900 };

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
  const state = { saved, failSave: false, running: true, tabMessages: [], downloads: [], badges: [], injection: [] };
  const browser = {
    runtime: { id: addonId, getURL: name => "moz-extension://example-exporter/" + name, onMessage: event(), onStartup: event(), onInstalled: event() },
    storage: { local: {
      async get(key) { return structuredClone({ [key]: state.saved[key] }); },
      async set(value) { if (state.failSave) throw new Error("Quota"); Object.assign(state.saved, structuredClone(value)); },
      async remove(key) { delete state.saved[key]; }
    } },
    action: { onClicked: event(), async setBadgeText(value) { state.badges.push(value); }, async setTitle() {} },
    tabs: {
      onRemoved: event(), onUpdated: event(),
      async get(id) { if (!tabs.has(id)) throw new Error("No tab"); return structuredClone(tabs.get(id)); },
      async query() { return structuredClone([...tabs.values()]); },
      async update(id, value) { if (!tabs.has(id)) throw new Error("No tab"); Object.assign(tabs.get(id), value); return tabs.get(id); },
      async create(value) { const tab = { ...value, id: Math.max(7, ...tabs.keys()) + 1, windowId: 1 }; tabs.set(tab.id, tab); return tab; },
      async sendMessage(id, message) {
        state.tabMessages.push({ id, message });
        if (!tabs.has(id)) throw new Error("No tab");
        if (message.type === "SE_RUN_STATUS") return { ok: true, runId: message.runId, running: state.running };
        if (message.type === "SE_STOP_RUN") { state.running = false; return { ok: true }; }
        if (message.type === "SE_SHOW") throw new Error("Not injected");
      }
    },
    windows: { async update() {} },
    scripting: { async executeScript(input) { state.injection.push(input); return [{}]; } },
    downloads: {
      onChanged: event(),
      async download(value) { state.downloads.push(value); return state.downloads.length; },
      async search() { return [{ state: "complete" }]; }
    }
  };
  vm.runInNewContext(script, { browser, crypto, URL, Blob, console, Date, Map, Set }, { filename: "background.js" });
  const send = (message, sender = monitorSender) => browser.runtime.onMessage.listeners[0](structuredClone(message), structuredClone(sender));
  return { state, browser, tabs, send, job: () => structuredClone(state.saved.slackExportJob) };
}

async function begin(h) {
  const result = await h.send({ type: "SE_RUN_BEGIN", source, options }, slackSender);
  assert.equal(result.ok, true, result.error);
  return result.runId;
}

test("rejects untrusted pages, wrong frames and source-channel mismatches before storing messages", async () => {
  const h = harness();
  for (const sender of [
    { ...slackSender, id: "another-extension" },
    { ...slackSender, frameId: 3 },
    { ...slackSender, url: "https://example.com/" },
    { ...monitorSender, url: "moz-extension://other/monitor.html" }
  ]) {
    assert.equal((await h.send({ type: "SE_RUN_BEGIN", source, options }, sender)).ok, false);
    assert.equal((await h.send({ type: "SE_GET_JOB" }, sender)).ok, false);
  }
  assert.equal((await h.send({ type: "SE_RUN_BEGIN", source: { ...source, channel_id: "COTHER" }, options }, slackSender)).ok, false);
  assert.equal(h.job(), undefined);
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
  for (const type of ["SE_STOP", "SE_CLEAR_JOB", "SE_FOCUS_SOURCE"]) {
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
    if (reason === "source_tab_reloaded") await h.browser.tabs.onUpdated.emit(7, { status: "loading" });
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

test("lost content listener is detected when reopening progress", async () => {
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

test("toolbar opens one monitor outside Slack, and clear removes the persisted export", async () => {
  const h = harness();
  const runId = await begin(h);
  await h.send({ type: "SE_RUN_END", runId, dataset: dataset("complete") }, slackSender);
  await Promise.all([h.send({ type: "SE_OPEN_MONITOR" }), h.send({ type: "SE_OPEN_MONITOR" })]);
  await h.browser.action.onClicked.emit({ id: 99, url: "about:blank" });
  await h.browser.action.onClicked.emit({ id: 99, url: "about:blank" });
  assert.equal([...h.tabs.values()].filter(tab => tab.url === monitorURL).length, 1);
  assert.equal(h.state.injection.length, 0);
  assert.equal((await h.send({ type: "SE_CLEAR_JOB", runId })).ok, true);
  assert.equal((await h.send({ type: "SE_GET_JOB" })).job, null);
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

test("Open Slack opens the original channel when the old tab navigated elsewhere", async () => {
  const h = harness();
  const runId = await begin(h);
  await h.send({ type: "SE_RUN_END", runId, dataset: dataset("complete") }, slackSender);
  h.tabs.get(7).url = "https://example.com/";
  assert.equal((await h.send({ type: "SE_FOCUS_SOURCE", runId })).ok, true);
  assert.equal(h.tabs.get(7).url, "https://example.com/");
  assert.equal([...h.tabs.values()].filter(tab => tab.url === source.url && tab.active).length, 1);
});

test("monitor downloads use the same local Blob flow; untrusted senders and MIME types are refused", async () => {
  const h = harness();
  const msg = { type: "SE_DOWNLOAD", text: '{"invented":true}', filename: "../invented.json", mime: "application/json" };
  assert.equal((await h.send(msg)).ok, true);
  assert.equal(h.state.downloads.length, 1);
  assert.equal(h.state.downloads[0].saveAs, true);
  assert.match(h.state.downloads[0].url, /^blob:/);
  assert.doesNotMatch(h.state.downloads[0].filename, /\//);
  assert.equal((await h.send({ ...msg, mime: "text/html" })).ok, false);
  assert.equal((await h.send({ ...msg, mime: "text/markdown" })).ok, false);
  assert.equal((await h.send(msg, { ...slackSender, url: "https://example.com/" })).ok, false);
  assert.equal(h.state.downloads.length, 1);
});
