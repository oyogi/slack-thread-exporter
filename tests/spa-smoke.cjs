'use strict';
// Synthetic SPA integration. Runs on about:blank so no Slack workspace or
// network access is required. A test-only location adapter simulates pushState.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const { installSlackFixture } = require('./slack-fixture.cjs');
const extension = path.resolve(__dirname, '../extension');

async function main() {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || chromium.executablePath(),
    headless: true, args: ['--no-sandbox'],
  });
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  try {
    await page.goto('about:blank');
    await page.setContent('<!doctype html><html><head><meta charset="utf-8"></head><body></body></html>');
    const catalog = JSON.parse(fs.readFileSync(path.join(extension, '_locales/en/messages.json'), 'utf8'));
    await page.evaluate(catalog => {
      const listeners = [];
      const records = { saved: null, previous: [], downloads: [], prefs: { count: 10, position: 'latest', mode: 'threads', delayMs: 500, minimized: false }, routeEvents: [] };
      const layouts = { 'slackExportLayout:TEXAMPLE:CDEMOQUESTIONS': 'questions' };
      globalThis.syntheticRecords = records;
      globalThis.__SlackExportPageId = 'invented-bootstrap-page';
      globalThis.testSlackLocation = { href: 'https://app.slack.com/client/TEXAMPLE/CDEMOQUESTIONS', pathname: '/client/TEXAMPLE/CDEMOQUESTIONS' };
      function move(url) {
        const next = new URL(url, testSlackLocation.href);
        testSlackLocation.href = next.href;
        testSlackLocation.pathname = next.pathname;
      }
      history.pushState = (_state, _title, url) => move(url);
      history.replaceState = (_state, _title, url) => move(url);
      const attach = Element.prototype.attachShadow;
      Element.prototype.attachShadow = function(options) { return attach.call(this, { ...options, mode: 'open' }); };
      window.browser = {
        i18n: { getUILanguage: () => 'en-US', getMessage(key, values = []) {
          const message = catalog[key]?.message || '';
          return message.replace(/\$(\d+)/g, (_, number) => String(values[Number(number) - 1] || ''));
        } },
        runtime: { id: 'slack-thread-exporter@oyogi', getURL: name => `https://invalid-assets.test/${name}`,
          onMessage: { addListener(listener) { listeners.push(listener); } },
          async sendMessage(message) {
            if (message.type === 'SE_PAGE_READY') return { ok: true };
            if (message.type === 'SE_ROUTE_CHANGED') {
              records.routeEvents.push(message.route);
              for (const listener of listeners) await listener({ type: 'SE_CONTEXT_CHANGED' }, { id: this.id });
              return { ok: true };
            }
            if (message.type === 'SE_GET_JOB') return { ok: true, job: records.saved };
            if (message.type === 'SE_SAVE_PREFERENCES') { Object.assign(records.prefs, message.patch); return { ok: true, preferences: records.prefs }; }
            if (message.type === 'SE_RUN_BEGIN') {
              records.previous.push({ source: message.source, options: message.options });
              return { ok: true, runId: `invented-run-${records.previous.length}` };
            }
            if (message.type === 'SE_RUN_CHECKPOINT') return { ok: true };
            if (message.type === 'SE_RUN_END') {
              records.saved = { id: message.runId, state: 'finished', dataset: message.dataset, source: message.dataset.source, options: records.previous.at(-1).options, updatedAt: new Date().toISOString() };
              return { ok: true };
            }
            if (message.type === 'SE_DOWNLOAD') { records.downloads.push(message); return { ok: true, id: records.downloads.length }; }
            if (message.type === 'SE_CLEAR_JOB') { records.saved = null; return { ok: true }; }
            return { ok: false, error: `Unexpected action ${message.type}` };
          } },
        storage: { local: {
          async get(key) { return { [key]: key === 'slackExportPreferences' ? records.prefs : layouts[key] }; },
          async set(values) { Object.assign(layouts, values); },
          async remove(key) { delete layouts[key]; },
        }, onChanged: { addListener() {} } },
      };
    }, catalog);
    await page.evaluate(installSlackFixture, { channelId: 'CDEMOQUESTIONS', channelCount: 2, replyCount: 1 });
    for (const file of ['bootstrap.js', 'i18n.js', 'dom.js', 'export.js', 'collector.js', 'checkpoints.js', 'jobs.js', 'panel.js']) {
      const source = fs.readFileSync(path.join(extension, file), 'utf8');
      // Only in tests: the real content scripts run at app.slack.com and use
      // the real Location object. No network traffic or pages from Slack here.
      await page.addScriptTag({ content: `(() => { const location = globalThis.testSlackLocation;\n${source}\n})();` });
    }
    const root = '#slack-thread-exporter-panel';
    const start = page.locator(`${root} #start`);
    await page.waitForFunction(() => !document.querySelector('#slack-thread-exporter-panel').shadowRoot.querySelector('#start').disabled);
    assert.equal(await page.locator(root).count(), 1);
    assert.equal(await page.locator(`${root} #mode-note`).textContent(), 'Questions + answers');

    // Simulate a route changing before Slack replaces the prior channel DOM.
    await page.evaluate(() => history.pushState({}, '', '/client/TEXAMPLE/GDEMOREVIEWS'));
    await page.waitForFunction(() => document.querySelector('#slack-thread-exporter-panel').shadowRoot.querySelector('#start').disabled);
    assert.match(await page.locator(`${root} #status`).textContent(), /Waiting for Slack/);
    // Hydrate the new channel without a reload or toolbar action.
    await page.evaluate(installSlackFixture, { channelId: 'GDEMOREVIEWS', channelCount: 2, replyCount: 1 });
    await page.waitForFunction(() => !document.querySelector('#slack-thread-exporter-panel').shadowRoot.querySelector('#start').disabled);
    assert.equal(await page.locator(`${root} #mode-threads`).isChecked(), true);
    await page.locator(`${root} #loading-options summary`).click();
    await page.locator(`${root} #mode-reviews`).check();
    assert.equal(await page.locator(`${root} #mode-note`).textContent(), 'Tasks + review feedback');
    await page.locator(`${root} #loading-options summary`).click();
    await page.locator(`${root} #count`).fill('1');
    await page.locator(`${root} #position-current`).check();
    await start.click();
    await page.locator(`${root} #downloads`).waitFor({ state: 'visible', timeout: 20000 });
    await page.locator(`${root} #json`).click();
    await page.waitForFunction(() => syntheticRecords.downloads.length === 1);
    let exports = await page.evaluate(() => syntheticRecords.downloads.map(item => JSON.parse(item.text)));
    assert.equal(exports.length, 1);
    assert.equal(exports[0].source.channel_id, 'GDEMOREVIEWS');
    assert.equal(exports[0].export_mode, 'reviews');

    // Switch back and export again: the same panel remains live and gets
    // a fresh channel context, without reinjection or page reload.
    await page.evaluate(() => history.pushState({}, '', '/client/TEXAMPLE/CDEMOQUESTIONS'));
    await page.evaluate(installSlackFixture, { channelId: 'CDEMOQUESTIONS', channelCount: 2, replyCount: 2 });
    await page.waitForFunction(() => document.querySelector('#slack-thread-exporter-panel').shadowRoot.querySelector('#mode-note').textContent === 'Questions + answers');
    await page.waitForFunction(() => !document.querySelector('#slack-thread-exporter-panel').shadowRoot.querySelector('#start').disabled);
    await page.locator(`${root} #new-collection`).click();
    await start.click();
    await page.waitForFunction(() => window.syntheticRecords.previous.length === 2);
    await page.waitForFunction(() => window.syntheticRecords.saved?.id === 'invented-run-2', { timeout: 20000 });
    await page.locator(`${root} #json`).click();
    await page.waitForFunction(() => syntheticRecords.downloads.length === 2);
    exports = await page.evaluate(() => syntheticRecords.downloads.map(item => JSON.parse(item.text)));
    assert.equal(exports.length, 2);
    assert.equal(exports[1].source.channel_id, 'CDEMOQUESTIONS');
    assert.equal(exports[1].export_mode, 'questions');
    assert.equal(await page.locator(root).count(), 1);
    const routes = await page.evaluate(() => syntheticRecords.routeEvents);
    assert.deepEqual(routes, ['/client/TEXAMPLE/GDEMOREVIEWS', '/client/TEXAMPLE/CDEMOQUESTIONS']);
    console.log('PASS: SPA navigation, pending-channel guard, same-panel collection in two channels, and JSON exports.');
  } finally { await page.close(); await browser.close(); }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
