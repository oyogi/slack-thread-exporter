'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');
const source = fs.readFileSync(path.join(__dirname, '../extension/checkpoints.js'), 'utf8');
const settle = () => new Promise(resolve => setImmediate(resolve));

function harness(options) {
  let now = 0;
  let nextTimer = 0;
  const timers = new Map();
  const context = vm.createContext({
    Date: { now: () => now },
    setTimeout(fn, delay) { const id = ++nextTimer; timers.set(id, { fn, due: now + delay }); return id; },
    clearTimeout(id) { timers.delete(id); },
  });
  vm.runInContext(source, context);
  return {
    queue: context.SlackExportCheckpoints.create(options),
    timers,
    async advance(ms) {
      now += ms;
      for (const [id, timer] of [...timers]) {
        if (timer.due <= now) { timers.delete(id); timer.fn(); }
      }
      await settle();
    },
  };
}

test('a burst copies only the newest snapshot instead of copying each progress event', async () => {
  let value = 0;
  let copies = 0;
  const sent = [];
  const h = harness({ capture: () => { copies++; return { value }; }, send: async snapshot => sent.push(snapshot) });
  for (value = 1; value <= 100; value++) h.queue.push();
  value = 100;
  await settle();
  assert.equal(copies, 1);
  assert.deepEqual(sent, [{ value: 100 }]);
  await h.queue.flush();
  assert.equal(h.timers.size, 0);
});

test('slow writes never overlap and queued updates stay cheap until the next save', async () => {
  let value = 1;
  let copies = 0;
  let active = 0;
  let peak = 0;
  let release;
  const sent = [];
  const first = new Promise(resolve => { release = resolve; });
  const h = harness({
    capture: () => { copies++; return { value }; },
    async send(snapshot) {
      peak = Math.max(peak, ++active);
      if (snapshot.value === 1) await first;
      sent.push(snapshot);
      active--;
    },
  });
  h.queue.push();
  await settle();
  for (value = 2; value <= 100; value++) h.queue.push();
  value = 100;
  assert.equal(copies, 1);
  release();
  await settle();
  assert.equal(copies, 1);
  await h.advance(999);
  assert.equal(copies, 1);
  await h.advance(1);
  assert.equal(copies, 2);
  assert.equal(peak, 1);
  assert.deepEqual(sent, [{ value: 1 }, { value: 100 }]);
  await h.queue.flush();
});

test('finishing bypasses the throttle, awaits the latest save, and rejects later progress', async () => {
  let value = 1;
  let release;
  const sent = [];
  const pendingSave = new Promise(resolve => { release = resolve; });
  const h = harness({
    capture: () => ({ value }),
    async send(snapshot) {
      if (snapshot.value === 2) await pendingSave;
      sent.push(snapshot.value);
    },
  });
  h.queue.push();
  await settle();
  value = 2;
  h.queue.push();
  let finished = false;
  const flushing = h.queue.flush().then(() => { finished = true; });
  await settle();
  assert.equal(finished, false);
  assert.equal(h.timers.size, 0);
  value = 3;
  h.queue.push();
  release();
  await flushing;
  await h.advance(2000);
  assert.deepEqual(sent, [1, 2]);
  assert.equal(finished, true);
});

test('capture and persistence failures are reported without preventing a final retry', async () => {
  let attempts = 0;
  let sends = 0;
  const errors = [];
  const h = harness({
    capture() { if (++attempts === 1) throw new Error('Synthetic snapshot failure'); return { attempt: attempts }; },
    async send() { if (++sends === 1) throw new Error('Synthetic storage failure'); },
    onError(error) { errors.push(error.message); },
  });
  h.queue.push();
  await settle();
  h.queue.push();
  await h.advance(1000);
  h.queue.push();
  await h.queue.flush();
  assert.deepEqual(errors, ['Synthetic snapshot failure', 'Synthetic storage failure']);
  assert.equal(sends, 2);
  assert.equal(h.timers.size, 0);
});

test('an empty queue can be flushed repeatedly without creating a snapshot or timer', async () => {
  let captures = 0;
  let sends = 0;
  const h = harness({ capture() { captures++; return {}; }, send() { sends++; } });
  const first = h.queue.flush();
  assert.equal(h.queue.flush(), first);
  await first;
  h.queue.push();
  await h.advance(2000);
  assert.equal(captures, 0);
  assert.equal(sends, 0);
  assert.equal(h.timers.size, 0);
});
