'use strict';

// Invented Slack messages, production parser/collector/formatting/panel, and a
// mocked WebExtension transport. Native Firefox entry has a separate test.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { firefox } = require('playwright');
const { installSlackFixture } = require('./slack-fixture.cjs');
const extension = path.resolve(__dirname, '../extension');
const artifactRoot = path.resolve(process.env.EXPORTER_SCREENSHOT_DIR || path.join(os.tmpdir(), 'slack-exporter-ui-smoke'));
let artifacts = artifactRoot;
let locale = 'en';
const catalogs = Object.fromEntries(['en', 'pt_BR'].map(name => [name, JSON.parse(fs.readFileSync(path.join(extension, '_locales', name, 'messages.json'), 'utf8'))]));
const report = { scenarios: [], measurements: [] };
function appText(key, values = []) { const item = catalogs[locale][key] || catalogs.en[key]; assert.ok(item, `Missing catalog key: ${key}`); return item.message.replace(/\$(\d+)/g, (match, n) => String(values[Number(n) - 1] ?? match)); }

async function createPage(browser, { channelId = 'CDEMOQUESTIONS', viewport = { width: 1440, height: 1000 }, runtimeOptions = {}, ...fixtureOptions } = {}) {
  const page = await browser.newPage({ viewport });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/*', route => route.request().isNavigationRequest() ? route.fulfill({ contentType: 'text/html', body: '<!doctype html><html><head><meta charset="utf-8"><title>Synthetic Slack export test</title></head><body></body></html>' }) : route.abort());
  await page.goto(`https://app.slack.com/client/TEXAMPLE/${channelId}`);
  await page.evaluate(installSlackFixture, { channelId, channelCount: 6, replyCount: 2, ...fixtureOptions });
  await page.evaluate(options => {
    const style = document.createElement('style'); style.textContent = '.p-message_pane { width: min(600px, 100vw); }'; document.head.append(style);
    const outside = document.createElement('button'); outside.id = 'outside-focus-target'; outside.textContent = 'Synthetic page focus target'; document.body.prepend(outside); outside.focus();
    const attach = Element.prototype.attachShadow;
    Element.prototype.attachShadow = function (settings) { return attach.call(this, { ...settings, mode: 'open' }); };
    window.__SlackExportAutoload = options.autoload === true;
    window.__SlackExportPageId = 'synthetic-page-1';
    window.mockOptions = options;
    window.downloadMessages = [];
    window.runtimeMessages = [];
    window.runtimeEvents = [];
    window.extensionMessageListeners = [];
    window.storageListeners = [];
    window.preferenceWrites = [];
    window.collectorStarts = [];
    window.progressReports = [];
    window.mockRuntime = { nextId: 0, checkpointActive: 0, checkpointMax: 0, checkpointCompleted: [], endInFlight: false, endCompleted: false };
    window.storageData = {
      'slackExportLayout:TEXAMPLE:CDEMOQUESTIONS': 'questions',
      'slackExportLayout:TEXAMPLE:GDEMOREVIEWS': 'reviews',
      ...options.layouts,
      slackExportJob: options.job || null,
      slackExportPreferences: options.preferences || null,
    };
    Object.defineProperty(window, 'mockJob', { get: () => window.storageData.slackExportJob, set: value => { window.storageData.slackExportJob = value; } });
    const copy = value => value == null ? value : JSON.parse(JSON.stringify(value));
    const wait = ms => new Promise(resolve => setTimeout(resolve, ms || 0));
    window.publishJob = next => {
      const previous = window.mockJob;
      window.mockJob = copy(next);
      for (const listener of window.storageListeners) listener({ slackExportJob: { oldValue: copy(previous), newValue: copy(next) } }, 'local');
    };
    window.browser = {
      i18n: { getUILanguage: () => options.locale === 'pt_BR' ? 'pt-BR' : 'en-US', getMessage: (key, values = []) => (options.catalog[key] || options.english[key])?.message.replace(/\$(\d+)/g, (match, n) => String(values[Number(n) - 1] ?? match)) || '' },
      storage: {
        local: {
          get: async key => { if (window.mockOptions.failPreferencesGet) throw new Error('Synthetic preferences read failure.'); if (window.mockOptions.preferencesDelayMs) await wait(window.mockOptions.preferencesDelayMs); return { [key]: copy(window.storageData[key]) }; },
          remove: async key => { delete window.storageData[key]; },
          set: async values => {
            if (window.mockOptions.failPreferencesSet) throw new Error('Synthetic preferences write failure.');
            window.preferenceWrites.push(copy(values));
            Object.assign(window.storageData, copy(values));
          },
        },
        onChanged: { addListener: listener => window.storageListeners.push(listener) },
      },
      runtime: {
        getURL: () => options.iconURL,
        sendMessage: async message => {
          window.runtimeMessages.push(copy(message)); window.runtimeEvents.push(message.type);
          const config = window.mockOptions;
          if (message.type === 'SE_SAVE_PREFERENCES') {
            if (config.failPreferencesSet) return { ok: false, error: 'Synthetic preferences write failure.' };
            const previous = window.storageData.slackExportPreferences || {};
            const defaults = { count: 10, position: 'latest', mode: 'threads', delayMs: 500, minimized: false };
            const valid = {
              count: value => Number.isInteger(value) && value >= 1 && value <= 1000,
              position: value => ['latest', 'current'].includes(value),
              mode: value => ['threads', 'questions', 'reviews'].includes(value),
              delayMs: value => Number.isInteger(value) && value >= 300 && value <= 5000 && value % 100 === 0,
              minimized: value => typeof value === 'boolean',
            };
            for (const [key, value] of Object.entries(message.patch || {})) if (!valid[key]?.(value)) return { ok: false, error: 'Invalid preference patch.' };
            const preferences = Object.fromEntries(Object.entries(defaults).map(([key, fallback]) => [key, valid[key](previous[key]) ? previous[key] : fallback]));
            Object.assign(preferences, copy(message.patch || {}));
            window.preferenceWrites.push(copy(message.patch));
            window.storageData.slackExportPreferences = preferences;
            return { ok: true, preferences: copy(preferences) };
          }
          if (message.type === 'SE_GET_JOB') {
            const job = copy(window.mockJob);
            if (config.getJobDelayMs) await wait(config.getJobDelayMs);
            if (config.getJobError) return { ok: false, error: config.getJobError };
            return { ok: true, job, retryable: config.retryable === true };
          }
          if (message.type === 'SE_RUN_BEGIN') {
            if (config.beginDelayMs) await wait(config.beginDelayMs);
            if (config.beginError) return { ok: false, error: config.beginError };
            if (window.mockJob && ['running', 'stopping'].includes(window.mockJob.state)) return { ok: false, error: 'A collection is already running.' };
            const id = `run-${++window.mockRuntime.nextId}`;
            window.mockRuntime.endCompleted = false;
            window.publishJob({ id, tabId: 42, pageId: message.pageId, source: copy(message.source), options: copy(message.options), state: 'running', dataset: null, progress: null, updatedAt: new Date().toISOString() });
            return { ok: true, runId: id };
          }
          if (message.type === 'SE_RUN_CHECKPOINT') {
            window.mockRuntime.checkpointActive++;
            window.mockRuntime.checkpointMax = Math.max(window.mockRuntime.checkpointMax, window.mockRuntime.checkpointActive);
            if (config.checkpointDelayMs) await wait(config.checkpointDelayMs);
            window.mockRuntime.checkpointActive--;
            if (config.failCheckpoints) return { ok: false, error: 'Synthetic storage quota failure.' };
            if (window.mockJob?.id !== message.runId) return { ok: false, error: 'Stale collection.' };
            window.publishJob({ ...window.mockJob, dataset: copy(message.dataset), progress: copy(message.progress), updatedAt: new Date().toISOString() });
            window.mockRuntime.checkpointCompleted.push(copy(message));
            return { ok: true };
          }
          if (message.type === 'SE_RUN_END') {
            window.mockRuntime.endInFlight = true;
            if (config.endDelayMs) await wait(config.endDelayMs);
            window.mockRuntime.endInFlight = false; window.mockRuntime.endCompleted = true;
            if (config.failEnd) return { ok: false, error: 'Synthetic final-save failure.' };
            window.publishJob({ ...window.mockJob, state: message.dataset?.stop_reason === 'source_tab_reloaded' ? 'interrupted' : 'finished', dataset: copy(message.dataset), progress: copy(message.progress), error: message.error || null, updatedAt: new Date().toISOString() });
            return { ok: true };
          }
          if (message.type === 'SE_STOP') {
            if (config.stopError) return { ok: false, error: config.stopError };
            if (window.mockJob?.id !== message.runId) return { ok: false, error: 'Stale collection.' };
            window.publishJob({ ...window.mockJob, state: 'stopping' });
            if (config.finishRemoteStop !== false) setTimeout(() => window.publishJob({ ...window.mockJob, state: 'finished', dataset: { ...window.mockJob.dataset, status: 'stopped', stop_reason: 'user_stopped' } }), 250);
            return { ok: true };
          }
          if (message.type === 'SE_CLEAR_JOB') {
            if (config.clearDelayMs) await wait(config.clearDelayMs);
            if (config.clearError) return { ok: false, error: config.clearError };
            if (window.mockJob?.id !== message.runId) return { ok: false, error: 'Stale collection.' };
            window.publishJob(null); return { ok: true };
          }
          if (message.type === 'SE_DOWNLOAD') {
            if (config.downloadDelayMs) await wait(config.downloadDelayMs);
            if (config.downloadError) return { ok: false, error: config.downloadError };
            window.downloadMessages.push(copy(message)); return { ok: true, id: window.downloadMessages.length };
          }
          throw new Error(`Unexpected extension message: ${message.type}`);
        },
        onMessage: { addListener: listener => window.extensionMessageListeners.push(listener) },
      },
    };
  }, { ...runtimeOptions, locale, catalog: catalogs[locale], english: catalogs.en, iconURL: `data:image/svg+xml;base64,${fs.readFileSync(path.join(extension, 'icons/icon.svg')).toString('base64')}` });
  for (const file of ['i18n.js', 'dom.js', 'export.js', 'collector.js', 'checkpoints.js', 'jobs.js', 'panel.js']) {
    if (file === 'panel.js') await page.evaluate(() => {
      const start = window.SlackExportCollector.prototype.start;
      const report = window.SlackExportCollector.prototype.report;
      window.SlackExportCollector.prototype.report = function (...args) { window.progressReports.push({ phase: args[0], detail: args[1] }); return report.apply(this, args); };
      window.SlackExportCollector.prototype.start = function (options) { window.collectorStarts.push({ ...options }); window.runtimeEvents.push('collector-start'); window.activeCollector = this; return start.call(this, options); };
    });
    await page.addScriptTag({ path: path.join(extension, file) });
  }
  return { page, panel: page.locator('#slack-thread-exporter-panel'), errors };
}

async function activeControl(page) { return page.evaluate(() => { const root = document.querySelector('#slack-thread-exporter-panel').shadowRoot; const active = root.activeElement || document.activeElement; return active?.id || active?.tagName.toLowerCase(); }); }
async function assertFocus(page, expected, reason) { assert.equal(await activeControl(page), expected, reason); }
async function send(page, message) { return page.evaluate(async data => { for (const listener of window.extensionMessageListeners) { const answer = listener(data); if (answer !== undefined) return await answer; } return null; }, message); }
async function show(page, takeFocus = true) { await send(page, { type: 'SE_SHOW', focus: takeFocus }); }
async function setFastDelay(panel) { const details = panel.locator('#loading-options'); if (!(await details.evaluate(node => node.open))) await details.locator('summary').click(); await panel.locator('#delay').focus(); await panel.locator('#delay').press('Home'); assert.equal(await panel.locator('#delay').inputValue(), '300'); }
async function waitFinished(page) { await page.waitForFunction(() => { const root = document.querySelector('#slack-thread-exporter-panel').shadowRoot; return window.activeCollector && !window.activeCollector.running && window.mockRuntime.endCompleted && !['running', 'stopping'].includes(root.querySelector('.panel').dataset.state); }, undefined, { timeout: 30000 }); }
async function waitStatus(page, text) { await page.waitForFunction(value => document.querySelector('#slack-thread-exporter-panel').shadowRoot.querySelector('#status').textContent === value, text, { timeout: 10000 }); }
async function download(page, panel) { const count = await page.evaluate(() => window.downloadMessages.length); await panel.locator('#json').click(); await page.waitForFunction(before => window.downloadMessages.length > before, count); return JSON.parse(await page.evaluate(() => window.downloadMessages.at(-1).text)); }
async function openCollectionForm(panel) {
  if (await panel.locator('#form').isHidden()) await panel.locator('#new-collection').click();
}
async function start(panel, count = 1) {
  await openCollectionForm(panel);
  await panel.locator('#count').fill(String(count));
  await setFastDelay(panel);
  await panel.locator('#start').click();
}
async function checkTargets(page, scenario) {
  const measurements = await page.evaluate(() => { const root = document.querySelector('#slack-thread-exporter-panel').shadowRoot; return [...root.querySelectorAll('button,input,summary')].filter(node => node.getClientRects().length).map(node => { const rect = node.getBoundingClientRect(); const label = root.querySelector(`label[for="${node.id}"]`); return { id: node.id || node.tagName.toLowerCase(), width: rect.width, height: rect.height, name: node.getAttribute('aria-label') || root.getElementById(node.getAttribute('aria-labelledby'))?.textContent.trim() || label?.textContent.trim() || node.textContent.trim() }; }); });
  for (const control of measurements) { assert.ok(control.width >= 44 && control.height >= 44, `${scenario}: ${control.id} target is ${control.width}×${control.height}`); assert.ok(control.name, `${control.id} needs a label`); }
  report.measurements.push({ scenario, measurements });
}

async function keyboardAndCollection(browser) {
  const { page, panel, errors } = await createPage(browser, { runtimeOptions: { downloadDelayMs: 300, clearDelayMs: 300 } });
  try {
    assert.equal(await panel.locator('#count').inputValue(), '10');
    assert.equal(await panel.locator('#count-range').inputValue(), '10');
    assert.equal(await panel.locator('#delay').inputValue(), '500');
    assert.equal(await panel.locator('#position-latest').isChecked(), true);
    assert.equal(await panel.locator('#mode-field').isVisible(), false);
    assert.equal(await panel.locator('#mode-note').innerText(), appText('modeQuestions'));
    assert.equal(await panel.locator('#monitor').count(), 0);
    assert.equal(await panel.locator('#markdown').count(), 0);
    assert.equal(await panel.locator('[aria-live="polite"]').count(), 1);
    const edge = await panel.locator('.panel').evaluate(node => { const rect = node.getBoundingClientRect(); return { top: rect.top, right: rect.right, width: rect.width, viewport: innerWidth }; });
    assert.deepEqual(edge, { top: 0, right: 1440, width: 336, viewport: 1440 });
    await assertFocus(page, 'count');
    // A messaging page can redirect unhandled printable keys to its compose box.
    await page.evaluate(() => {
      window.pageKeys = [];
      for (const type of ['keydown', 'keypress', 'keyup']) {
        document.addEventListener(type, event => {
          if (!/^\d$/.test(event.key)) return;
          window.pageKeys.push(event.type);
          if (type === 'keydown') document.querySelector('#outside-focus-target').focus();
        });
      }
    });
    await page.keyboard.press('Control+a');
    await page.keyboard.type('27');
    assert.deepEqual(await page.evaluate(() => window.pageKeys), []);
    await assertFocus(page, 'count');
    assert.equal(await panel.locator('#count').inputValue(), '27');
    await page.locator('#outside-focus-target').focus();
    await page.keyboard.press('3');
    assert.ok(await page.evaluate(() => window.pageKeys.includes('keydown')));
    await panel.locator('#count').fill('10');
    await checkTargets(page, 'initial');
    await page.screenshot({ path: path.join(artifacts, 'panel-initial.png') });
    await page.keyboard.press('Tab'); await assertFocus(page, 'decrease');
    await page.keyboard.press('Enter');
    assert.equal(await panel.locator('#count').inputValue(), '9');
    assert.equal(await panel.locator('#count-range').inputValue(), '9');
    await page.keyboard.press('Tab'); await assertFocus(page, 'count-range');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    assert.equal(await panel.locator('#count').inputValue(), '11');
    await page.keyboard.press('Home');
    assert.equal(await panel.locator('#count').inputValue(), '1');
    await page.keyboard.press('End');
    assert.equal(await panel.locator('#count').inputValue(), '1000');
    await page.keyboard.press('Tab'); await assertFocus(page, 'increase');
    await page.keyboard.press('Space');
    assert.equal(await panel.locator('#count').inputValue(), '1000');
    assert.equal(await panel.locator('#increase').getAttribute('aria-disabled'), 'true');
    await page.keyboard.press('Tab'); await assertFocus(page, 'position-latest');
    await page.keyboard.press('ArrowRight'); assert.equal(await panel.locator('#position-current').isChecked(), true);
    await page.keyboard.press('ArrowLeft'); assert.equal(await panel.locator('#position-latest').isChecked(), true);
    await page.keyboard.press('Tab'); await assertFocus(page, 'summary');
    await page.keyboard.press('Enter'); await page.keyboard.press('Tab'); await assertFocus(page, 'mode-questions');
    await page.keyboard.press('Tab'); await assertFocus(page, 'delay');
    await page.keyboard.press('ArrowRight'); assert.equal(await panel.locator('#delay').inputValue(), '600');
    assert.equal(await panel.locator('#delay-value').innerText(), appText('delayValue', [600]));
    await page.keyboard.press('ArrowLeft'); assert.equal(await panel.locator('#delay').inputValue(), '500');
    await page.keyboard.press('Home'); await page.keyboard.press('Tab'); await assertFocus(page, 'start');
    await page.keyboard.press('Escape'); await assertFocus(page, 'outside-focus-target');
    assert.equal(await panel.locator('#reopen').isVisible(), true);
    await panel.locator('#reopen').focus(); await page.keyboard.press('Enter'); await assertFocus(page, 'start');
    await page.locator('#outside-focus-target').focus(); await page.keyboard.press('Escape');
    assert.equal(await panel.locator('.panel').isVisible(), true);
    await panel.locator('#count').fill('2'); assert.equal(await panel.locator('#count-range').inputValue(), '2'); await panel.locator('#start').focus(); await page.keyboard.press('Enter');
    await assertFocus(page, 'stop'); assert.equal(await panel.locator('#form').isVisible(), false);
    await panel.locator('#downloads').waitFor({ state: 'visible', timeout: 15000 });
    assert.equal(await panel.locator('#stop').isVisible(), true, 'partial download appears while the collector is active');
    assert.equal(await panel.locator('#json').innerText(), appText('downloadPartialExport'));
    await page.screenshot({ path: path.join(artifacts, 'panel-collecting.png') });
    const partial = await download(page, panel);
    assert.equal(partial.status, 'partial'); assert.equal(partial.stop_reason, 'in_progress');
    assert.match(await page.evaluate(() => window.downloadMessages.at(-1).filename), /-partial\.json$/);
    assert.ok(partial.warnings.includes(appText('activeSnapshotWarning')));
    assert.ok(partial.threads.length >= 1);
    await page.locator('#outside-focus-target').focus();
    await waitFinished(page);
    await assertFocus(page, 'outside-focus-target', 'completion must not steal focus after returning to Slack');
    assert.equal(await panel.locator('#status').innerText(), appText('panelReady'));
    assert.equal(await panel.locator('#progress').isVisible(), false);
    assert.equal(await panel.locator('#form').isVisible(), false);
    assert.equal(await panel.locator('#new-collection').getAttribute('aria-expanded'), 'false');
    assert.equal(await panel.locator('#new-collection').isVisible(), true);
    assert.equal(await panel.locator('#detail').isVisible(), false);
    assert.equal(await panel.locator('#summary').innerText(), appText('threadSummary', [2, 2, 4]));
    await page.screenshot({ path: path.join(artifacts, 'panel-complete.png') });
    await panel.locator('#json').focus(); await page.keyboard.press('Enter');
    assert.equal(await panel.locator('#json').getAttribute('aria-busy'), 'true');
    assert.equal(await panel.locator('#json').innerText(), appText('requestingDownload'));
    await panel.locator('#json').evaluate(node => { node.click(); node.click(); });
    await page.waitForFunction(() => window.downloadMessages.length === 2);
    assert.equal(await page.evaluate(() => window.runtimeMessages.filter(item => item.type === 'SE_DOWNLOAD').length), 2);
    await assertFocus(page, 'json');
    const final = JSON.parse(await page.evaluate(() => window.downloadMessages.at(-1).text));
    assert.equal(final.status, 'complete'); assert.equal(final.counts.captured_threads, 2); assert.equal(final.counts.captured_replies, 4);
    assert.doesNotMatch(await page.evaluate(() => window.downloadMessages.at(-1).filename), /-partial\.json$/);
    assert.equal(final.export_mode, 'questions'); assert.match(final.threads[0].question.text, /Structured question/);
    assert.equal(final.threads[0].answers.length, 1);
    assert.equal(await page.evaluate(() => window.runtimeMessages.find(item => item.type === 'SE_RUN_BEGIN').pageId), 'synthetic-page-1');
    assert.equal(await page.evaluate(() => window.runtimeMessages.some(item => /MONITOR|FOCUS_SOURCE/.test(item.type))), false);
    await panel.locator('#new-collection').focus();
    await page.keyboard.press('Enter');
    await assertFocus(page, 'count');
    assert.equal(await panel.locator('#replace-note').isVisible(), true);
    assert.equal(await panel.locator('#json').isVisible(), true);
    assert.equal(await panel.locator('#new-collection').getAttribute('aria-expanded'), 'true');
    await panel.locator('#new-collection').click();
    assert.equal(await panel.locator('#form').isVisible(), false);
    await panel.locator('#clear').focus(); await page.keyboard.press('Enter');
    assert.equal(await panel.locator('#clear').getAttribute('aria-busy'), 'true');
    await panel.locator('#clear').evaluate(node => node.click());
    await page.waitForFunction(() => window.mockJob === null);
    await waitStatus(page, appText('savedExportCleared'));
    assert.equal(await panel.locator('#downloads').isVisible(), false);
    await assertFocus(page, 'count', 'clearing a focused action should return to the first setting');
    assert.equal(await page.evaluate(() => window.runtimeMessages.filter(item => item.type === 'SE_CLEAR_JOB').length), 1);
    await checkTargets(page, 'cleared');
    assert.deepEqual(errors, []);
    report.scenarios.push('Native radio/slider keyboard behavior; local partial and final JSON; immediate busy feedback; Clear; focus safety; no monitor requests');
  } finally { await page.close(); }
}

async function modesAndPreferences(browser) {
  await preferenceRaceRegression(browser);
  const review = await createPage(browser, { channelId: 'GDEMOREVIEWS', channelCount: 2, replyCount: 1 });
  try {
    assert.equal(await review.panel.locator('#mode-field').isVisible(), false);
    assert.equal(await review.panel.locator('#mode-note').innerText(), appText('modeReviews'));
    await start(review.panel); await waitFinished(review.page); const result = await download(review.page, review.panel);
    assert.equal(result.export_mode, 'reviews'); assert.equal(result.selection.mode, 'reviews'); assert.equal(result.threads[0].review_feedback.length, 1);
    assert.deepEqual(review.errors, []);
  } finally { await review.page.close(); }
  const unknown = await createPage(browser, { channelId: 'CUNKNOWN123', channelCount: 2, runtimeOptions: { preferences: { count: 7, position: 'current', mode: 'threads', delayMs: 700, minimized: false, injected: '<script>bad</script>' } } });
  let saved, layout;
  try {
    assert.equal(await unknown.panel.locator('#count').inputValue(), '7');
    assert.equal(await unknown.panel.locator('#count-range').inputValue(), '7');
    assert.equal(await unknown.panel.locator('#position-current').isChecked(), true);
    assert.equal(await unknown.panel.locator('#delay').inputValue(), '700');
    assert.equal(await unknown.panel.locator('#mode-threads').isChecked(), true);
    await unknown.panel.locator('#loading-options summary').click();
    await unknown.panel.locator('#mode-threads').focus(); await unknown.page.keyboard.press('ArrowRight');
    assert.equal(await unknown.panel.locator('#mode-questions').isChecked(), true);
    await start(unknown.panel); await waitFinished(unknown.page); const data = await download(unknown.page, unknown.panel);
    assert.equal(data.selection.mode, 'questions'); assert.equal(data.selection.position, 'current'); assert.equal(data.export_mode, 'questions');
    await unknown.panel.locator('#minimize').click();
    await unknown.page.waitForFunction(() => window.storageData.slackExportPreferences?.minimized === true);
    saved = await unknown.page.evaluate(() => window.storageData.slackExportPreferences);
    assert.deepEqual(Object.keys(saved).sort(), ['count', 'delayMs', 'minimized', 'mode', 'position']);
    assert.equal(saved.delayMs, 300); assert.equal(saved.position, 'current'); assert.equal(saved.mode, 'threads');
    layout = await unknown.page.evaluate(() => window.storageData['slackExportLayout:TEXAMPLE:CUNKNOWN123']);
    assert.equal(layout, 'questions');
    assert.deepEqual(unknown.errors, []);
  } finally { await unknown.page.close(); }
  const restored = await createPage(browser, { channelId: 'CUNKNOWN123', runtimeOptions: { preferences: saved, layouts: { 'slackExportLayout:TEXAMPLE:CUNKNOWN123': layout }, autoload: true } });
  try {
    await assertFocus(restored.page, 'outside-focus-target');
    assert.equal(await restored.panel.locator('#reopen').isVisible(), true);
    await show(restored.page);
    assert.equal(await restored.panel.locator('#count').inputValue(), '1');
    assert.equal(await restored.panel.locator('#count-range').inputValue(), '1');
    assert.equal(await restored.panel.locator('#mode-questions').isChecked(), true);
    await checkTargets(restored.page, 'restored-preferences');
    assert.deepEqual(restored.errors, []);
  } finally { await restored.page.close(); }
  const invalid = await createPage(browser, { runtimeOptions: { preferences: { count: 50000, position: 'bad', mode: 'bad', delayMs: 550, minimized: 'yes' }, autoload: true } });
  try { assert.equal(await invalid.panel.locator('#count').inputValue(), '10'); assert.equal(await invalid.panel.locator('#delay').inputValue(), '500'); assert.equal(await invalid.panel.locator('#position-latest').isChecked(), true); await assertFocus(invalid.page, 'outside-focus-target'); }
  finally { await invalid.page.close(); }
  report.scenarios.push('Remembered review structure, ordinary channels and explicit per-channel layouts, validated local settings and minimized-state restoration');
}

async function preferenceRaceRegression(browser) {
  const stale = await createPage(browser, { runtimeOptions: { preferences: { count: 10, position: 'latest', mode: 'threads', delayMs: 500, minimized: false } } });
  try {
    await stale.page.waitForTimeout(200);
    const newer = { count: 30, position: 'current', mode: 'reviews', delayMs: 1200, minimized: false };
    await stale.page.evaluate(value => { window.storageData.slackExportPreferences = value; for (const listener of window.storageListeners) listener({ slackExportPreferences: { newValue: value } }, 'local'); }, newer);
    await stale.panel.locator('#minimize').click();
    await stale.page.waitForFunction(() => window.storageData.slackExportPreferences.minimized === true);
    assert.deepEqual(await stale.page.evaluate(() => window.storageData.slackExportPreferences), { ...newer, minimized: true }, 'minimizing must preserve newer configuration from another tab');
    await show(stale.page);
    await stale.page.waitForFunction(() => window.storageData.slackExportPreferences.minimized === false);
    assert.deepEqual(await stale.page.evaluate(() => window.runtimeMessages.filter(item => item.type === 'SE_SAVE_PREFERENCES').at(-1).patch), { minimized: false });
    await stale.panel.locator('#count').fill('6');
    await stale.page.waitForFunction(() => window.storageData.slackExportPreferences.count === 6);
    assert.deepEqual(await stale.page.evaluate(() => window.runtimeMessages.filter(item => item.type === 'SE_SAVE_PREFERENCES').at(-1).patch), { count: 6 }, 'editing one control must send only that changed field');
    assert.deepEqual(await stale.page.evaluate(() => window.storageData.slackExportPreferences), { ...newer, count: 6 });
    assert.deepEqual(stale.errors, []);
  } finally { await stale.page.close(); }
  const delayed = await createPage(browser, { runtimeOptions: { autoload: true, preferencesDelayMs: 1200, preferences: { count: 20, position: 'latest', mode: 'threads', delayMs: 500, minimized: true } } });
  try {
    await delayed.panel.locator('#count').fill('6');
    await delayed.page.waitForTimeout(1300);
    assert.equal(await delayed.panel.locator('.panel').isVisible(), true, 'late preferences cannot minimize a panel the user has started editing');
    await assertFocus(delayed.page, 'count');
    assert.equal(await delayed.panel.locator('#count').inputValue(), '6');
    assert.deepEqual(delayed.errors, []);
  } finally { await delayed.page.close(); }
}

async function reattachAndNavigation(browser) {
  const { page, panel, errors } = await createPage(browser, { runtimeOptions: { autoload: true } });
  try {
    await assertFocus(page, 'outside-focus-target', 'automatic injection must not steal Slack focus');
    await show(page); await panel.locator('#minimize').click();
    await page.locator('#outside-focus-target').focus();
    await page.evaluate(() => { document.querySelector('#slack-thread-exporter-panel').remove(); window.fixture.setChannel('GDEMOREVIEWS'); });
    await page.waitForFunction(() => document.querySelector('#slack-thread-exporter-panel')?.isConnected);
    await send(page, { type: 'SE_CONTEXT_CHANGED' });
    assert.equal(await panel.locator('#reopen').isVisible(), true);
    assert.equal(await panel.locator('#mode-note').textContent(), appText('modeReviews'));
    assert.match(await panel.locator('#source').textContent(), /different-channel/);
    await assertFocus(page, 'outside-focus-target');
    await show(page, false); assert.equal(await panel.locator('#reopen').isVisible(), true);
    await page.addScriptTag({ path: path.join(extension, 'panel.js') });
    assert.equal(await page.locator('#slack-thread-exporter-panel').count(), 1);
    assert.equal(await page.evaluate(() => window.extensionMessageListeners.length), 1);
    await show(page); assert.equal(await panel.locator('.panel').isVisible(), true);
    await assertFocus(page, 'count');
    assert.deepEqual(errors, []);
  } finally { await page.close(); }
  const collecting = await createPage(browser);
  try {
    await start(collecting.panel, 5);
    await collecting.panel.locator('#downloads').waitFor({ state: 'visible', timeout: 15000 });
    await collecting.page.locator('#outside-focus-target').focus();
    await collecting.page.evaluate(() => window.fixture.setChannel('COTHER123'));
    await send(collecting.page, { type: 'SE_CONTEXT_CHANGED' });
    await waitFinished(collecting.page);
    await assertFocus(collecting.page, 'outside-focus-target');
    const data = await download(collecting.page, collecting.panel);
    assert.equal(data.status, 'partial'); assert.equal(data.stop_reason, 'channel_changed'); assert.equal(data.source.channel_id, 'CDEMOQUESTIONS');
    assert.ok(data.threads.every(thread => thread.parent.channel_id === 'CDEMOQUESTIONS'));
    assert.equal(await collecting.panel.locator('#mode-threads').isChecked(), true);
    assert.deepEqual(collecting.errors, []);
  } finally { await collecting.page.close(); }
  report.scenarios.push('Autoload/context refresh/duplicate injection reattach without focus or unminimizing; changing channel stops with unmixed partial data');
}

async function persistenceAndLifecycle(browser) {
  await pendingBeginCancellationRegression(browser);
  const { page, panel, errors } = await createPage(browser, { runtimeOptions: { checkpointDelayMs: 200, endDelayMs: 500 } });
  try {
    await panel.locator('#position-current').check(); await start(panel, 2);
    await page.waitForFunction(() => window.mockRuntime.checkpointActive === 1, undefined, { timeout: 15000 });
    await page.evaluate(() => { for (let index = 0; index < 25; index++) window.activeCollector.report('replies', 'Synthetic progress', { queue_probe: index }); });
    await page.waitForFunction(() => window.mockRuntime.endInFlight, undefined, { timeout: 30000 });
    const id = await page.evaluate(() => window.mockJob.id);
    assert.deepEqual(await send(page, { type: 'SE_RUN_STATUS', runId: id }), { ok: true, runId: id, running: true });
    await waitFinished(page);
    assert.deepEqual(await send(page, { type: 'SE_RUN_STATUS', runId: id }), { ok: true, runId: id, running: false });
    const trace = await page.evaluate(() => ({ messages: window.runtimeMessages, events: window.runtimeEvents, max: window.mockRuntime.checkpointMax }));
    assert.equal(trace.max, 1);
    assert.ok(trace.events.indexOf('SE_RUN_BEGIN') < trace.events.indexOf('collector-start'));
    const end = trace.messages.findIndex(item => item.type === 'SE_RUN_END');
    assert.ok(trace.messages.slice(end + 1).every(item => item.type !== 'SE_RUN_CHECKPOINT'));
    assert.equal(trace.messages[end].dataset.threads.length, 2);
    assert.equal(trace.messages[end].dataset.threads.reduce((sum, item) => sum + item.replies.length, 0), 4);
    assert.ok(trace.messages.filter(item => item.progress?.queue_probe != null).length < 25);
    await start(panel, 5); await panel.locator('#downloads').waitFor({ state: 'visible', timeout: 15000 });
    assert.equal((await send(page, { type: 'SE_STOP_RUN', runId: id })).ok, false);
    const current = await page.evaluate(() => window.mockJob.id);
    assert.equal((await send(page, { type: 'SE_STOP_RUN', runId: current })).ok, true);
    await waitFinished(page);
    const stopped = await download(page, panel); assert.equal(stopped.status, 'stopped'); assert.ok(stopped.threads.length < 5);
    assert.ok(stopped.warnings.includes(appText('collector_stopped')), 'an explicit Stop must retain its real user-stop reason');
    await start(panel, 5); await panel.locator('#downloads').waitFor({ state: 'visible', timeout: 15000 });
    const starts = await page.evaluate(() => window.collectorStarts.length);
    await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true })));
    await waitFinished(page);
    await waitStatus(page, appText('recoveredInterrupted'));
    assert.equal(await page.evaluate(() => window.mockJob.state), 'interrupted');
    assert.ok(!(await panel.locator('#warning').innerText()).includes(appText('collector_stopped')), 'pagehide is an interruption, not a user Stop');
    await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })));
    const suspended = await download(page, panel); assert.equal(suspended.status, 'partial'); assert.equal(suspended.stop_reason, 'source_tab_reloaded');
    assert.ok(suspended.warnings.includes(appText('collector_source_reloaded')));
    assert.ok(!JSON.stringify(suspended).includes(appText('collector_stopped')), 'neither export-level nor thread-level warnings may falsely attribute reload to Stop');
    assert.equal(await page.evaluate(() => window.collectorStarts.length), starts, 'returning from BFCache must not resume a collector');
    assert.deepEqual(errors, []);
    report.scenarios.push('Serialized/coalesced checkpoints, live final-save status, END ordering, validated Stop, and BFCache abort without automatic resumption');
  } finally { await page.close(); }
}

async function pendingBeginCancellationRegression(browser) {
  for (const cause of ['stop', 'pagehide']) {
    const { page, panel, errors } = await createPage(browser, { runtimeOptions: { beginDelayMs: 800 } });
    try {
      await page.evaluate(() => { window.jumpClicks = 0; const jump = document.createElement('button'); jump.type = 'button'; jump.dataset.qa = 'jump_to_latest'; jump.textContent = 'Synthetic jump'; jump.addEventListener('click', () => window.jumpClicks++); document.querySelector('.p-message_pane').append(jump); });
      await start(panel, 1);
      assert.equal(await page.evaluate(() => window.collectorStarts.length), 0);
      if (cause === 'stop') await panel.locator('#stop').click();
      else await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true })));
      await page.waitForFunction(() => window.mockRuntime.endCompleted && !document.querySelector('#slack-thread-exporter-panel').shadowRoot.querySelector('#form').hidden);
      assert.equal(await page.evaluate(() => window.collectorStarts.length), 0, `${cause} while BEGIN is pending must not start the collector afterward`);
      assert.equal(await page.evaluate(() => window.jumpClicks), 0, 'cancellation must prevent later Slack clicks');
      const result = await page.evaluate(() => window.mockJob);
      assert.equal(result.dataset.threads.length, 0);
      assert.equal(result.dataset.stop_reason, cause === 'stop' ? 'user_stopped' : 'source_tab_reloaded');
      assert.equal(result.state, cause === 'stop' ? 'finished' : 'interrupted');
      assert.deepEqual(errors, []);
    } finally { await page.close(); }
  }
}

function savedJob(state = 'finished', id = 'saved-run') {
  const source = { workspace_id: 'TEXAMPLE', channel_id: 'CDEMOQUESTIONS', channel_name: 'saved-synthetic-channel', url: 'https://app.slack.com/client/TEXAMPLE/CDEMOQUESTIONS' };
  const message = (ts, text) => ({ id: ts, ts, author: 'Synthetic author', author_id: 'USYNTHETIC', text, permalink: `${source.url}?thread_ts=${ts}`, attachments: [], edited: false });
  return { id, tabId: 7, state, source, options: { count: 2, position: 'current', mode: 'auto', delayMs: 500 }, progress: { phase: 'replies', detail: '<img src=x onerror="bad()"> Original $1 detail', collected: 1, requested: 2, replies: 1 }, updatedAt: '2026-12-07T12:00:00.000Z', error: state === 'interrupted' ? 'Synthetic source tab was closed.' : null,
    dataset: { schema_version: '1.0', exported_at: '2026-12-07T12:00:00.000Z', source, selection: { requested_count: 2, position: 'current', mode: 'auto' }, status: state === 'finished' ? 'complete' : 'partial', stop_reason: state === 'finished' ? 'requested_count_collected' : 'in_progress', warnings: [], threads: [{ parent: message('1796000000.100000', 'Saved summary <script>not executable</script>'), replies: [message('1796000001.200001', 'Saved structured question $1')], expected_replies: 1, completeness: 'complete', warnings: [] }] } };
}

async function recoveryAndRemoteRun(browser) {
  for (const state of ['finished', 'interrupted', 'running']) {
    const { page, panel, errors } = await createPage(browser, { runtimeOptions: { job: savedJob(state), autoload: true } });
    try {
      await panel.locator('#downloads').waitFor({ state: 'visible' });
      await assertFocus(page, 'outside-focus-target');
      assert.equal(await page.evaluate(() => window.collectorStarts.length), 0);
      if (state === 'running') {
        assert.equal(await panel.locator('#status').innerText(), appText('otherRunActive'));
        assert.equal(await panel.locator('#detail').textContent(), '<img src=x onerror="bad()"> Original $1 detail');
        assert.equal(await panel.locator('#detail img').count(), 0);
        assert.equal(await panel.locator('#clear').isVisible(), false);
        const partial = await download(page, panel); assert.equal(partial.status, 'partial');
        await panel.locator('#stop').focus(); await page.keyboard.press('Enter');
        await panel.locator('#stop').evaluate(node => node.click());
        await waitStatus(page, appText('stoppedReady')); await assertFocus(page, 'json');
        assert.equal(await page.evaluate(() => window.runtimeMessages.filter(item => item.type === 'SE_STOP').length), 1);
      } else {
        assert.equal(await panel.locator('#status').innerText(), appText(state === 'interrupted' ? 'recoveredInterrupted' : 'recoveredReady'));
        const data = await download(page, panel); assert.equal(data.status, state === 'interrupted' ? 'partial' : 'complete');
        assert.equal(data.threads[0].parent.text, 'Saved summary <script>not executable</script>');
      }
      assert.equal(await page.evaluate(() => window.fixture.opened.length), 0);
      await panel.locator('#clear').click(); await page.waitForFunction(() => window.mockJob === null);
      assert.equal(await panel.locator('#downloads').isVisible(), false);
      assert.deepEqual(errors, []);
    } finally { await page.close(); }
  }
  report.scenarios.push('Finished/interrupted exports recover without collection; another tab’s active run stays visible, downloadable and stoppable inside this panel');
}

async function failureRetention(browser) {
  const activation = await createPage(browser, { runtimeOptions: { autoload: true } });
  try {
    await send(activation.page, { type: 'SE_SHOW', focus: true, activationWarning: appText('background_activation_unsaved') });
    assert.equal(await activation.panel.locator('#warning').innerText(), appText('background_activation_unsaved'));
    assert.equal(await activation.panel.locator('#start').isEnabled(), true, 'an activation-persistence failure must not block the usable panel');
    await show(activation.page, false);
    assert.equal(await activation.panel.locator('#warning').innerText(), appText('background_activation_unsaved'), 'automatic refresh must retain a real activation warning');
    await show(activation.page);
    assert.equal(await activation.panel.locator('#warning').isVisible(), false, 'a later successful explicit activation clears the old warning');
    assert.deepEqual(activation.errors, []);
  } finally { await activation.page.close(); }
  // Submit in the same event loop turn as the edit, before the preference write.
  const pending = await createPage(browser, { channelCount: 2, runtimeOptions: { failPreferencesSet: true } });
  try {
    await pending.panel.locator('#start:enabled').waitFor();
    await pending.panel.locator('#count').evaluate(input => {
      input.value = '1';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.form.requestSubmit();
    });
    await waitFinished(pending.page);
    await pending.panel.locator('#warning').filter({ hasText: 'Synthetic preferences write failure' }).waitFor();
    assert.equal((await download(pending.page, pending.panel)).threads.length, 1);
    assert.deepEqual(pending.errors, []);
  } finally { await pending.page.close(); }
  const { page, panel, errors } = await createPage(browser, { channelCount: 2, runtimeOptions: { failCheckpoints: true, failEnd: true, failPreferencesSet: true } });
  try {
    // Reproduce a preference failure that arrives BEFORE collection starts.
    await panel.locator('#count').fill('1');
    await setFastDelay(panel);
    await page.waitForFunction(() => document.querySelector('#slack-thread-exporter-panel').shadowRoot.querySelector('#warning').textContent.includes('Synthetic preferences write failure'));
    await panel.locator('#start').click();
    await waitFinished(page);
    assert.ok((await panel.locator('#warning').innerText()).includes(appText('exportSaveFailed', ['Synthetic final-save failure.'])));
    assert.match(await panel.locator('#warning').innerText(), /Synthetic preferences write failure/);
    const preserved = await download(page, panel); assert.equal(preserved.threads.length, 1);
    await page.evaluate(() => { window.mockOptions.beginError = 'Synthetic BEGIN refused.'; });
    await openCollectionForm(panel);
    await panel.locator('#start').click(); await waitStatus(page, appText('beginFailedPrevious'));
    assert.match(await panel.locator('#warning').innerText(), /Synthetic final-save failure/);
    assert.match(await panel.locator('#warning').innerText(), /Synthetic preferences write failure/);
    assert.deepEqual(await download(page, panel), preserved, 'a failed BEGIN must retain the in-memory result');
    await page.evaluate(() => { window.mockOptions.downloadError = 'Synthetic chooser failure.'; });
    await panel.locator('#json').click();
    await page.waitForFunction(() => document.querySelector('#slack-thread-exporter-panel').shadowRoot.querySelector('#warning').textContent.includes('Synthetic chooser failure.'));
    assert.equal(await panel.locator('#downloads').isVisible(), true);
    await page.evaluate(() => { window.mockOptions.clearError = 'Synthetic clear failure.'; });
    await panel.locator('#clear').click();
    await page.waitForFunction(() => document.querySelector('#slack-thread-exporter-panel').shadowRoot.querySelector('#warning').textContent.includes('Synthetic clear failure.'));
    assert.equal(await panel.locator('#downloads').isVisible(), true);
    const replacement = savedJob('running', 'newer-run-in-another-tab');
    await page.evaluate(next => { window.mockOptions.clearError = null; window.publishJob(next); }, replacement);
    await panel.locator('#clear').click();
    await waitStatus(page, appText('otherRunActive'));
    assert.equal(await page.evaluate(() => window.mockJob.id), replacement.id, 'clearing a stale local result must not erase the newer saved run');
    assert.equal(await page.evaluate(() => window.runtimeMessages.filter(item => item.type === 'SE_CLEAR_JOB').at(-1).runId), 'run-1');
    assert.equal(await panel.locator('#stop').isVisible(), true, 'the panel can follow and stop the newer run after explicit Clear');
    assert.deepEqual(errors, []);
  } finally { await page.close(); }
  const race = await createPage(browser, { runtimeOptions: { job: savedJob(), getJobDelayMs: 100, clearDelayMs: 100 } });
  try {
    await race.panel.locator('#downloads').waitFor({ state: 'visible' });
    await show(race.page, false); await race.panel.locator('#clear').click();
    await waitStatus(race.page, appText('savedExportCleared'));
    await race.page.waitForTimeout(250);
    assert.equal(await race.panel.locator('#downloads').isVisible(), false, 'a stale GET cannot restore a cleared export');
    assert.deepEqual(race.errors, []);
  } finally { await race.page.close(); }
  report.scenarios.push('Storage/preferences/download/Clear failures retain captured text; refused BEGIN preserves the prior result; delayed reads cannot revive cleared data');
}

function luminance(color) { return color.match(/[\d.]+/g).slice(0, 3).map(Number).map(value => value / 255).map(value => value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4).reduce((sum, value, index) => sum + value * [.2126, .7152, .0722][index], 0); }
function contrast(a, b) { const left = luminance(a), right = luminance(b); return (Math.max(left, right) + .05) / (Math.min(left, right) + .05); }
async function layout(browser) {
  const { page, panel, errors } = await createPage(browser, { channelId: 'CUNKNOWN123', viewport: { width: 320, height: 640 } });
  try {
    await setFastDelay(panel);
    for (const theme of ['light', 'dark']) {
      await page.emulateMedia({ colorScheme: theme, reducedMotion: theme === 'dark' ? 'reduce' : 'no-preference' });
      const colors = await panel.locator('.panel').evaluate(node => {
        const root = node.getRootNode();
        const style = selector => getComputedStyle(root.querySelector(selector));
        const selected = style('label[for="position-latest"]');
        const header = style('header').backgroundColor;
        const background = getComputedStyle(node).backgroundColor;
        return {
          background,
          pairs: [
            ['heading', header, style('h1').color],
            ['channel', header, style('#source').color],
            ['label', background, style('#count-label').color],
            ['disclosure', background, style('summary').color],
            ['selected', selected.backgroundColor, selected.color],
            ['collect', style('#start').backgroundColor, style('#start').color],
          ],
          transition: getComputedStyle(root.querySelector('label[for="position-latest"]'), '::after').transitionDuration,
        };
      });
      for (const [element, surface, foreground] of colors.pairs) {
        assert.ok(contrast(surface, foreground) >= 4.5, `${theme}: insufficient contrast for ${element}`);
      }
      assert.ok(theme === 'dark' ? luminance(colors.background) < .1 : luminance(colors.background) > .9);
      if (theme === 'dark') assert.ok(colors.transition.split(',').every(value => parseFloat(value) === 0));
      for (const height of [640, 400]) {
        await page.setViewportSize({ width: 320, height });
        for (const selector of ['#count', '#count-range', '#position-current', '#mode-reviews', '#delay', '#start']) {
          await panel.locator(selector).focus();
          const rect = await panel.locator(selector).evaluate(node => { const root = node.getRootNode(); const panel = root.querySelector('.panel').getBoundingClientRect(); const box = node.getBoundingClientRect(); const main = root.querySelector('main'); return { top: panel.top, right: panel.right, bottom: panel.bottom, inputTop: box.top, inputBottom: box.bottom, overflow: main.scrollWidth - main.clientWidth, pageOverflow: document.documentElement.scrollWidth - innerWidth }; });
          assert.equal(rect.top, 0); assert.ok(rect.right <= 321 && rect.bottom <= height + 1); assert.ok(rect.inputTop >= -1 && rect.inputBottom <= height + 1); assert.ok(rect.overflow <= 1 && rect.pageOverflow <= 1);
        }
        await checkTargets(page, `${theme}-320x${height}`);
        await page.screenshot({ path: path.join(artifacts, `panel-${theme}-320x${height}.png`) });
      }
    }
    const icon = panel.locator('#brand-icon');
    await icon.evaluate(image => image.decode());
    assert.ok(await icon.evaluate(image => image.naturalWidth > 0));
    for (const [surface, expected] of [['#ffffff', 'light'], ['#1a1d21', 'dark'], ['transparent', 'light dark']]) {
      await page.evaluate(color => {
        document.querySelector('.p-message_pane').style.backgroundColor = color;
        globalThis.SlackExportPanel.refresh();
      }, surface);
      assert.equal(await panel.evaluate(host => host.style.colorScheme), expected);
    }
    assert.deepEqual(errors, []);
    report.scenarios.push('Channel appearance, light/dark contrast, icon loading, 44px targets, keyboard reachability and 320×400/640 layouts');
  } finally { await page.close(); }
}

async function main() {
  fs.mkdirSync(artifactRoot, { recursive: true });
  const localeFilter = process.env.EXPORTER_UI_LANGUAGE;
  const selected = process.env.EXPORTER_UI_SCENARIO;
  const scenarios = { keyboard: keyboardAndCollection, modes: modesAndPreferences, reattach: reattachAndNavigation, persistence: persistenceAndLifecycle, recovery: recoveryAndRemoteRun, failure: failureRetention, layout };
  if (selected && !scenarios[selected]) throw new Error(`Unknown scenario ${selected}`);
  if (localeFilter && !catalogs[localeFilter]) throw new Error(`Unknown locale ${localeFilter}`);
  const browser = await firefox.launch({ headless: true, ...(process.env.FIREFOX_PATH ? { executablePath: process.env.FIREFOX_PATH } : {}) });
  try {
    for (const current of localeFilter ? [localeFilter] : ['en', 'pt_BR']) {
      locale = current; artifacts = path.join(artifactRoot, locale); fs.mkdirSync(artifacts, { recursive: true });
      for (const [name, scenario] of Object.entries(scenarios)) { if (selected && selected !== name) continue; const before = report.scenarios.length; await scenario(browser); for (let index = before; index < report.scenarios.length; index++) report.scenarios[index] = `[${locale}] ${report.scenarios[index]}`; }
    }
    fs.writeFileSync(path.join(artifactRoot, 'ui-test-report.json'), JSON.stringify(report, null, 2));
    console.log(`PASS: ${report.scenarios.length} Firefox panel scenarios with the production collector/parser/formatter.`);
    for (const item of report.scenarios) console.log(`- ${item}`);
    console.log(`Screenshots: ${artifactRoot} (synthetic messages only).`);
  } finally { await browser.close(); }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
