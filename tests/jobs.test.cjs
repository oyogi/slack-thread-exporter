'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');
const source = fs.readFileSync(path.join(__dirname, '../extension/jobs.js'), 'utf8');
const flush = async () => { for (let step = 0; step < 6; step++) await Promise.resolve(); };
const deferred = () => { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; };
const job = (state = 'running', id = 'synthetic-run') => ({ id, state, dataset: { threads: [] } });

function harness() {
  let clock = 0, serial = 0;
  const timers = new Map();
  const state = { visible: true, requests: 0, active: 0, maxActive: 0, response: { ok: true, job: job() }, received: [], errors: [], handler: null };
  const context = vm.createContext({
    document: { hidden: false },
    setTimeout(fn, delay) { const id = ++serial; timers.set(id, { fn, at: clock + (delay || 0) }); return id; },
    clearTimeout(id) { timers.delete(id); },
  });
  vm.runInContext(source, context, { filename: 'jobs.js' });
  const watcher = context.SlackExportJobs.watch({
    visible: () => state.visible,
    request: async () => {
      state.requests++; state.active++; state.maxActive = Math.max(state.maxActive, state.active);
      try { return state.handler ? await state.handler() : structuredClone(state.response); }
      finally { state.active--; }
    },
    onChange: (value, response) => state.received.push({ job: value, response }),
    onError: error => state.errors.push(error.message),
  });
  async function advance(ms) {
    const end = clock + ms;
    await flush();
    for (let step = 0; step < 100; step++) {
      const next = [...timers.entries()].filter(([, timer]) => timer.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
      if (!next) break;
      timers.delete(next[0]); clock = next[1].at; next[1].fn(); await flush();
      if (step === 99) throw new Error('Timer loop did not settle.');
    }
    clock = end; await flush();
  }
  return { state, watcher, helper: context.SlackExportJobs, timers, advance, flush };
}

test('the saved-job watcher polls active runs, pauses hidden tabs, and stops on a final result', async () => {
  const h = harness();
  await h.watcher.refresh();
  assert.equal(h.state.requests, 1);
  await h.advance(4000);
  assert.equal(h.state.requests, 3);
  h.state.visible = false;
  await h.watcher.visibilityChanged();
  await h.advance(6000);
  assert.equal(h.state.requests, 3);
  h.state.response.job = job('finished');
  h.state.visible = true;
  await h.watcher.visibilityChanged();
  assert.equal(h.state.received.at(-1).job.state, 'finished');
  await h.advance(6000);
  assert.equal(h.state.requests, 4);
});

test('invalidations coalesce behind one request and discard stale data before notifying the panel', async () => {
  const h = harness();
  const pending = deferred();
  h.state.handler = () => pending.promise;
  const reading = h.watcher.refresh();
  await h.flush();
  for (let index = 0; index < 25; index++) h.watcher.invalidate();
  await h.advance(0);
  assert.equal(h.state.requests, 1);
  h.state.handler = () => ({ ok: true, job: job('finished', 'new-job') });
  pending.resolve({ ok: true, job: job('finished', 'old-job') });
  await reading;
  await h.advance(0);
  assert.equal(h.state.maxActive, 1);
  assert.equal(h.state.requests, 2);
  assert.deepEqual(h.state.received.map(value => value.job.id), ['new-job']);
});

test('pausing for BEGIN or Clear prevents a delayed read from resurrecting the previous export', async () => {
  const h = harness();
  const pending = deferred();
  h.state.handler = () => pending.promise;
  const reading = h.watcher.refresh();
  await h.flush();
  h.watcher.pause();
  h.watcher.invalidate();
  pending.resolve({ ok: true, job: job('finished', 'deleted-job') });
  await reading;
  await h.advance(6000);
  assert.equal(h.state.received.length, 0);
  assert.equal(h.state.requests, 1);
  h.state.handler = () => ({ ok: true, job: null });
  await h.watcher.resume();
  assert.equal(h.state.received.at(-1).job, null);
  assert.equal(h.state.requests, 2);
});

test('resume also handles a read that was still in flight when collection finished', async () => {
  const h = harness();
  const pending = deferred();
  h.state.handler = () => pending.promise;
  const reading = h.watcher.refresh();
  await h.flush();
  h.watcher.pause();
  h.watcher.resume();
  h.state.handler = () => ({ ok: true, job: job('finished', 'latest-result') });
  pending.resolve({ ok: true, job: job('running', 'stale-result') });
  await reading;
  await h.advance(0);
  assert.deepEqual(h.state.received.map(value => value.job.id), ['latest-result']);
});

test('read errors retry and recover without discarding the last successfully received job', async () => {
  const h = harness();
  await h.watcher.refresh();
  h.state.handler = () => { throw new Error('Synthetic storage unavailable'); };
  await h.advance(2000);
  assert.deepEqual(h.state.errors, ['Synthetic storage unavailable']);
  assert.equal(h.state.received.at(-1).job.id, 'synthetic-run');
  h.state.handler = () => ({ ok: true, job: job('finished') });
  await h.advance(2000);
  assert.equal(h.state.received.at(-1).job.state, 'finished');
  const requests = h.state.requests;
  await h.advance(6000);
  assert.equal(h.state.requests, requests);
});

test('a retryable final snapshot keeps checking until the storage warning clears', async () => {
  const h = harness();
  h.state.response = { ok: true, job: job('finished'), retryable: true };
  await h.watcher.refresh();
  await h.advance(2000);
  assert.equal(h.state.requests, 2);
  h.state.response.retryable = false;
  await h.advance(6000);
  assert.equal(h.state.requests, 3);
});

test('disposing ignores an outstanding response and removes future polling', async () => {
  const h = harness();
  const pending = deferred();
  h.state.handler = () => pending.promise;
  const reading = h.watcher.refresh();
  await h.flush();
  h.watcher.dispose();
  pending.resolve({ ok: true, job: job() });
  await reading;
  h.watcher.invalidate();
  await h.advance(6000);
  assert.equal(h.state.received.length, 0);
  assert.equal(h.state.requests, 1);
  assert.equal(h.timers.size, 0);
});

test('download snapshots mark in-progress and interrupted data without changing original text or arrays', () => {
  const h = harness();
  const raw = { status: 'complete', stop_reason: 'requested_count_collected', warnings: [], threads: [{ parent: { text: '<img src=x onerror="alert(1)">\nOriginal $1 R$ 20.', ts: '1796000000.123456' }, replies: [{ text: 'Original answer', ts: '1796000001.000001' }] }] };
  const before = structuredClone(raw);
  for (const state of ['running', 'stopping', 'interrupted']) {
    const snapshot = h.helper.snapshot(raw, state);
    assert.equal(snapshot.status, 'partial');
    assert.equal(snapshot.threads, raw.threads, 'annotations should not duplicate every message');
    assert.equal(snapshot.threads[0].parent.text, raw.threads[0].parent.text);
    assert.equal(snapshot.threads[0].replies[0].ts, '1796000001.000001');
    assert.equal(snapshot.warnings.length, 1);
    assert.equal(snapshot.stop_reason, state === 'interrupted' ? raw.stop_reason : 'in_progress');
    assert.deepEqual(raw, before);
  }
  const final = h.helper.snapshot(raw, 'finished');
  assert.equal(final.status, 'complete');
  assert.equal(final.threads, raw.threads);
  assert.deepEqual(raw, before);
});
