'use strict';

// Firefox UI test with invented Slack content and mocked download transport.
// The parser, collector, formatting, and panel code are the production files.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { firefox } = require('playwright');
const { installSlackFixture } = require('./slack-fixture.cjs');

async function main() {
  const artifacts = path.resolve(process.env.EXPORTER_SCREENSHOT_DIR || path.join(__dirname, '../test-artifacts'));
  fs.mkdirSync(artifacts, { recursive: true });
  const browser = await firefox.launch({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/*', route => route.fulfill({
      contentType: 'text/html',
      body: '<!doctype html><html><head><title>Synthetic Slack export test</title></head><body></body></html>',
    }));
    await page.goto('https://app.slack.com/client/TEXAMPLE/C0ATDK81Z9N');
    await page.evaluate(installSlackFixture, { channelCount: 6, replyCount: 2 });
    await page.evaluate(() => {
      const original = Element.prototype.attachShadow;
      // Expose the panel only to test locators; production uses a closed shadow.
      Element.prototype.attachShadow = function (options) {
        return original.call(this, { ...options, mode: 'open' });
      };
      window.downloadMessages = [];
      window.extensionMessageListeners = [];
      window.browser = {
        runtime: {
          sendMessage: async message => {
            window.downloadMessages.push(message);
            return { ok: true, download_id: window.downloadMessages.length };
          },
          onMessage: { addListener: fn => window.extensionMessageListeners.push(fn) },
        },
      };
    });
    const extension = path.resolve(__dirname, '../extension');
    for (const file of ['dom.js', 'export.js', 'collector.js', 'panel.js']) {
      await page.addScriptTag({ path: path.join(extension, file) });
    }
    const panel = page.locator('#slack-thread-exporter-panel');
    assert.equal(await panel.count(), 1);
    assert.match(await panel.locator('#source').innerText(), /fixture-questions/);
    assert.match(await panel.locator('#mode-note').innerText(), /structured question/);
    assert.equal(await panel.locator('#count').inputValue(), '10');
    await page.screenshot({ path: path.join(artifacts, 'panel-empty.png') });

    await panel.locator('[data-count="20"]').click();
    assert.equal(await panel.locator('#count').inputValue(), '20');
    assert.equal(await panel.locator('[data-count="20"]').getAttribute('aria-pressed'), 'true');
    await panel.locator('#count').fill('2');
    await panel.locator('summary').click();
    await panel.locator('#delay').fill('300');
    await panel.locator('#start').click();
    assert.equal(await panel.locator('#stop').isVisible(), true);
    assert.equal(await panel.locator('#count').isDisabled(), true);
    await panel.locator('#minimize').click();
    assert.equal(await panel.locator('.panel').isHidden(), true);
    assert.equal(await panel.locator('#reopen').isVisible(), true);
    await page.waitForFunction(() => window.fixture.opened.length > 0, { timeout: 15000 });
    await page.evaluate(async () => {
      for (const listener of window.extensionMessageListeners) await listener({ type: 'SE_SHOW' });
    });
    assert.equal(await panel.locator('.panel').isVisible(), true);
    await panel.locator('#downloads').waitFor({ state: 'visible', timeout: 30000 });
    assert.match(await panel.locator('#summary').innerText(), /2 \/ 2 threads · 4 replies/);
    assert.match(await panel.locator('#status').innerText(), /Collection finished/);
    assert.equal(await panel.locator('#warning').isHidden(), true);
    assert.doesNotMatch(await panel.locator('.panel').innerText(), /requested_count_collected/);
    assert.equal(await panel.locator('#count').isDisabled(), false);
    await page.screenshot({ path: path.join(artifacts, 'panel-complete.png') });

    await panel.locator('#json').click();
    await panel.locator('#markdown').click();
    const downloads = await page.evaluate(() => window.downloadMessages);
    assert.equal(downloads.length, 2);
    assert.equal(downloads[0].type, 'SE_DOWNLOAD');
    assert.equal(downloads[0].mime, 'application/json');
    assert.equal(downloads[1].mime, 'text/markdown');
    assert.match(downloads[0].filename, /\.json$/);
    assert.match(downloads[1].filename, /\.md$/);
    const data = JSON.parse(downloads[0].text);
    assert.equal(data.selection.requested_count, 2);
    assert.equal(data.counts.captured_threads, 2);
    assert.equal(data.counts.captured_replies, 4);
    assert.equal(data.export_mode, 'questions');
    assert.match(data.threads[0].question.text, /Structured question/);
    assert.match(data.threads[0].answers[0].text, /Answer 1/);
    assert.match(downloads[1].text, /Structured question \/ first captured reply/);
    assert.doesNotMatch(downloads[1].text, /requested_count_collected/);
    const inferredLabel = await page.evaluate(() => {
      const data = JSON.parse(window.downloadMessages[0].text);
      data.threads[0].parent.author_inferred = true;
      return window.SlackExportFormat.toMarkdown(data);
    });
    assert.match(inferredLabel, /inferred from the preceding message header/);
    assert.match(await panel.locator('#status').innerText(), /download requested/);

    await page.addScriptTag({ path: path.join(extension, 'panel.js') });
    assert.equal(await page.locator('#slack-thread-exporter-panel').count(), 1);
    assert.equal(await page.evaluate(() => window.extensionMessageListeners.length), 1);

    // Start again and stop after at least one parent is retained. The UI must
    // reset prior downloads and expose the current partial export afterward.
    await panel.locator('#count').fill('5');
    await panel.locator('#start').click();
    assert.equal(await panel.locator('#downloads').isHidden(), true);
    await page.waitForFunction(() => {
      const root = document.querySelector('#slack-thread-exporter-panel').shadowRoot;
      return /^1 \/ 5 threads/.test(root.querySelector('#summary').textContent);
    }, { timeout: 15000 });
    await panel.locator('#stop').click();
    await panel.locator('#downloads').waitFor({ state: 'visible', timeout: 5000 });
    assert.match(await panel.locator('#status').innerText(), /Collection stopped/);
    await panel.locator('#json').click();
    const stopped = JSON.parse(await page.evaluate(() => window.downloadMessages.at(-1).text));
    assert.equal(stopped.status, 'stopped');
    assert.equal(stopped.selection.requested_count, 5);
    assert.ok(stopped.threads.length >= 1 && stopped.threads.length < 5);
    assert.deepEqual(errors, []);
    console.log('PASS: real Firefox panel with actual DOM parser and collector; presets, custom count, progress, minimize/reopen, completion, Markdown/JSON downloads, duplicate injection, reset, Stop and partial retention.');
    console.log(`Screenshots: ${artifacts} (synthetic messages only).`);
  } finally {
    await browser.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
