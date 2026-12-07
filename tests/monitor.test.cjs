"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { test } = require("node:test");

const extension = path.join(__dirname, "../extension");
const markup = fs.readFileSync(path.join(extension, "monitor.html"), "utf8");
const monitorScript = fs.readFileSync(path.join(extension, "monitor.js"), "utf8");
const formatScript = fs.readFileSync(path.join(extension, "export.js"), "utf8");
const clone = value => structuredClone(value);
const flush = () => new Promise(resolve => setImmediate(resolve));

function deferred() {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

function emitter() {
  const listeners = new Map();
  return {
    addEventListener(type, callback) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(callback);
    },
    emit(type, ...args) { return (listeners.get(type) || []).map(callback => callback(...args)); },
  };
}

function makeJob(state = "running", id = "invented-run-a") {
  const complete = state === "finished";
  const source = { workspace_id: "TEXAMPLE", channel_id: "CEXAMPLE", channel_name: "Invented channel", url: "https://app.slack.com/client/TEXAMPLE/CEXAMPLE" };
  return {
    id, tabId: 7, source, state,
    options: { count: 3, position: "latest", mode: "threads", delayMs: 900 },
    progress: { collected: 1, replies: 1, requested: 3, detail: "Reading replies for message 1 of 3 (1/1)…" },
    updatedAt: "2026-12-07T12:00:00.000Z",
    dataset: {
      schema_version: "1.0", exported_at: "2026-12-07T12:00:00.000Z", source,
      selection: { requested_count: 3, position: "latest", mode: "threads" },
      status: complete ? "complete" : "partial",
      stop_reason: complete ? "requested_count_collected" : "in_progress", warnings: [],
      threads: [{
        parent: { id: "1796000000.123456", ts: "1796000000.123456", text: "Invented parent — Olá!" },
        replies: [{ id: "1796000001.000001", ts: "1796000001.000001", text: "Invented reply\n$1 is literal." }],
        expected_replies: 1, completeness: "complete", warnings: [],
      }],
    },
  };
}

// A small DOM boundary plus a controllable clock keeps background-tab and
// response-ordering tests deterministic. Export formatting is the real module.
// Layout, keyboard navigation and native Firefox APIs have separate UI tests.
function harness(initial, { hidden = false } = {}) {
  const document = Object.assign(emitter(), {
    hidden, documentElement: { lang: "en" }, activeElement: null, title: "",
    hasFocus() { return !this.hidden; },
  });
  const window = emitter();
  const nodes = new Map();
  for (const match of markup.matchAll(/<[a-z][\w:-]*\b([^>]*\bid="([^"]+)"[^>]*)>/gi)) {
    const [, attributes, id] = match;
    const node = Object.assign(emitter(), {
      id, textContent: "", hidden: /(?:^|\s)hidden(?:\s|$)/.test(attributes),
      dataset: {}, attributes: new Map(), disabled: false, parent: null,
      setAttribute(name, value) { this.attributes.set(name, String(value)); },
      getAttribute(name) { return this.attributes.get(name) ?? null; },
      focus() { document.activeElement = this; },
      closest(selector) {
        assert.equal(selector, "[hidden]");
        for (let node = this; node; node = node.parent) if (node.hidden) return node;
        return null;
      },
    });
    Object.defineProperty(node, "innerHTML", { set() { throw new Error("Monitor must render stored data as text."); } });
    nodes.set(id, node);
  }
  for (const [child, parent] of [["json", "downloads"], ["stop", "actions"], ["focus-source", "actions"]]) {
    nodes.get(child).parent = nodes.get(parent);
  }
  document.getElementById = id => nodes.get(id) || null;

  let now = 0, timerId = 0;
  const timers = new Map();
  const state = { saved: clone(initial), calls: [], receivedJobs: [], handlers: {}, counts: 0, enrich: 0, serializations: 0 };
  const storageListeners = [];
  const browser = {
    runtime: {
      async sendMessage(message) {
        const input = clone(message);
        state.calls.push(input);
        if (state.handlers[input.type]) return state.handlers[input.type](input);
        if (input.type === "SE_GET_JOB") {
          const job = clone(state.saved);
          state.receivedJobs.push(job);
          return { ok: true, job };
        }
        if (input.type === "SE_CLEAR_JOB") { state.saved = null; return { ok: true }; }
        return { ok: true };
      },
    },
    storage: { onChanged: { addListener(listener) { storageListeners.push(listener); } } },
  };
  const context = vm.createContext({
    document, window, browser, URL, console,
    setTimeout(callback, delay = 0) {
      const id = ++timerId;
      timers.set(id, { due: now + Number(delay), callback });
      return id;
    },
    clearTimeout(id) { timers.delete(id); },
  });
  vm.runInContext(formatScript, context, { filename: "export.js" });
  const realFormat = context.SlackExportFormat;
  context.SlackExportFormat = {
    ...realFormat,
    counts(...args) { state.counts++; return realFormat.counts(...args); },
    enrich(...args) { state.enrich++; return realFormat.enrich(...args); },
    toJSON(...args) { state.serializations++; return realFormat.toJSON(...args); },
  };
  vm.runInContext(monitorScript, context, { filename: "monitor.js" });

  return {
    state, document, node: id => nodes.get(id), flush,
    calls: type => state.calls.filter(call => call.type === type),
    click(id) { const node = nodes.get(id); node.focus(); node.emit("click"); },
    storage(next = state.saved) {
      state.saved = clone(next);
      for (const listener of storageListeners) listener({ slackExportJob: { newValue: clone(next) } }, "local");
    },
    visibility(value) { document.hidden = value; document.emit("visibilitychange"); },
    page(type) { window.emit(type); },
    async advance(ms) {
      await flush();
      const target = now + ms;
      let turns = 0;
      while (true) {
        const next = [...timers].filter(([, timer]) => timer.due <= target).sort((a, b) => a[1].due - b[1].due || a[0] - b[0])[0];
        if (!next) break;
        assert.ok(++turns < 1000, "The monitor scheduled an unbounded immediate refresh loop.");
        timers.delete(next[0]);
        now = next[1].due;
        next[1].callback();
        await flush();
      }
      now = target;
      await flush();
    },
  };
}

test("unchanged polling and action renders reuse counts without enriching messages", async () => {
  const h = harness(makeJob());
  await h.flush();
  assert.equal(h.node("error").textContent, "");
  assert.equal(h.node("summary").textContent, "1 / 3 threads · 1 reply");
  assert.equal(h.state.counts, 1);
  await h.advance(4000);
  assert.equal(h.calls("SE_GET_JOB").length, 3);
  assert.equal(h.state.counts, 1, "Cloned but unchanged responses must reuse the summary.");
  assert.equal(h.state.enrich, 0, "Rendering must not sort or map the message bodies.");

  const opening = deferred();
  h.state.handlers.SE_FOCUS_SOURCE = () => opening.promise;
  h.click("focus-source");
  assert.equal(h.node("focus-source").textContent, "Opening Slack tab…");
  assert.equal(h.node("focus-source").getAttribute("aria-disabled"), "true");
  assert.equal(h.document.activeElement, h.node("focus-source"));
  h.click("focus-source");
  assert.equal(h.calls("SE_FOCUS_SOURCE").length, 1);
  opening.resolve({ ok: true });
  await h.flush();
  assert.equal(h.node("focus-source").textContent, "Open Slack tab");
  assert.equal(h.state.counts, 1);
  assert.equal(h.state.enrich, 0);
});

test("finished and empty monitors sleep; storage and visibility wake new collections", async () => {
  const h = harness(makeJob("finished"));
  await h.advance(8000);
  assert.equal(h.calls("SE_GET_JOB").length, 1);
  h.storage(makeJob("running", "invented-run-b"));
  await h.advance(0);
  assert.equal(h.node("monitor").dataset.state, "running");
  assert.equal(h.calls("SE_GET_JOB").length, 2);
  h.visibility(true);
  h.storage(makeJob("running", "invented-run-c"));
  await h.advance(8000);
  assert.equal(h.calls("SE_GET_JOB").length, 2, "Hidden monitors must not poll or fetch on storage events.");
  h.visibility(false);
  await h.flush();
  assert.equal(h.calls("SE_GET_JOB").length, 3);
  assert.equal(h.node("monitor").dataset.state, "running");
  h.storage(null);
  await h.advance(8000);
  assert.equal(h.node("monitor").dataset.state, "empty");
  assert.equal(h.calls("SE_GET_JOB").length, 4);

  const hidden = harness(makeJob(), { hidden: true });
  await hidden.advance(8000);
  assert.equal(hidden.calls("SE_GET_JOB").length, 0);
  hidden.visibility(false);
  await hidden.flush();
  assert.equal(hidden.calls("SE_GET_JOB").length, 1);
});

test("same-millisecond storage writes and changed response counts invalidate the summary", async () => {
  const h = harness(makeJob());
  await h.flush();
  const changed = clone(h.state.saved);
  changed.dataset.threads[0].replies.push({ ts: "1796000002.000001", text: "Another invented reply" });
  h.storage(changed); // Keep updatedAt and progress unchanged on purpose.
  await h.advance(0);
  assert.equal(h.node("summary").textContent, "1 / 3 threads · 2 replies");
  assert.equal(h.state.counts, 2);
  h.state.saved.dataset.threads.push(clone(changed.dataset.threads[0]));
  await h.advance(2000); // A response may arrive before its storage event.
  assert.equal(h.node("summary").textContent, "2 / 3 threads · 4 replies");
  assert.equal(h.state.counts, 3);
});

test("storage updates serialize refreshes and discard older success and error responses", async () => {
  const h = harness(makeJob("finished"));
  await h.flush();
  const stale = deferred();
  h.state.handlers.SE_GET_JOB = () => stale.promise;
  h.visibility(false);
  const newest = makeJob("running", "invented-run-new");
  h.storage(newest);
  h.storage(newest);
  assert.equal(h.calls("SE_GET_JOB").length, 2, "Only one request may be in flight.");
  delete h.state.handlers.SE_GET_JOB;
  stale.resolve({ ok: true, job: makeJob("finished", "invented-stale") });
  await h.advance(0);
  assert.equal(h.calls("SE_GET_JOB").length, 3);
  assert.equal(h.node("monitor").dataset.state, "running");
  assert.equal(h.node("error").textContent, "");

  const staleError = deferred();
  h.state.handlers.SE_GET_JOB = () => staleError.promise;
  h.visibility(false);
  h.storage(makeJob("finished", "invented-run-new"));
  delete h.state.handlers.SE_GET_JOB;
  staleError.reject(new Error("Old request lost its connection"));
  await h.advance(0);
  assert.equal(h.node("monitor").dataset.state, "finished");
  assert.equal(h.node("error").textContent, "");
  await h.advance(6000);
  assert.equal(h.calls("SE_GET_JOB").length, 5);
});

test("Clear preserves focus while busy and cannot resurrect an older GET or erase a newer run", async () => {
  const original = makeJob("finished");
  const h = harness(original);
  await h.flush();
  const oldRead = deferred(), clearing = deferred();
  h.state.handlers.SE_GET_JOB = () => oldRead.promise;
  h.state.handlers.SE_CLEAR_JOB = () => clearing.promise;
  h.visibility(false);
  h.click("clear");
  h.click("clear");
  assert.equal(h.calls("SE_CLEAR_JOB").length, 1);
  assert.equal(h.calls("SE_CLEAR_JOB")[0].runId, original.id);
  assert.equal(h.node("clear").textContent, "Clearing saved export…");
  assert.equal(h.document.activeElement, h.node("clear"));
  h.storage(makeJob("running", "invented-run-after-clear"));
  clearing.resolve({ ok: true });
  await h.flush();
  assert.equal(h.node("downloads").hidden, true);
  assert.equal(h.document.activeElement, h.node("title"));
  delete h.state.handlers.SE_GET_JOB;
  oldRead.resolve({ ok: true, job: original });
  await h.advance(0);
  assert.equal(h.node("monitor").dataset.state, "running");
  h.click("stop");
  assert.equal(h.calls("SE_STOP")[0].runId, "invented-run-after-clear");
});

test("read failures preserve the last download and retry only while visible", async () => {
  const h = harness(makeJob("finished"));
  await h.flush();
  h.state.handlers.SE_GET_JOB = () => { throw new Error("Temporary storage read failure"); };
  h.visibility(false);
  await h.flush();
  assert.match(h.node("error").textContent, /Temporary storage read failure/);
  assert.equal(h.node("downloads").hidden, false);
  const before = h.calls("SE_GET_JOB").length;
  await h.advance(2000);
  assert.equal(h.calls("SE_GET_JOB").length, before + 1);
  h.visibility(true);
  await h.advance(6000);
  assert.equal(h.calls("SE_GET_JOB").length, before + 1);
  delete h.state.handlers.SE_GET_JOB;
  h.visibility(false);
  await h.flush();
  assert.equal(h.node("error").textContent, "");
  assert.equal(h.node("downloads").hidden, false);
  await h.advance(6000);
  assert.equal(h.calls("SE_GET_JOB").length, before + 2);
});

test("retryable save failures keep reconciling final snapshots until storage recovers", async () => {
  const h = harness(makeJob("finished"));
  await h.flush();
  const interrupted = makeJob("interrupted");
  interrupted.dataset.stop_reason = "source_tab_closed";
  interrupted.error = "Invented transient save failure";
  h.state.handlers.SE_GET_JOB = () => ({ ok: true, job: clone(h.state.saved), retryable: true });
  h.storage(interrupted);
  await h.advance(0);
  assert.equal(h.node("monitor").dataset.state, "interrupted");
  assert.match(h.node("error").textContent, /transient save failure/);
  assert.equal(h.node("downloads").hidden, false);
  const before = h.calls("SE_GET_JOB").length;
  await h.advance(2000);
  assert.equal(h.calls("SE_GET_JOB").length, before + 1);
  h.visibility(true);
  await h.advance(6000);
  assert.equal(h.calls("SE_GET_JOB").length, before + 1);
  delete h.state.handlers.SE_GET_JOB; // An absent marker also means no retry.
  delete h.state.saved.error;
  h.visibility(false);
  await h.flush();
  assert.equal(h.node("error").textContent, "");
  assert.equal(h.node("downloads").hidden, false);
  await h.advance(6000);
  assert.equal(h.calls("SE_GET_JOB").length, before + 2);
});

test("downloads pin the clicked snapshot, preserve raw text, and show immediate busy feedback", async () => {
  const job = makeJob();
  const literal = '<img src=x onerror="alert(1)"> & $1 <script>untrusted()</script>';
  job.source.channel_name = literal;
  job.progress.detail = literal;
  job.dataset.warnings = [literal];
  job.dataset.threads[0].parent.text = literal + "\nA second line.";
  const h = harness(job);
  await h.flush();
  const original = clone(h.state.receivedJobs[0]);
  assert.equal(h.node("source").textContent, literal);
  assert.equal(h.node("detail").textContent, literal);
  assert.equal(h.node("warning").textContent, literal);
  const saving = deferred();
  h.state.handlers.SE_DOWNLOAD = () => saving.promise;
  h.click("json");
  assert.equal(h.node("json").textContent, "Preparing download…");
  assert.equal(h.node("json").getAttribute("aria-busy"), "true");
  assert.equal(h.document.activeElement, h.node("json"));
  h.click("json");
  h.storage(makeJob("finished", "invented-next-run"));
  await h.advance(0);
  assert.equal(h.calls("SE_DOWNLOAD").length, 1);
  const request = h.calls("SE_DOWNLOAD")[0];
  assert.equal(request.mime, "application/json");
  assert.match(request.filename, /^[A-Za-z0-9._-]+\.json$/);
  const data = JSON.parse(request.text);
  assert.equal(data.status, "partial");
  assert.equal(data.stop_reason, "in_progress");
  assert.equal(data.threads[0].parent.text, original.dataset.threads[0].parent.text);
  assert.equal(data.threads[0].replies[0].ts, "1796000001.000001");
  assert.ok(data.warnings.some(text => text.includes("still running")));
  assert.deepEqual(h.state.receivedJobs[0], original, "Snapshot annotations must not mutate the received dataset.");
  saving.resolve({ ok: true });
  await h.flush();
  assert.equal(h.node("json").textContent, "Download export");
  assert.equal(h.node("status").textContent, "Ready to save.", "Old action notices must not describe the new job.");
  assert.equal(h.state.serializations, 1);
  assert.equal(h.state.enrich, 0);
});

test("Stop is scoped to its run, retains partial data, and hands focus to the available download", async () => {
  const h = harness(makeJob());
  await h.flush();
  const stopping = deferred();
  h.state.handlers.SE_STOP = () => stopping.promise;
  h.click("stop");
  h.click("stop");
  assert.equal(h.calls("SE_STOP").length, 1);
  assert.equal(h.calls("SE_STOP")[0].runId, "invented-run-a");
  assert.equal(h.node("stop").textContent, "Stopping…");
  assert.equal(h.document.activeElement, h.node("stop"));
  const stopped = makeJob("finished");
  stopped.dataset.status = "stopped";
  stopped.dataset.stop_reason = "user_stopped";
  h.storage(stopped);
  stopping.resolve({ ok: true });
  await h.advance(0);
  assert.equal(h.node("status").textContent, "Stopped. Captured messages are ready.");
  assert.equal(h.node("json").textContent, "Download partial export");
  assert.equal(h.node("downloads").hidden, false);
  assert.equal(h.node("detail").hidden, true);
  assert.equal(h.document.activeElement, h.node("json"));
  const requests = h.calls("SE_GET_JOB").length;
  await h.advance(6000);
  assert.equal(h.calls("SE_GET_JOB").length, requests);
});

test("source, download, clear and malformed-snapshot failures remain visible without losing valid data", async () => {
  const h = harness(makeJob("finished"));
  await h.flush();
  h.state.handlers.SE_FOCUS_SOURCE = () => ({ ok: false, error: "Invented missing tab" });
  h.click("focus-source");
  await h.flush();
  assert.match(h.node("error").textContent, /Invented missing tab/);
  assert.equal(h.node("focus-source").getAttribute("aria-disabled"), "false");
  h.state.handlers.SE_DOWNLOAD = () => ({ ok: false, error: "Invented chooser failure" });
  h.click("json");
  await h.advance(0);
  assert.match(h.node("error").textContent, /Invented chooser failure/);
  assert.equal(h.node("downloads").hidden, false);
  h.state.handlers.SE_CLEAR_JOB = () => ({ ok: false, error: "Invented storage failure" });
  h.click("clear");
  await h.flush();
  assert.match(h.node("error").textContent, /Invented storage failure/);
  assert.equal(h.node("downloads").hidden, false);
  assert.equal(h.node("clear").textContent, "Clear saved export");
  const malformed = makeJob("finished", "invented-invalid");
  malformed.dataset.threads = null;
  h.storage(malformed);
  await h.advance(0);
  assert.match(h.node("error").textContent, /saved snapshot could not be read/);
  assert.equal(h.node("downloads").hidden, true);
  h.storage(makeJob("finished", "invented-valid"));
  await h.advance(0);
  assert.equal(h.node("error").textContent, "");
  assert.equal(h.node("downloads").hidden, false);
});
