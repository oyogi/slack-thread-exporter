'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test: nodeTest, before, after } = require('node:test');
const { chromium, firefox } = require('playwright');
const { installSlackFixture } = require('./slack-fixture.cjs');

const extensionDirectory = path.resolve(__dirname, '../extension');
let browser;
const firefoxExecutable = process.env.FIREFOX_PATH || (fs.existsSync(firefox.executablePath()) ? firefox.executablePath() : null);
const chromiumExecutable = process.env.CHROMIUM_PATH || [chromium.executablePath(), '/usr/lib/chromium/chromium', '/usr/bin/google-chrome'].find(candidate => fs.existsSync(candidate));
const useFirefox = process.env.EXPORTER_BROWSER === 'firefox' || (!process.env.EXPORTER_BROWSER && Boolean(firefoxExecutable));
const browserExecutable = useFirefox ? firefoxExecutable : chromiumExecutable;
function test(name, options, fn) {
  if (typeof options === 'function') { fn = options; options = {}; }
  return nodeTest(name, { ...options, skip: !browserExecutable ? 'No usable local browser; install Playwright Firefox/Chromium or set FIREFOX_PATH/CHROMIUM_PATH.' : options?.skip }, fn);
}

before(async () => {
  if (browserExecutable) browser = await (useFirefox ? firefox : chromium).launch({ executablePath: browserExecutable, headless: true, ...(!useFirefox ? { args: ['--no-sandbox'] } : {}) });
});

after(async () => { await browser?.close(); });

async function fixturePage(options = {}, scripts = ['dom.js', 'collector.js', 'export.js']) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  await page.route('**/*', route => {
    if (route.request().isNavigationRequest()) return route.fulfill({ contentType: 'text/html', body: '<!doctype html><html><head><meta charset="utf-8"></head><body></body></html>' });
    return route.abort();
  });
  await page.goto(`https://app.slack.com/client/${options.workspaceId || 'TEXAMPLE'}/${options.channelId || 'CDEMOQUESTIONS'}`);
  await page.evaluate(installSlackFixture, options);
  for (const script of scripts) await page.addScriptTag({ path: path.join(extensionDirectory, script) });
  return page;
}

async function collect(page, options = {}) {
  return page.evaluate(async parameters => {
    window.progressEvents = [];
    window.collector = new SlackExportCollector({ onProgress: event => window.progressEvents.push(event) });
    return window.collector.start({ count: 3, position: 'latest', mode: 'auto', delayMs: 300, ...parameters });
  }, options);
}

function makeMessage(ts, text, extras = {}) {
  return { id: ts, ts, author: 'Example author', author_id: 'UEXAMPLE', text, permalink: null, reply_count: null, attachments: [], edited: false, ...extras };
}

function makeDataset(channelId = 'CDEMOQUESTIONS', mode = 'questions') {
  return {
    schema_version: '1.0',
    exported_at: '2026-12-05T12:00:00.000Z',
    source: { workspace_id: 'TEXAMPLE', channel_id: channelId, channel_name: 'fixture', url: `https://app.slack.com/client/TEXAMPLE/${channelId}` },
    selection: { requested_count: 1, position: 'latest', mode },
    status: 'complete', stop_reason: 'Requested count collected', warnings: [],
    threads: [{
      parent: makeMessage('1796000000.123456', 'Question summary'),
      replies: [makeMessage('1796000002.000002', 'The answer'), makeMessage('1796000001.000001', 'The structured question')],
      expected_replies: 2, completeness: 'complete', warnings: [],
    }],
  };
}

test('ordinary channels and private groups in distinct workspaces export neutral threads', async t => {
  for (const [workspaceId, channelId] of [['TDEMOALPHA', 'CDEMOPLANNING'], ['TDEMOBETA', 'GDEMOCLOSED']]) {
    const page = await fixturePage({ workspaceId, channelId, channelCount: 2, replyCount: 2 });
    t.after(() => page.close());
    const raw = await collect(page, { count: 1 });
    const data = await page.evaluate(raw => JSON.parse(SlackExportFormat.toJSON(raw)), raw);
    assert.equal(data.status, 'complete');
    assert.equal(data.export_mode, 'threads');
    assert.equal(data.source.workspace_id, workspaceId);
    assert.equal(data.source.channel_id, channelId);
    assert.equal(data.threads.length, 1);
    assert.equal(data.threads[0].parent.channel_id, channelId);
    assert.equal(data.threads[0].replies.length, 2);
    assert.ok(data.threads[0].replies.every(reply => reply.channel_id === channelId));
    assert.equal(data.threads[0].question, undefined);
    assert.equal(data.threads[0].task, undefined);
  }
});

test('a non-conversation route never reuses channel rows left on screen', async t => {
  const page = await fixturePage({ channelId: 'CDEMOPLANNING' }, ['dom.js']);
  t.after(() => page.close());
  for (const route of ['drafts', 'channel-browser', 'CDEMO-invalid']) {
    const state = await page.evaluate(route => {
      history.replaceState({}, '', '/client/TEXAMPLE/' + route);
      return [SlackExportDOM.channelReady(), SlackExportDOM.channelContext().channel_id];
    }, route);
    assert.deepEqual(state, [false, null]);
  }
});

test('DOM parsing separates channel roots from an open thread and retains exact timestamp strings', async t => {
  const page = await fixturePage({ channelCount: 4, replyCount: 2, staticChannel: true, preopenIndex: 1 }, ['dom.js']);
  t.after(() => page.close());
  const result = await page.evaluate(() => {
    const D = SlackExportDOM;
    const list = D.findChannelList(document);
    const panel = D.findThreadPanel(document);
    return {
      context: D.channelContext(document, location),
      channel: D.messageRows(list).map(row => D.parseMessage(row)),
      thread: D.messageRows(panel).map(row => D.parseMessage(row)),
      root: D.getThreadParent(panel),
      button: Boolean(D.getReplyButton(D.messageRows(list)[0])),
      scrollable: D.findScrollContainer(list)?.className,
    };
  });
  assert.equal(result.context.channel_id, 'CDEMOQUESTIONS');
  assert.equal(result.channel.length, 4);
  assert.equal(result.thread.length, 3);
  assert.equal(result.root.ts, '1796000100.100000');
  assert.equal(result.channel[0].ts, '1796000000.100000');
  assert.equal(result.channel[0].reply_count, 2);
  assert.ok(result.button);
  assert.match(result.scrollable, /c-scrollbar__hider/);
});

test('a system notice after the newest conversation does not consume a parent slot', async t => {
  const page = await fixturePage({ channelCount: 2, replyCount: 2, staticChannel: true });
  t.after(() => page.close());
  await page.evaluate(() => {
    const notice = document.createElement('div');
    notice.dataset.qa = 'message_container';
    notice.dataset.msgTs = '1796000300.100000';
    notice.innerHTML = '<div class="c-message__system_message">Sample member joined the channel</div>';
    fixture.channelScroller.firstElementChild.append(notice);
  });
  const data = await collect(page, { count: 2 });
  assert.deepEqual(data.threads.map(t => t.parent.text), ['Question summary 0', 'Question summary 1']);
  assert.deepEqual(data.threads.map(t => t.replies.length), [2, 2]);
  assert.equal(data.status, 'complete');
});

test('skip only empty system notices and break author inference across them', async t => {
  const page = await fixturePage({ channelCount: 1, staticChannel: true });
  t.after(() => page.close());
  const result = await page.evaluate(() => {
    const row = fixture.channelScroller.firstElementChild;
    const insert = (n, html) => {
      const node = document.createElement('div');
      node.dataset.qa = 'message_container';
      node.dataset.msgTs = '179600000' + n + '.123456';
      node.innerHTML = html;
      row.append(node);
    };
    const notice = '<span class="c-message__system_message">Example notice</span>';
    insert(1, notice);
    insert(2, '<div data-qa="message-text">Compact</div>');
    insert(3, notice + '<div data-qa="message-text">Automated post</div>');
    insert(4, notice + '<div class="c-file"><a href="https://example.org/file"></a></div>');
    insert(5, notice + '<button data-qa="reply_bar_count">1 reply</button>');
    insert(6, '<div data-qa="message-text"></div>');
    insert(7, notice + '<button data-qa="message_expand">Show more</button>');
    insert(8, notice);
    row.lastElementChild.dataset.replyCount = '2';
    const collector = new SlackExportCollector();
    collector.result = { source: SlackExportDOM.channelContext() };
    return collector.channelMessages().map(item => item.message);
  });
  assert.deepEqual(result.map(message => message.ts), [
    '1796000000.100000', '1796000002.123456', '1796000003.123456', '1796000004.123456',
    '1796000005.123456', '1796000006.123456', '1796000007.123456', '1796000008.123456',
  ]);
  assert.equal(result[1].author, null);
  assert.equal(result[3].attachments[0].url, 'https://example.org/file');
  assert.equal(result[6].truncated, true);
  assert.equal(result[7].reply_count, 2);
});

test('rich text retains paragraphs, code, localized emoji, mentions, and links without action controls', async t => {
  const page = await fixturePage({ channelCount: 1 }, ['dom.js']);
  t.after(() => page.close());
  const result = await page.evaluate(() => {
    const row = document.querySelector('.p-message_pane [data-qa="message_container"]');
    row.querySelector('[data-qa="message-text"]').innerHTML = '<div class="p-rich_text_section">First line<br aria-hidden="true">Second line<span data-stringify-type="paragraph-break"></span>Another paragraph <img alt=":aprovado:" data-stringify-type="emoji" data-stringify-emoji=":white_check_mark:"><a class="c-member_slug" data-stringify-type="mention" data-stringify-label="@Example" href="/team/UEXAMPLE">Example</a> <a href="https://example.com/spec">Specification</a></div><pre>if (a &lt; b) {\n  return 1;\n}</pre><div data-qa="message_attachment_v2"><div class="c-message_attachment__text">Attachment details</div><button type="button">Open Task</button></div>';
    return SlackExportDOM.parseMessage(row).text;
  });
  assert.match(result, /First line\nSecond line/);
  assert.match(result, /Second line\n\nAnother paragraph/);
  assert.match(result, /:white_check_mark:/);
  assert.match(result, /@Example/);
  assert.match(result, /https:\/\/example\.com\/spec/);
  assert.match(result, /if \(a < b\) \{\n  return 1;/);
  assert.match(result, /Attachment details/);
  assert.doesNotMatch(result, /Open Task/);
});

test('regression: latest selection fails explicitly instead of skipping a loading newest message', { timeout: 15000 }, async t => {
  const page = await fixturePage({ channelCount: 3, replyCount: 1, staticChannel: true });
  t.after(() => page.close());
  const result = await page.evaluate(async () => {
    document.querySelector('.p-message_pane [data-msg-ts="1796000200.100000"]').setAttribute('data-qa-placeholder', 'true');
    const actualNow = Date.now;
    let elapsed = 0;
    Date.now = () => actualNow() + elapsed;
    const collector = new SlackExportCollector({ onProgress(event) {
      // Exercise the bounded-loading failure without spending a wall-clock
      // timeout on a deliberately permanent placeholder.
      if (event.phase === 'loading') elapsed += 60000;
    } });
    try { return await collector.start({ count: 2, position: 'latest', delayMs: 300 }); }
    finally { Date.now = actualNow; }
  });
  assert.equal(result.status, 'error');
  assert.equal(result.stop_reason, 'collection_error');
  assert.equal(result.threads.length, 0, 'older messages must not be substituted for the latest requested messages');
  assert.equal(result.selection.anchor_ts, undefined, 'an unconfirmed latest anchor must not be invented');
  assert.match(result.warnings.join(' '), /still loading|finish loading/i);
});

test('regression: latest selection waits for the newest placeholder to become a real message', { timeout: 20000 }, async t => {
  const page = await fixturePage({ channelCount: 3, replyCount: 1, staticChannel: true });
  t.after(() => page.close());
  const result = await page.evaluate(async () => {
    const newest = document.querySelector('.p-message_pane [data-msg-ts="1796000200.100000"]');
    newest.setAttribute('data-qa-placeholder', 'true');
    setTimeout(() => newest.setAttribute('data-qa-placeholder', 'false'), 3000);
    return new SlackExportCollector().start({ count: 2, position: 'latest', delayMs: 300 });
  });
  assert.equal(result.status, 'complete');
  assert.equal(result.selection.anchor_ts, '1796000200.100000');
  assert.deepEqual(result.threads.map(thread => thread.parent.text), ['Question summary 1', 'Question summary 2']);
});

test('regression: a loading gap discovered later preserves captured threads as an explicit partial result', { timeout: 15000 }, async t => {
  const page = await fixturePage({ channelCount: 3, replyCount: 1, staticChannel: true });
  t.after(() => page.close());
  const result = await page.evaluate(async () => {
    const actualNow = Date.now;
    let elapsed = 0;
    let loading = false;
    Date.now = () => actualNow() + elapsed;
    const collector = new SlackExportCollector({ onProgress(event) {
      if (event.phase === 'replies' && !loading) {
        loading = true;
        const markPending = () => document.querySelector('.p-message_pane [data-msg-ts="1796000100.100000"]')?.setAttribute('data-qa-placeholder', 'true');
        // Keep the simulated load unresolved across virtual-list rerenders.
        new MutationObserver(markPending).observe(fixture.channelScroller, { childList: true, subtree: true });
        markPending();
      }
      if (event.phase === 'loading') elapsed += 60000;
    } });
    try { return await collector.start({ count: 3, position: 'current', delayMs: 300 }); }
    finally { Date.now = actualNow; }
  });
  assert.equal(result.status, 'partial');
  assert.equal(result.stop_reason, 'collection_error');
  assert.deepEqual(result.threads.map(thread => thread.parent.text), ['Question summary 2']);
  assert.equal(result.threads[0].replies.length, 1);
  assert.equal(result.threads[0].completeness, 'complete');
  assert.match(result.warnings.join(' '), /still loading|finish loading/i);
});

test('regression: later complete observations preserve shorter edits to the parent and its reply', { timeout: 15000 }, async t => {
  const page = await fixturePage({ channelCount: 1, replyCount: 1, staticThreads: true });
  t.after(() => page.close());
  const result = await page.evaluate(async () => {
    let edited = false;
    const collector = new SlackExportCollector({ onProgress(event) {
      if (event.phase !== 'replies' || edited) return;
      edited = true;
      const panel = document.querySelector('[data-qa="threads_flexpane"]');
      for (const [ts, text] of [['1796000000.100000', 'Short parent'], ['1796000001.200001', 'Corrected']]) {
        const row = panel.querySelector(`[data-msg-ts="${ts}"]`);
        row.querySelector('[data-qa="message-text"]').textContent = text;
        const badge = document.createElement('span');
        badge.setAttribute('data-qa', 'message_edited');
        row.append(badge);
      }
    } });
    return collector.start({ count: 1, position: 'current', delayMs: 300 });
  });
  assert.equal(result.status, 'complete');
  assert.equal(result.threads[0].parent.text, 'Short parent');
  assert.equal(result.threads[0].parent.edited, true);
  assert.equal(result.threads[0].replies[0].text, 'Corrected');
  assert.equal(result.threads[0].replies[0].edited, true);
});

test('regression: a later explicit preview does not replace already captured complete text', { timeout: 15000 }, async t => {
  const page = await fixturePage({ channelCount: 1, replyCount: 1, staticThreads: true });
  t.after(() => page.close());
  const result = await page.evaluate(async () => {
    let collapsed = false;
    const collector = new SlackExportCollector({ onProgress(event) {
      if (event.phase !== 'replies' || collapsed) return;
      collapsed = true;
      const row = document.querySelector('[data-qa="threads_flexpane"] [data-msg-ts="1796000001.200001"]');
      row.querySelector('[data-qa="message-text"]').textContent = 'Preview';
      const expand = document.createElement('button');
      expand.setAttribute('data-qa', 'message_expand');
      expand.setAttribute('aria-expanded', 'false');
      expand.disabled = true;
      row.append(expand);
    } });
    return collector.start({ count: 1, position: 'current', delayMs: 300 });
  });
  assert.equal(result.threads[0].replies[0].text, 'Structured question 0: how should this behave?');
  assert.equal(result.threads[0].replies[0].truncated, false);
});

test('regression: an expanded toggle is not clicked again or exported as collapsed text', { timeout: 15000 }, async t => {
  const page = await fixturePage({ channelCount: 1, replyCount: 1, staticThreads: true, preopenIndex: 0 });
  t.after(() => page.close());
  const { result, clicks } = await page.evaluate(async () => {
    const row = document.querySelector('[data-qa="threads_flexpane"] [data-msg-ts="1796000001.200001"]');
    const body = row.querySelector('[data-qa="message-text"]');
    body.textContent = 'Short preview';
    const toggle = document.createElement('button');
    toggle.setAttribute('data-qa', 'message_expand');
    toggle.setAttribute('aria-expanded', 'false');
    toggle.textContent = 'Show more';
    let clicks = 0;
    toggle.addEventListener('click', () => {
      clicks++;
      const expanded = toggle.getAttribute('aria-expanded') !== 'true';
      toggle.setAttribute('aria-expanded', String(expanded));
      toggle.textContent = expanded ? 'Show less' : 'Show more';
      body.textContent = expanded ? 'The full question and all its essential details.' : 'Short preview';
    });
    row.append(toggle);
    const result = await new SlackExportCollector().start({ count: 1, position: 'current', delayMs: 300 });
    return { result, clicks };
  });
  assert.equal(clicks, 1);
  assert.equal(result.status, 'complete');
  assert.equal(result.threads[0].replies[0].text, 'The full question and all its essential details.');
  assert.equal(result.threads[0].replies[0].truncated, false);
});

test('regression: a later mismatched row retains earlier verified replies from the same capture pass', { timeout: 20000 }, async t => {
  for (const mismatch of ['channel', 'timestamp-channel', 'thread']) {
    const page = await fixturePage({ channelCount: 1, replyCount: 2, staticThreads: true, preopenIndex: 0 });
    t.after(() => page.close());
    await page.evaluate(kind => {
      const row = document.querySelector('[data-qa="threads_flexpane"] [data-msg-ts="1796000002.200002"]');
      if (kind === 'channel') row.setAttribute('data-msg-channel-id', 'COTHERCHANNEL');
      else {
        const stamp = row.querySelector('a.c-timestamp');
        const url = new URL(stamp.href);
        if (kind === 'timestamp-channel') url.pathname = url.pathname.replace('CDEMOQUESTIONS', 'COTHERCHANNEL');
        else url.searchParams.set('thread_ts', '1796000999.100000');
        stamp.href = url.href;
      }
    }, mismatch);
    const result = await collect(page, { count: 1, position: 'current' });
    assert.equal(result.status, 'partial');
    assert.equal(result.threads[0].completeness, 'partial');
    assert.equal(result.threads[0].replies.length, 1, `the accepted reply was lost after a ${mismatch} mismatch`);
    assert.equal(result.threads[0].replies[0].ts, '1796000001.200001');
    assert.match(result.threads[0].warnings.join(' '), mismatch === 'thread' ? /different thread/i : /different channel/i);
  }
});

test('latest N includes every reply and collects older channel windows without duplicates', { timeout: 65000 }, async t => {
  const page = await fixturePage({ channelCount: 10, replyCount: 2, initialIndex: 1 });
  t.after(() => page.close());
  const result = await collect(page, { count: 6 });
  assert.equal(result.threads.length, 6);
  assert.equal(new Set(result.threads.map(thread => thread.parent.ts)).size, 6);
  assert.deepEqual(result.threads.map(thread => thread.parent.text), Array.from({ length: 6 }, (_, index) => `Question summary ${index + 4}`));
  for (const thread of result.threads) {
    assert.equal(thread.replies.length, 2);
    assert.equal(thread.completeness, 'complete');
    const questionNumber = thread.parent.text.match(/\d+$/)[0];
    assert.match(thread.replies[0].text, new RegExp(`Structured question ${questionNumber}:`));
    assert.match(thread.replies[1].text, new RegExp(`question ${questionNumber}\\.`));
  }
  assert.equal(result.status, 'complete');
  assert.ok(await page.evaluate(() => fixture.channelScrollEvents > 0));
});

test('a thread longer than a small 150px window yields all replies in chronological order', { timeout: 55000 }, async t => {
  const page = await fixturePage({ channelCount: 1, replyCount: 14, threadHeight: 150 });
  t.after(() => page.close());
  const result = await collect(page, { count: 1 });
  assert.equal(result.threads.length, 1);
  const thread = result.threads[0];
  assert.equal(thread.replies.length, 14);
  assert.equal(thread.completeness, 'complete');
  assert.deepEqual(thread.replies.map(reply => reply.ts), [...thread.replies.map(reply => reply.ts)].sort());
  assert.ok(await page.evaluate(() => fixture.threadScrollEvents > 0));
});

test('current position anchors on visible messages and excludes newer overscan rows', { timeout: 45000 }, async t => {
  const page = await fixturePage({ channelCount: 10, replyCount: 2, initialIndex: 2 });
  t.after(() => page.close());
  const expectedAnchor = await page.evaluate(() => {
    const viewport = fixture.channelScroller.getBoundingClientRect();
    return [...document.querySelectorAll('.p-message_pane [data-qa="message_container"]')].filter(row => {
      const rect = row.getBoundingClientRect();
      return rect.bottom > viewport.top && rect.top < viewport.bottom;
    }).at(-1).getAttribute('data-msg-ts');
  });
  const result = await collect(page, { count: 2, position: 'current' });
  assert.equal(result.selection.anchor_ts, expectedAnchor);
  assert.equal(result.threads.length, 2);
  assert.equal(result.threads.at(-1).parent.ts, expectedAnchor);
  assert.equal(result.status, 'complete');
  assert.ok(result.threads.every(thread => thread.parent.ts <= expectedAnchor));
});

test('unavailable older history produces an honest partial export and keeps every captured thread', { timeout: 45000 }, async t => {
  const page = await fixturePage({ channelCount: 2, replyCount: 1 });
  t.after(() => page.close());
  const result = await collect(page, { count: 5 });
  assert.equal(result.threads.length, 2);
  assert.equal(result.status, 'partial');
  assert.equal(result.stop_reason, 'no_more_loaded_messages');
  assert.match(result.warnings.join(' '), /Requested 5 parent messages, collected 2/);
  assert.ok(result.threads.every(thread => thread.completeness === 'complete'));
});

test('a larger advertised reply count never becomes a silently complete thread', { timeout: 45000 }, async t => {
  const page = await fixturePage({ channelCount: 1, replyCount: 2, advertisedReplies: 5 });
  t.after(() => page.close());
  const result = await collect(page, { count: 1 });
  assert.equal(result.status, 'partial');
  assert.equal(result.threads[0].expected_replies, 5);
  assert.equal(result.threads[0].replies.length, 2);
  assert.equal(result.threads[0].completeness, 'partial');
  assert.match(result.threads[0].warnings.join(' '), /5 replies, but 2 were collected/);
});

test('switching threads waits for the correct parent instead of exporting the previous panel', { timeout: 45000 }, async t => {
  const page = await fixturePage({ channelCount: 3, replyCount: 2, preopenIndex: 0, openDelayMs: 750, staticChannel: true });
  t.after(() => page.close());
  const result = await collect(page, { count: 2 });
  assert.equal(result.threads.length, 2);
  for (const thread of result.threads) {
    const questionNumber = thread.parent.text.match(/\d+$/)[0];
    assert.match(thread.replies[0].text, new RegExp(`Structured question ${questionNumber}:`));
  }
});

test('stopping while a different thread is stuck retains collected work without mixing replies', { timeout: 45000 }, async t => {
  const page = await fixturePage({ channelCount: 3, replyCount: 2, stuckThreads: [1], staticChannel: true });
  t.after(() => page.close());
  const promise = collect(page, { count: 3 });
  await page.waitForFunction(() => fixture.opened.includes(1), undefined, { timeout: 20000 });
  await page.evaluate(() => collector.stop());
  const result = await promise;
  assert.ok(result.threads.some(thread => thread.parent.text === 'Question summary 2' && thread.replies.length === 2));
  for (const thread of result.threads) {
    const questionNumber = thread.parent.text.match(/\d+$/)[0];
    for (const reply of thread.replies) assert.match(reply.text, new RegExp(`(?:question ${questionNumber}:|question ${questionNumber}\\.)`));
  }
  assert.notEqual(result.status, 'complete');
  const snapshot = await page.evaluate(() => collector.getSnapshot());
  assert.equal(snapshot.threads.length, result.threads.length);
});

test('navigating to a different channel stops collection and keeps source identity', { timeout: 45000 }, async t => {
  const page = await fixturePage({ channelCount: 5, replyCount: 2, stuckThreads: [3], staticChannel: true });
  t.after(() => page.close());
  const promise = collect(page, { count: 5 });
  await page.waitForFunction(() => fixture.opened.includes(3), undefined, { timeout: 20000 });
  await page.evaluate(() => fixture.setChannel('COTHERCHANNEL'));
  const result = await promise;
  assert.equal(result.source.channel_id, 'CDEMOQUESTIONS');
  assert.notEqual(result.status, 'complete');
  assert.match([result.stop_reason, ...(result.warnings || [])].join(' '), /channel|navigat/i);
});

test('source interruptions retain their cause and captured replies without claiming a user stop', { timeout: 30000 }, async t => {
  for (const reason of ['channel_changed', 'source_tab_reloaded']) {
    const page = await fixturePage({ channelCount: 1, replyCount: 8, threadHeight: 150 });
    t.after(() => page.close());
    const result = await page.evaluate(async stopReason => {
      const instance = new SlackExportCollector({ onProgress(event) {
        if (event.phase === 'replies' && event.replies > 0) {
          instance.stop(stopReason);
          instance.stop(); // A later request must not overwrite the first cause.
        }
      } });
      return instance.start({ count: 1, position: 'current', delayMs: 300 });
    }, reason);
    assert.equal(result.status, 'partial');
    assert.equal(result.stop_reason, reason);
    assert.equal(result.source.channel_id, 'CDEMOQUESTIONS');
    assert.equal(result.threads.length, 1);
    assert.ok(result.threads[0].replies.length > 0, 'the latest captured replies must survive interruption');
    assert.doesNotMatch(JSON.stringify(result.warnings), /Stopped by you/);
    assert.doesNotMatch(JSON.stringify(result.threads[0].warnings), /Stopped by you/);
  }
});

test('question exports take the first chronological reply as question and preserve raw messages', async t => {
  const page = await fixturePage({}, ['export.js']);
  t.after(() => page.close());
  const raw = makeDataset();
  const result = await page.evaluate(data => {
    const enriched = SlackExportFormat.enrich(data);
    return { enriched, json: JSON.parse(SlackExportFormat.toJSON(enriched)) };
  }, raw);
  assert.equal(result.enriched.threads[0].question.text, 'The structured question');
  assert.equal(result.enriched.threads[0].answers[0].text, 'The answer');
  assert.equal(result.enriched.threads[0].parent.text, 'Question summary');
  assert.equal(result.json.threads[0].replies.length, 2);
  assert.equal(result.json.threads[0].question.text, 'The structured question');
  assert.equal(result.json.threads[0].answers[0].text, 'The answer');
});

test('review exports preserve feedback without inventing a verdict; missing questions remain missing', async t => {
  const page = await fixturePage({}, ['export.js']);
  t.after(() => page.close());
  const result = await page.evaluate(({ review, empty }) => ({
    review: SlackExportFormat.enrich(review),
    empty: SlackExportFormat.enrich(empty),
  }), {
    review: makeDataset('GDEMOREVIEWS', 'reviews'),
    empty: { ...makeDataset(), status: 'partial', threads: [{ ...makeDataset().threads[0], replies: [], completeness: 'partial', warnings: ['Thread did not open'] }] },
  });
  assert.equal(result.review.threads[0].task.text, 'Question summary');
  assert.equal(result.review.threads[0].review_feedback.length, 2);
  assert.equal(result.review.threads[0].verdict, undefined);
  assert.equal(result.empty.threads[0].question, null);
  assert.deepEqual(result.empty.threads[0].answers, []);
  assert.equal(result.empty.status, 'partial');
});

test('optional uploaded HTML snapshot parses channel and thread messages without requests', { skip: !process.env.SLACK_HTML_SNAPSHOT }, async t => {
  const page = await fixturePage({}, []);
  t.after(() => page.close());
  const snapshot = fs.readFileSync(process.env.SLACK_HTML_SNAPSHOT, 'utf8');
  await page.evaluate(source => {
    const parsed = new DOMParser().parseFromString(source, 'text/html');
    parsed.querySelectorAll('script, iframe, object, embed').forEach(node => node.remove());
    parsed.querySelectorAll('*').forEach(node => {
      for (const attribute of [...node.attributes]) if (/^on/i.test(attribute.name)) node.removeAttribute(attribute.name);
    });
    document.body.replaceChildren(...parsed.body.childNodes);
  }, snapshot);
  await page.addScriptTag({ path: path.join(extensionDirectory, 'dom.js') });
  const result = await page.evaluate(() => {
    const D = SlackExportDOM;
    const list = D.findChannelList(document);
    const panel = D.findThreadPanel(document);
    const channelRows = D.messageRows(list);
    const threadRows = D.messageRows(panel);
    const parent = D.getThreadParent(panel);
    return {
      channelCount: channelRows.length,
      threadCount: threadRows.length,
      parentMatchesChannel: channelRows.some(row => D.parseMessage(row).ts === parent.ts),
      exactTimestamps: [...channelRows, ...threadRows].every(row => D.parseMessage(row).ts === row.getAttribute('data-msg-ts')),
      allHaveText: [...channelRows, ...threadRows].every(row => D.parseMessage(row).text.trim().length > 0),
      replyCounts: channelRows.map(row => D.parseMessage(row).reply_count),
    };
  });
  assert.equal(result.channelCount, 6);
  assert.equal(result.threadCount, 2);
  assert.ok(result.parentMatchesChannel);
  assert.ok(result.exactTimestamps);
  assert.ok(result.allHaveText);
  assert.deepEqual(result.replyCounts, Array(6).fill(1));
});

test('abbreviated Portuguese counts cannot certify a complete thread', async t => {
  const page = await fixturePage({ channelCount: 1, replyCount: 3, advertisedReplies: '1 mil' });
  t.after(() => page.close());
  const counts = await page.evaluate(() =>
    ['1 mil respostas', '2,5 mil respostas', '1 milhão', '2 milhões', '1 thousand replies',
      '1.2K replies', '1.000 respostas', '12 respostas'].map(SlackExportDOM.parseCount));
  assert.deepEqual(counts, [null, null, null, null, null, null, 1000, 12]);
  const result = await collect(page, { count: 1, position: 'current' });
  assert.equal(result.status, 'partial');
  assert.equal(result.threads[0].completeness, 'unknown');
});

test('a quoted permalink cannot replace a missing message timestamp link', async t => {
  const page = await fixturePage({ channelCount: 1 }, ['dom.js']);
  t.after(() => page.close());
  const observed = await page.evaluate(() => {
    const row = document.querySelector('[data-qa="message_container"]');
    row.querySelector('a.c-timestamp').remove();
    const link = document.createElement('a');
    link.href = 'https://example.slack.com/archives/COTHER/p1797006000100000?thread_ts=1797006000.200000';
    link.textContent = 'Other conversation';
    row.querySelector('[data-qa="message-text"]').append(link);
    const message = SlackExportDOM.parseMessage(row);
    const copy = row.cloneNode(true);
    copy.removeAttribute('data-msg-ts');
    return [message.ts, message.thread_ts, message.permalink, message.text, SlackExportDOM.timestampFor(copy)];
  });
  assert.equal(observed[0], '1796000000.100000');
  assert.equal(observed[1], null);
  assert.equal(observed[2], null);
  assert.match(observed[3], /Other conversation/);
  assert.equal(observed[4], null);
});
