'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');

const script = name => fs.readFileSync(path.join(__dirname, '../extension', name), 'utf8');
const root = 'https://app.slack.com/client/';
function domHarness() {
  const context = vm.createContext({ URL });
  vm.runInContext(script('dom.js'), context);
  return context.SlackExportDOM;
}

test('only a conversation route may identify a source, even with stale Slack elements', () => {
  const dom = domHarness();
  const oldHeading = { textContent: 'Previous channel' };
  const doc = { querySelectorAll: () => [oldHeading] };
  for (const suffix of ['drafts', 'channel-browser', 'threads', 'CDEMO-invalid', 'search']) {
    const url = root + 'TDEMO/' + suffix;
    const source = dom.channelContext(doc, { href: url });
    assert.equal(source.channel_id, null);
    assert.equal(source.workspace_id, null);
    assert.equal(source.channel_name, null);
    assert.equal(dom.channelReady(doc, { href: url }), false);
  }
  const other = 'https://example.com/' + root + 'TDEMO/CDEMO';
  assert.equal(dom.channelContext(doc, { href: other }).channel_id, null);
});

test('public channels, private groups and direct-message routes retain their own workspace and ID', () => {
  const dom = domHarness();
  const doc = { querySelectorAll: () => [] };
  for (const workspace of ['TDEMOALPHA', 'TDEMOBETA']) {
    for (const channel of ['CDEMOOPEN', 'GDEMOCLOSED', 'DDEMODIRECT']) {
      for (const suffix of ['', '?view=messages', '/thread/example', '?search=other-channel#unrelated']) {
        const url = root + workspace + '/' + channel + suffix;
        const matched = dom.channelContext(doc, { href: url });
        assert.equal(matched.workspace_id, workspace);
        assert.equal(matched.channel_id, channel);
        assert.equal(matched.url, root + workspace + '/' + channel);
      }
    }
  }
});

test('grouped parents cannot inherit an author from another channel or a thread reply', () => {
  const channel = 'CDEMOPLANNING';
  const current = { workspace_id: 'TEXAMPLE', channel_id: channel };
  function row(ts, channel_id, author, thread_ts = null) {
    return { ts, channel_id, author, thread_ts };
  }
  const rows = [
    row('1796000000.000001', channel, 'First parent'),
    row('1796000000.000002', channel, null),
    row('1796000000.000003', 'CDEMOOTHER', 'Other channel'),
    row('1796000000.000004', channel, null),
    row('1796000000.000005', channel, 'Thread reply', '1796000000.000001'),
    row('1796000000.000006', channel, null),
  ];
  const context = vm.createContext({
    document: {}, location: {}, SlackExportDOM: {
      findChannelList: () => ({}), channelContext: () => current, messageRows: () => rows,
      parseMessage: (item, { previousAuthor }) => ({ ...item, author: item.author || previousAuthor?.author || null }),
    },
  });
  vm.runInContext(script('collector.js'), context);
  const collector = new context.SlackExportCollector();
  collector.result = { source: current };
  const parents = collector.channelMessages();
  assert.deepEqual(Array.from(parents, item => item.message.author), ['First parent', 'First parent', null, null]);
});

test('the timestamp guards channel switches without a row ID and excludes quoted links', () => {
  const dom = domHarness();
  const location = { href: root + 'TDEMO/CDEMONEW' };
  let href = '/archives/CDEMOOLD/p1796000000000001';
  let insideText = false;
  const stamp = { closest: () => insideText ? {} : null, getAttribute: key => key === 'href' ? href : null };
  const row = {
    getAttribute: key => key === 'data-msg-ts' ? '1796000000.000001' : null,
    querySelectorAll: selector => selector === 'a.c-timestamp[href]' ? [stamp] : [],
  };
  const list = { closest: () => null, querySelectorAll: selector => selector === dom.SELECTORS.message ? [row] : [] };
  const doc = { querySelector: () => null, querySelectorAll: selector => selector === dom.SELECTORS.channelList ? [list] : [] };
  assert.equal(dom.channelReady(doc, location), false);
  href = 'https://example.slack.com/archives/CDEMOOLD/p1796000000000001?thread_ts=1796000000.000001';
  assert.equal(dom.channelReady(doc, location), false);
  insideText = true;
  assert.equal(dom.channelReady(doc, location), true);
  insideText = false;
  href = 'https://example.com/archives/CDEMOOLD/p1796000000000001';
  assert.equal(dom.channelReady(doc, location), true);
  href = '/archives/CDEMONEW/p1796000000000001';
  assert.equal(dom.channelReady(doc, location), true);
  const attributes = row.getAttribute;
  row.getAttribute = key => key === 'data-msg-channel-id' ? 'CDEMONEW' : attributes(key);
  href = '/archives/CDEMOOLD/p1796000000000001';
  assert.equal(dom.channelReady(doc, location), false, 'the channel attribute updated before the timestamp link');
  href = '/archives/CDEMONEW/p1796000000000001';
  assert.equal(dom.channelReady(doc, location), true);
});

function threadFixture() {
  const source = { channel_id: 'CDEMO' };
  const parent = { ts: '1796000000.000001', author: 'Demo A', ...source };
  const record = { parent, replies: [], expected_replies: 1, completeness: 'partial', warnings: [] };
  const dom = {
    getReplyButton: () => ({}), getThreadParent: () => parent, findScrollContainer: () => null,
    findThreadPanel: () => ({}), messageRows: () => [parent, { ts: '1796000001.000002', thread_ts: parent.ts }],
    parseMessage: (row, { previousAuthor }) => row && ({ ...row, author: row.author || previousAuthor?.author || null }),
  };
  const reports = [];
  let clock = 0;
  const context = vm.createContext({ document: {}, SlackExportDOM: dom, Date: { now: () => clock } });
  vm.runInContext(script('collector.js'), context);
  const c = new context.SlackExportCollector({ onProgress: report => reports.push(report) });
  c.result = { source, threads: [record] };
  c.options = { count: 1, delayMs: 500 };
  c.activeRecord = record;
  c.check = c.waitForThread = c.expandText = () => {};
  c.pause = async () => { clock += 500; };
  return { c, record, dom, reports };
}

test('a skipped row in a virtualized thread cannot supply the next author', () => {
  const { c, record, dom } = threadFixture();
  dom.getThreadParent = () => null;
  dom.messageRows = () => [
    { ts: '1796000001.000002', author: 'Unverified' },
    { ts: '1796000002.000003', thread_ts: record.parent.ts },
  ];
  c.captureThread({}, record, new Map());
  assert.equal(record.replies.length, 1);
  assert.equal(record.replies[0].author, null);
});

test('the last parent is available for download before its replies have settled', async () => {
  const { c, record, dom, reports } = threadFixture();
  let ticks = 0;
  dom.hasLoadingMessages = () => ++ticks <= 3;
  await c.readThread(record, {});
  assert.equal(record.completeness, 'complete');
  assert.equal(ticks, 5);
  assert.ok(reports.every(r => r.collected === 1 && r.processed === 0 && r.replies === 1));
  c.activeRecord = null;
  c.report('done', 'Finished');
  assert.equal(reports.at(-1).processed, 1);
});

test('stuck reply placeholders keep a bounded partial export with the available replies', async () => {
  const { c, record, dom, reports } = threadFixture();
  dom.hasLoadingMessages = () => true;
  await c.readThread(record, {});
  assert.equal(record.completeness, 'partial');
  assert.equal(record.replies.length, 1);
  assert.match(record.warnings[0], /still loading/);
  assert.ok(reports.length <= 25);
});

test('a settled empty channel reaches the no-messages path after a short grace period', async () => {
  const scroll = { scrollTop: 0, clientHeight: 100, scrollHeight: 100, getBoundingClientRect: () => ({ height: 100, top: 0, bottom: 100 }) };
  const dom = { findScrollContainer: () => scroll };
  const context = vm.createContext({ document: {}, SlackExportDOM: dom });
  vm.runInContext(script('collector.js'), context);
  const c = new context.SlackExportCollector();
  let pauses = 0;
  c.options = { count: 1, delayMs: 500 };
  c.check = () => {};
  c.channelList = () => ({ closest: () => null, querySelector: () => null });
  c.channelMessages = () => [];
  c.pause = async () => { pauses++; };
  await c.seekLatest();
  assert.equal(pauses, 7);
  assert.equal(c.currentAnchor(), null);
});
