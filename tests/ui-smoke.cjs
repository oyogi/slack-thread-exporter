'use strict';

// Firefox regression test with invented Slack content. The DOM parser,
// collector, formatter, and panel are production files; only the WebExtension
// message transport is mocked. A separate toolbar test covers real injection.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { firefox } = require('playwright');
const { installSlackFixture } = require('./slack-fixture.cjs');

const extension = path.resolve(__dirname, '../extension');
const artifactRoot = path.resolve(process.env.EXPORTER_SCREENSHOT_DIR || path.join(os.tmpdir(), 'slack-exporter-ui-smoke'));
let artifacts = artifactRoot;
let activeLocale = 'en';
const catalogs = Object.fromEntries(['en', 'pt_BR'].map(locale => [locale, JSON.parse(fs.readFileSync(path.join(extension, '_locales', locale, 'messages.json'), 'utf8'))]));
function appText(key, substitutions = []) {
  const entry = catalogs[activeLocale][key] || catalogs.en[key];
  assert.ok(entry, `Missing test catalog key: ${key}`);
  return entry.message.replace(/\$(\d+)/g, (match, index) => String(substitutions[Number(index) - 1] ?? match));
}
const report = { scenarios: [], controlMeasurements: [] };

async function createPage(browser, { channelId = 'C0ATDK81Z9N', viewport = { width: 1440, height: 1000 }, runtimeOptions = {}, ...fixtureOptions } = {}) {
  const page = await browser.newPage({ viewport });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/*', route => {
    if (route.request().isNavigationRequest()) return route.fulfill({
      contentType: 'text/html',
      body: '<!doctype html><html><head><meta charset="utf-8"><title>Synthetic Slack export test</title></head><body></body></html>',
    });
    return route.abort();
  });
  await page.goto(`https://app.slack.com/client/TEXAMPLE/${channelId}`);
  await page.evaluate(installSlackFixture, { channelId, channelCount: 6, replyCount: 2, ...fixtureOptions });
  await page.evaluate(options => {
    // Keep the invented page responsive, so overflow measurements expose panel
    // problems instead of the fixture's fixed desktop Slack columns.
    const style = document.createElement('style');
    style.textContent = '.p-message_pane { width: min(600px, 100vw); }';
    document.head.append(style);
    const outside = document.createElement('button');
    outside.id = 'outside-focus-target';
    outside.textContent = 'Synthetic page focus target';
    document.body.prepend(outside);
    outside.focus();

    const original = Element.prototype.attachShadow;
    // Expose the panel only to test locators; production retains a closed root.
    Element.prototype.attachShadow = function (options) {
      return original.call(this, { ...options, mode: 'open' });
    };
    window.downloadMessages = [];
    window.runtimeMessages = [];
    window.runtimeEvents = [];
    window.extensionMessageListeners = [];
    window.mockOptions = options;
    window.mockJob = options.job || null;
    window.mockRuntime = { nextId: 0, checkpointActive: 0, checkpointMax: 0, checkpointCompleted: [], endInFlight: false, endCompleted: false };
    window.collectorStarts = [];
    const wait = ms => new Promise(resolve => setTimeout(resolve, ms || 0));
    const copy = value => value == null ? value : JSON.parse(JSON.stringify(value));
    window.browser = {
      i18n: {
        getUILanguage: () => options.locale === 'pt_BR' ? 'pt-BR' : 'en-US',
        getMessage: (key, substitutions = []) => {
          const entry = options.catalog[key] || options.englishCatalog[key];
          return entry ? entry.message.replace(/\$(\d+)/g, (match, index) => String(substitutions[Number(index) - 1] ?? match)) : '';
        },
      },
      runtime: {
        sendMessage: async message => {
          window.runtimeMessages.push(copy(message));
          window.runtimeEvents.push(message.type);
          const config = window.mockOptions;
          if (message.type === 'SE_GET_JOB') {
            const job = copy(window.mockJob);
            if (config.getJobDelayMs) await wait(config.getJobDelayMs);
            return { ok: true, job };
          }
          if (message.type === 'SE_RUN_BEGIN') {
            if (config.beginError) return { ok: false, error: config.beginError };
            if (window.mockJob && ['running', 'stopping'].includes(window.mockJob.state)) return { ok: false, error: 'A collection is already running.' };
            const id = `run-${++window.mockRuntime.nextId}`;
            window.mockRuntime.endCompleted = false;
            window.mockJob = { id, tabId: 42, source: copy(message.source), options: copy(message.options), state: 'running', dataset: null, progress: null, updatedAt: new Date().toISOString() };
            return { ok: true, runId: id };
          }
          if (message.type === 'SE_RUN_CHECKPOINT') {
            window.mockRuntime.checkpointActive += 1;
            window.mockRuntime.checkpointMax = Math.max(window.mockRuntime.checkpointMax, window.mockRuntime.checkpointActive);
            if (config.checkpointDelayMs) await wait(config.checkpointDelayMs);
            window.mockRuntime.checkpointActive -= 1;
            if (config.failCheckpoints) return { ok: false, error: 'Synthetic storage quota failure.' };
            if (window.mockJob?.id !== message.runId) return { ok: false, error: 'Stale collection.' };
            window.mockJob.dataset = copy(message.dataset);
            window.mockJob.progress = copy(message.progress);
            window.mockRuntime.checkpointCompleted.push(copy(message));
            return { ok: true };
          }
          if (message.type === 'SE_RUN_END') {
            window.mockRuntime.endInFlight = true;
            if (config.endDelayMs) await wait(config.endDelayMs);
            window.mockRuntime.endInFlight = false;
            window.mockRuntime.endCompleted = true;
            if (config.failEnd) return { ok: false, error: 'Synthetic final-save failure.' };
            window.mockJob = { ...window.mockJob, state: 'finished', dataset: copy(message.dataset), progress: copy(message.progress), error: message.error || null };
            return { ok: true };
          }
          if (message.type === 'SE_OPEN_MONITOR') {
            if (config.monitorDelayMs) await wait(config.monitorDelayMs);
            return config.failMonitor ? { ok: false, error: 'Synthetic tab-open failure.' } : { ok: true };
          }
          if (message.type === 'SE_DOWNLOAD') {
            if (config.downloadDelayMs) await wait(config.downloadDelayMs);
            window.downloadMessages.push(copy(message));
            return { ok: true, download_id: window.downloadMessages.length };
          }
          return { ok: false, error: `Unexpected test message: ${message.type}` };
        },
        onMessage: { addListener: fn => window.extensionMessageListeners.push(fn) },
      },
    };
  }, { ...runtimeOptions, locale: activeLocale, catalog: catalogs[activeLocale], englishCatalog: catalogs.en });
  for (const file of ['i18n.js', 'dom.js', 'export.js', 'collector.js', 'checkpoints.js', 'panel.js']) {
    if (file === 'panel.js') await page.evaluate(() => {
      // Observe ordering without replacing the production collection behavior.
      const start = window.SlackExportCollector.prototype.start;
      const report = window.SlackExportCollector.prototype.report;
      window.progressReports = [];
      window.SlackExportCollector.prototype.report = function (...args) {
        window.progressReports.push({ phase: args[0], detail: args[1] });
        return report.apply(this, args);
      };
      window.SlackExportCollector.prototype.start = function (options) {
        window.collectorStarts.push({ ...options });
        window.runtimeEvents.push('collector-start');
        window.activeCollector = this;
        return start.call(this, options);
      };
    });
    await page.addScriptTag({ path: path.join(extension, file) });
  }
  const panel = page.locator('#slack-thread-exporter-panel');
  assert.equal(await panel.count(), 1, 'exactly one exporter should be injected');
  return { page, panel, errors };
}

async function activeControl(page) {
  return page.evaluate(() => {
    const root = document.querySelector('#slack-thread-exporter-panel').shadowRoot;
    const focused = root.activeElement;
    return focused ? focused.id || focused.tagName.toLowerCase() : document.activeElement?.id || document.activeElement?.tagName.toLowerCase();
  });
}

async function assertFocus(page, expected, reason) {
  assert.equal(await activeControl(page), expected, reason);
}

async function showFromToolbar(page) {
  await page.evaluate(async () => {
    for (const listener of window.extensionMessageListeners) await listener({ type: 'SE_SHOW' });
  });
}

async function sendToPanel(page, message) {
  return page.evaluate(async data => {
    for (const listener of window.extensionMessageListeners) {
      const response = listener(data);
      if (response !== undefined) return await response;
    }
    return null;
  }, message);
}

async function checkTargets(page, scenario) {
  const measurements = await page.evaluate(() => {
    const root = document.querySelector('#slack-thread-exporter-panel').shadowRoot;
    return [...root.querySelectorAll('button, input, select, summary')].filter(element => element.getClientRects().length && getComputedStyle(element).visibility !== 'hidden').map(element => {
      const rect = element.getBoundingClientRect();
      const explicitLabel = root.querySelector(`label[for="${element.id}"]`);
      return {
        control: element.id || element.tagName.toLowerCase(),
        width: rect.width,
        height: rect.height,
        name: element.getAttribute('aria-label') || explicitLabel?.textContent.trim() || element.textContent.trim(),
      };
    });
  });
  for (const item of measurements) {
    assert.ok(item.width >= 44 && item.height >= 44, `${scenario}: ${item.control} target is ${item.width}×${item.height}px; expected at least 44×44`);
    assert.ok(item.name, `${scenario}: ${item.control} needs an accessible label`);
  }
  report.controlMeasurements.push({ scenario, measurements });
}

async function setFastDelay(panel) {
  const details = panel.locator('details');
  if (!(await details.evaluate(element => element.open))) await details.locator('summary').click();
  await panel.locator('#delay').fill('300');
}

async function collectAndDownload(panel, page, count = 1, keepPageFocus = false) {
  await panel.locator('#count').fill(String(count));
  await setFastDelay(panel);
  await panel.locator('#start').click();
  if (keepPageFocus) await page.locator('#outside-focus-target').focus();
  await panel.locator('#downloads').waitFor({ state: 'visible', timeout: 30000 });
  if (keepPageFocus) await assertFocus(page, 'outside-focus-target', 'finishing must not steal focus after the user returns to Slack');
  await panel.locator('#json').click();
  return JSON.parse(await page.evaluate(() => window.downloadMessages.at(-1).text));
}

async function keyboardAndCollection(browser) {
  const { page, panel, errors } = await createPage(browser, { runtimeOptions: { monitorDelayMs: 600, downloadDelayMs: 300 } });
  try {
    assert.match(await panel.locator('#source').innerText(), /fixture-questions/);
    assert.equal(await panel.locator('#count').inputValue(), '10');
    assert.equal(await panel.locator('#position').inputValue(), 'latest');
    assert.equal(await panel.locator('[data-count]').count(), 0, 'count presets should be removed');
    assert.equal(await panel.locator('#mode').isVisible(), false, 'known question channel should use automatic layout');
    assert.equal(await panel.locator('#status').getAttribute('role'), 'status');
    assert.equal(await panel.locator('[aria-live="polite"]').count(), 1, 'status updates should have one polite live region');
    assert.equal(await panel.locator('#mode-note').innerText(), appText('modeQuestions'));
    assert.equal(await panel.locator('#title').innerText(), appText('appTitle'));
    assert.equal(await panel.locator('#start').innerText(), appText('collect'));
    assert.equal(await panel.locator('#markdown').count(), 0);
    const edge = await panel.locator('.panel').evaluate(element => { const box = element.getBoundingClientRect(); return { top: box.top, right: box.right, width: box.width, viewport: innerWidth, corner: getComputedStyle(element).borderTopRightRadius }; });
    assert.equal(edge.top, 0);
    assert.equal(edge.right, edge.viewport);
    assert.equal(edge.width, 336);
    assert.equal(edge.corner, '0px');
    await assertFocus(page, 'count', 'opening should focus the first setting');
    await checkTargets(page, 'initial');
    await page.screenshot({ path: path.join(artifacts, 'panel-initial.png') });

    await page.keyboard.press('Tab');
    await assertFocus(page, 'position', 'Tab should reach the start-position setting');
    await page.keyboard.press('Tab');
    await assertFocus(page, 'summary', 'the hidden automatic-mode selector must not enter the tab order');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Tab');
    await assertFocus(page, 'delay', 'keyboard users can reveal and edit loading delay');
    await panel.locator('#delay').fill('300');
    await page.keyboard.press('Tab');
    await assertFocus(page, 'start', 'Tab should reach the primary action');
    const outline = await panel.locator('#start').evaluate(element => ({ style: getComputedStyle(element).outlineStyle, width: parseFloat(getComputedStyle(element).outlineWidth) }));
    assert.ok(outline.style !== 'none' && outline.width >= 2, 'keyboard focus should have a visible outline');
    await page.keyboard.press('Escape');
    assert.equal(await panel.locator('.panel').isVisible(), false);
    assert.equal(await panel.locator('#reopen').isVisible(), true);
    await assertFocus(page, 'outside-focus-target', 'minimizing should restore prior page focus');
    await checkTargets(page, 'minimized');
    await panel.locator('#reopen').focus();
    await page.keyboard.press('Enter');
    await assertFocus(page, 'start', 'reopening should restore the last usable panel control');

    await page.locator('#outside-focus-target').focus();
    await page.keyboard.press('Escape');
    assert.equal(await panel.locator('.panel').isVisible(), true, 'Escape outside the exporter must leave it open');
    await panel.locator('#count').fill('2');
    await panel.locator('#start').focus();
    await page.keyboard.press('Enter');
    assert.equal(await panel.locator('#stop').isVisible(), true);
    assert.equal(await panel.locator('#count').isDisabled(), true);
    assert.equal(await panel.locator('#position').isVisible(), false, 'running state should keep configuration out of the way');
    await assertFocus(page, 'stop', 'starting with keyboard should focus Stop');
    assert.equal(await panel.locator('#monitor').getAttribute('aria-busy'), 'true');
    assert.equal(await panel.locator('#monitor').innerText(), appText('openingProgress'));
    await panel.locator('#monitor').evaluate(button => { button.click(); button.click(); });
    assert.equal(await page.evaluate(() => window.runtimeMessages.filter(message => message.type === 'SE_OPEN_MONITOR').length), 1, 'opening feedback must also prevent duplicate requests');
    await checkTargets(page, 'collecting');
    await page.screenshot({ path: path.join(artifacts, 'panel-collecting.png') });
    await page.keyboard.press('Escape');
    await assertFocus(page, 'reopen', 'minimize should restore the button that reopened the panel');
    await page.waitForFunction(() => window.fixture.opened.length > 0, undefined, { timeout: 15000 });
    await showFromToolbar(page);
    assert.equal(await panel.locator('.panel').isVisible(), true);
    await assertFocus(page, 'stop', 'toolbar reopen while running should restore Stop');
    await page.waitForFunction(() => {
      const root = document.querySelector('#slack-thread-exporter-panel').shadowRoot;
      const latest = window.progressReports.at(-1);
      return latest && ['opening', 'replies', 'scrolling'].includes(latest.phase) && !root.querySelector('#detail').hidden && root.querySelector('#detail').textContent === latest.detail;
    }, undefined, { timeout: 10000 });
    assert.equal(await panel.locator('#detail').getAttribute('aria-live'), null, 'phase detail must not introduce noisy live announcements');
    await page.screenshot({ path: path.join(artifacts, 'panel-detail.png') });
    await panel.locator('#downloads').waitFor({ state: 'visible', timeout: 30000 });
    assert.equal(await panel.locator('#summary').innerText(), appText('threadSummary', [2, 2, 4]));
    assert.equal(await panel.locator('#status').innerText(), appText('panelReady'));
    assert.equal(await panel.locator('#detail').isVisible(), false, 'a finished export must not keep stale loading detail');
    assert.equal(await panel.locator('#warning').isVisible(), false);
    assert.equal(await panel.locator('#count').isDisabled(), false);
    await assertFocus(page, 'json', 'completion should move focused Stop to the first download');
    await checkTargets(page, 'complete');
    await page.screenshot({ path: path.join(artifacts, 'panel-complete.png') });

    await panel.locator('#json').focus();
    await page.keyboard.press('Enter');
    assert.equal(await panel.locator('#json').getAttribute('aria-busy'), 'true');
    assert.equal(await panel.locator('#json').innerText(), appText('requestingDownload'));
    assert.equal(await panel.locator('#status').innerText(), appText('requestingDownload'));
    await panel.locator('#json').evaluate(button => { button.click(); button.click(); });
    await page.waitForFunction(() => window.downloadMessages.length === 1);
    assert.equal(await page.evaluate(() => window.runtimeMessages.filter(message => message.type === 'SE_DOWNLOAD').length), 1, 'busy downloads must ignore duplicate activation');
    assert.equal(await panel.locator('#json').getAttribute('aria-busy'), null);
    assert.equal(await panel.locator('#json').innerText(), appText('downloadExport'));
    await assertFocus(page, 'json', 'download feedback must keep keyboard focus');
    await page.evaluate(() => { window.mockOptions.downloadDelayMs = 0; });
    const downloads = await page.evaluate(() => window.downloadMessages);
    assert.equal(downloads.length, 1);
    assert.equal(downloads[0].type, 'SE_DOWNLOAD');
    assert.equal(downloads[0].mime, 'application/json');
    assert.match(downloads[0].filename, /\.json$/);
    const data = JSON.parse(downloads[0].text);
    assert.equal(data.selection.requested_count, 2);
    assert.equal(data.selection.mode, 'auto');
    assert.equal(data.counts.captured_threads, 2);
    assert.equal(data.counts.captured_replies, 4);
    assert.equal(data.export_mode, 'questions');
    assert.match(data.threads[0].question.text, /Structured question/);
    assert.match(data.threads[0].answers[0].text, /Answer 1/);
    assert.equal(await panel.locator('#status').innerText(), appText('downloadRequested'));

    await page.addScriptTag({ path: path.join(extension, 'panel.js') });
    assert.equal(await page.locator('#slack-thread-exporter-panel').count(), 1);
    assert.equal(await page.evaluate(() => window.extensionMessageListeners.length), 1);

    // Begin a new run, then stop after at least one parent was captured. Old
    // downloads must reset and the stopped run must remain exportable.
    await panel.locator('#count').fill('5');
    await panel.locator('#start').click();
    assert.equal(await panel.locator('#downloads').isVisible(), false);
    await page.waitForFunction(() => {
      const root = document.querySelector('#slack-thread-exporter-panel').shadowRoot;
      return root.querySelector('#progress').value === 1 && root.querySelector('#progress').max === 5;
    }, undefined, { timeout: 15000 });
    await panel.locator('#stop').focus();
    await page.keyboard.press('Space');
    await panel.locator('#downloads').waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(await panel.locator('#status').innerText(), appText('stoppedReady'));
    await panel.locator('#json').click();
    const stopped = JSON.parse(await page.evaluate(() => window.downloadMessages.at(-1).text));
    assert.equal(stopped.status, 'stopped');
    assert.equal(stopped.selection.requested_count, 5);
    assert.ok(stopped.threads.length >= 1 && stopped.threads.length < 5);
    await checkTargets(page, 'stopped');
    assert.deepEqual(errors, []);
    report.scenarios.push('Known question channel: keyboard and Escape, phase detail without noisy announcements, immediate busy feedback, duplicate-action prevention, complete exports, and Stop retention');
  } finally { await page.close(); }
}

async function channelModes(browser) {
  const review = await createPage(browser, { channelId: 'C0C4AKT9ZDK', channelCount: 2, replyCount: 1 });
  try {
    assert.equal(await review.panel.locator('#mode').isVisible(), false);
    assert.equal(await review.panel.locator('#mode-note').innerText(), appText('modeReviews'));
    const data = await collectAndDownload(review.panel, review.page, 1, true);
    assert.equal(data.selection.mode, 'auto');
    assert.equal(data.export_mode, 'reviews');
    assert.ok(data.threads[0].task.text);
    assert.equal(data.threads[0].review_feedback.length, 1);
    assert.deepEqual(review.errors, []);
    report.scenarios.push('Known review channel selects the review structure automatically');
  } finally { await review.page.close(); }

  const unknown = await createPage(browser, { channelId: 'CUNKNOWN123', channelCount: 2, replyCount: 2 });
  try {
    assert.equal(await unknown.panel.locator('#mode').isVisible(), true);
    assert.equal(await unknown.panel.locator('#mode').inputValue(), 'threads');
    await unknown.panel.locator('#mode').selectOption('questions');
    const data = await collectAndDownload(unknown.panel, unknown.page);
    assert.equal(data.selection.mode, 'questions');
    assert.equal(data.export_mode, 'questions');
    assert.equal(data.threads[0].answers.length, 1);
    await checkTargets(unknown.page, 'unknown-channel');
    assert.deepEqual(unknown.errors, []);
    report.scenarios.push('Unknown channel shows a plain-thread default and a working structure fallback');
  } finally { await unknown.page.close(); }
}

function luminance(color) {
  const channels = color.match(/[\d.]+/g).slice(0, 3).map(Number).map(value => value / 255).map(value => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
  return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
}

function contrast(a, b) {
  const left = luminance(a), right = luminance(b);
  return (Math.max(left, right) + 0.05) / (Math.min(left, right) + 0.05);
}

async function smallViewports(browser) {
  const { page, panel, errors } = await createPage(browser, { viewport: { width: 320, height: 640 }, channelId: 'CUNKNOWN123', channelCount: 2 });
  try {
    await setFastDelay(panel);
    for (const scheme of ['light', 'dark']) {
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: scheme === 'dark' ? 'reduce' : 'no-preference' });
      const colors = await panel.locator('.panel').evaluate(element => {
        const root = element.getRootNode();
        return { background: getComputedStyle(element).backgroundColor, text: getComputedStyle(root.querySelector('h1')).color, muted: getComputedStyle(root.querySelector('#count-note')).color, transition: getComputedStyle(root.querySelector('#start')).transitionDuration };
      });
      assert.ok(contrast(colors.background, colors.text) >= 4.5, `${scheme}: text must retain readable contrast`);
      assert.ok(contrast(colors.background, colors.muted) >= 4.5, `${scheme}: small hints must retain readable contrast`);
      assert.ok(scheme === 'dark' ? luminance(colors.background) < 0.1 : luminance(colors.background) > 0.9, `${scheme}: browser theme preference should change the actual surface`);
      if (scheme === 'dark') assert.ok(colors.transition.split(',').every(value => parseFloat(value) === 0), 'reduced motion must disable control transitions');
      for (const height of [640, 400]) {
      await page.setViewportSize({ width: 320, height });
      for (const selector of ['#count', '#position', '#mode', '#delay', '#start']) {
        await panel.locator(selector).focus();
        const layout = await panel.locator(selector).evaluate(element => {
          const root = element.getRootNode();
          const panel = root.querySelector('.panel');
          const box = panel.getBoundingClientRect();
          const focused = element.getBoundingClientRect();
          return {
            panel: { left: box.left, right: box.right, top: box.top, bottom: box.bottom },
            focused: { left: focused.left, right: focused.right, top: focused.top, bottom: focused.bottom },
            panelOverflow: panel.scrollWidth - panel.clientWidth,
            contentOverflow: root.querySelector('main').scrollWidth - root.querySelector('main').clientWidth,
            pageOverflow: document.documentElement.scrollWidth - innerWidth,
          };
        });
        assert.ok(layout.panel.left >= -1 && layout.panel.right <= 321, `${height}px view: panel must fit horizontally`);
        assert.ok(layout.panel.top >= -1 && layout.panel.bottom <= height + 1, `${height}px view: panel must fit vertically`);
        assert.ok(layout.focused.left >= -1 && layout.focused.right <= 321, `${selector}: focused control must fit horizontally`);
        assert.ok(layout.focused.top >= -1 && layout.focused.bottom <= height + 1, `${selector}: focused control must scroll into view`);
        assert.ok(layout.panelOverflow <= 1, `${height}px view: panel must not scroll horizontally (${layout.panelOverflow}px overflow)`);
        assert.ok(layout.contentOverflow <= 1, `${height}px view: scrollable content must not overflow horizontally`);
        assert.ok(layout.pageOverflow <= 1, `${height}px view: exporter must not add document overflow (${layout.pageOverflow}px overflow)`);
      }
      await checkTargets(page, `${scheme}-320×${height}`);
      await page.screenshot({ path: path.join(artifacts, `panel-${scheme}-320x${height}.png`) });
      }
    }
    assert.deepEqual(errors, []);
    report.scenarios.push('Light/dark and reduced motion at 320×640 and 320×400: readable contrast, focused controls reachable, 44px targets, no horizontal overflow');
  } finally { await page.close(); }
}

async function persistenceAndRemoteStop(browser) {
  const { page, panel, errors } = await createPage(browser, { runtimeOptions: { checkpointDelayMs: 200, endDelayMs: 400, monitorDelayMs: 350 } });
  try {
    await panel.locator('#position').selectOption('current');
    await panel.locator('#count').fill('2');
    await setFastDelay(panel);
    await panel.locator('#start').click();
    await page.waitForFunction(() => window.mockRuntime.checkpointActive === 1, undefined, { timeout: 15000 });
    await page.evaluate(() => {
      // Real collector snapshots, emitted quickly enough to exercise coalescing.
      for (let index = 0; index < 25; index++) window.activeCollector.report('replies', 'Collecting messages and replies…', { queue_probe: index });
    });
    // Later real progress may supersede the probe before a throttled save.
    await page.waitForFunction(() => window.mockRuntime.checkpointCompleted.length > 0, undefined, { timeout: 5000 });
    const trace = await page.evaluate(() => ({ events: window.runtimeEvents, starts: window.collectorStarts, max: window.mockRuntime.checkpointMax, probeCount: window.runtimeMessages.filter(message => message.progress?.queue_probe != null).length }));
    assert.ok(trace.events.indexOf('SE_RUN_BEGIN') < trace.events.indexOf('collector-start'));
    assert.ok(trace.events.indexOf('collector-start') < trace.events.indexOf('SE_OPEN_MONITOR'), 'collector must start before the monitor tab opens');
    assert.equal(trace.starts[0].position, 'current', 'the source tab preserves current-position selection');
    assert.equal(trace.max, 1, 'only one checkpoint may be in flight');
    assert.ok(trace.probeCount < 25, 'bursts of progress must coalesce instead of enqueueing every snapshot');
    await page.waitForFunction(() => window.mockRuntime.endInFlight, undefined, { timeout: 30000 });
    const id = await page.evaluate(() => window.mockJob.id);
    assert.equal(await page.evaluate(() => window.activeCollector.running), false);
    assert.deepEqual(await sendToPanel(page, { type: 'SE_RUN_STATUS', runId: id }), { ok: true, runId: id, running: true }, 'the panel remains alive while saving the final result');
    await panel.locator('#downloads').waitFor({ state: 'visible', timeout: 5000 });
    assert.deepEqual(await sendToPanel(page, { type: 'SE_RUN_STATUS', runId: id }), { ok: true, runId: id, running: false });
    const messages = await page.evaluate(() => window.runtimeMessages);
    const ending = messages.findIndex(message => message.type === 'SE_RUN_END');
    assert.ok(ending > 0);
    assert.ok(messages.slice(ending + 1).every(message => message.type !== 'SE_RUN_CHECKPOINT'), 'no checkpoint may overtake END');
    assert.equal(messages[ending].dataset.threads.length, 2);
    assert.equal(messages[ending].dataset.threads.reduce((sum, thread) => sum + thread.replies.length, 0), 4, 'END must carry the final replies even when intermediate snapshots coalesce');
    assert.equal(messages[ending].dataset.status, 'complete');
    assert.equal(await panel.locator('#monitor').isVisible(), true);

    await panel.locator('#count').fill('5');
    await panel.locator('#start').click();
    await page.waitForFunction(() => { const progress = document.querySelector('#slack-thread-exporter-panel').shadowRoot.querySelector('#progress'); return progress.value === 1 && progress.max === 5; }, undefined, { timeout: 15000 });
    const nextId = await page.evaluate(() => window.mockJob.id);
    assert.equal((await sendToPanel(page, { type: 'SE_STOP_RUN', runId: id })).ok, false, 'a stale run ID cannot stop the current collection');
    assert.equal((await sendToPanel(page, { type: 'SE_RUN_STATUS', runId: nextId })).running, true);
    const stoppedQuickly = await page.evaluate(async runId => {
      for (const listener of window.extensionMessageListeners) {
        const response = listener({ type: 'SE_STOP_RUN', runId });
        if (response !== undefined) return { reply: await response, beforeEnd: !window.mockRuntime.endCompleted };
      }
    }, nextId);
    assert.deepEqual(stoppedQuickly.reply, { ok: true });
    assert.equal(stoppedQuickly.beforeEnd, true, 'remote Stop must acknowledge before final saving finishes');
    await panel.locator('#downloads').waitFor({ state: 'visible', timeout: 5000 });
    await panel.locator('#json').click();
    assert.equal(JSON.parse(await page.evaluate(() => window.downloadMessages.at(-1).text)).status, 'stopped');
    assert.deepEqual(errors, []);
    report.scenarios.push('Persistent run protocol: same-tab start before monitor, coalesced serialized checkpoints, flush before END, live status through final save, and validated immediate remote Stop');
  } finally { await page.close(); }
}

async function persistenceFailures(browser) {
  const { page, panel, errors } = await createPage(browser, { channelCount: 2, runtimeOptions: { failCheckpoints: true, failEnd: true, failMonitor: true } });
  try {
    await panel.locator('#count').fill('1');
    await setFastDelay(panel);
    await panel.locator('#start').click();
    await page.waitForFunction(expected => document.querySelector('#slack-thread-exporter-panel').shadowRoot.querySelector('#warning').textContent.includes(expected), appText('autosaveFailed', ['Synthetic storage quota failure.']), { timeout: 15000 });
    await panel.locator('#downloads').waitFor({ state: 'visible', timeout: 30000 });
    assert.ok((await panel.locator('#warning').innerText()).includes(appText('exportSaveFailed', ['Synthetic final-save failure.'])));
    assert.ok((await panel.locator('#warning').innerText()).includes(appText('monitorOpenFailed', ['Synthetic tab-open failure.'])));
    await panel.locator('#json').click();
    const preserved = JSON.parse(await page.evaluate(() => window.downloadMessages.at(-1).text));
    assert.equal(preserved.threads.length, 1, 'failed saving must not discard the in-memory result');
    const before = await page.evaluate(() => window.collectorStarts.length);
    await page.evaluate(() => { window.mockOptions.beginError = 'Synthetic begin refused.'; });
    await panel.locator('#count').fill('2');
    await panel.locator('#start').click();
    await page.waitForFunction(expected => document.querySelector('#slack-thread-exporter-panel').shadowRoot.querySelector('#status').textContent === expected, appText('beginFailedPrevious'));
    assert.equal(await page.evaluate(() => window.collectorStarts.length), before, 'failed BEGIN must not start the collector');
    await panel.locator('#json').click();
    assert.deepEqual(JSON.parse(await page.evaluate(() => window.downloadMessages.at(-1).text)), preserved, 'a refused new collection must retain the previous result');
    assert.deepEqual(errors, []);
    report.scenarios.push('Saving/open-monitor failures stay visible, collected text stays downloadable, and a refused BEGIN preserves the previous export');
  } finally { await page.close(); }
}

function savedDataset() {
  const message = (ts, text) => ({ id: ts, ts, author: 'Synthetic author', author_id: 'USYNTHETIC', text, permalink: `https://app.slack.com/client/TEXAMPLE/C0ATDK81Z9N?thread_ts=${ts}`, attachments: [], edited: false });
  return {
    schema_version: '1.0', exported_at: '2026-12-06T12:00:00.000Z',
    source: { workspace_id: 'TEXAMPLE', channel_id: 'C0ATDK81Z9N', channel_name: 'saved-synthetic-channel', url: 'https://app.slack.com/client/TEXAMPLE/C0ATDK81Z9N' },
    selection: { requested_count: 1, position: 'current', mode: 'auto' }, status: 'complete', stop_reason: 'requested_count_collected', warnings: [],
    threads: [{ parent: message('1796000000.100000', 'Saved summary'), replies: [message('1796000001.200001', 'Saved structured question')], expected_replies: 1, completeness: 'complete', warnings: [] }],
  };
}

async function savedRecovery(browser) {
  for (const state of ['finished', 'interrupted', 'running']) {
    const job = { id: 'saved-run', tabId: 7, state, dataset: savedDataset(), options: { count: 1, position: 'current', mode: 'auto', delayMs: 900 }, source: savedDataset().source, error: state === 'interrupted' ? 'Synthetic source tab was closed.' : null };
    const { page, panel, errors } = await createPage(browser, { runtimeOptions: { job } });
    try {
      if (state === 'running') {
        await page.waitForFunction(expected => document.querySelector('#slack-thread-exporter-panel').shadowRoot.querySelector('#status').textContent === expected, appText('otherRunActive'));
        assert.equal(await panel.locator('#downloads').isVisible(), false, 'an active run from another tab must not be adopted');
      } else {
        await panel.locator('#downloads').waitFor({ state: 'visible', timeout: 5000 });
        assert.equal(await panel.locator('#status').innerText(), appText(state === 'interrupted' ? 'recoveredInterrupted' : 'recoveredReady'));
        if (state === 'interrupted') assert.match(await panel.locator('#warning').innerText(), /source tab was closed/);
        await panel.locator('#json').click();
        const data = JSON.parse(await page.evaluate(() => window.downloadMessages.at(-1).text));
        assert.equal(data.threads[0].parent.text, 'Saved summary');
        assert.equal(data.status, state === 'interrupted' ? 'partial' : 'complete');
      }
      assert.equal(await page.evaluate(() => window.collectorStarts.length), 0, 'opening saved data must never resume collection');
      assert.equal(await page.evaluate(() => window.fixture.opened.length), 0);
      assert.equal(await page.evaluate(() => window.runtimeMessages.some(message => message.type === 'SE_RUN_BEGIN')), false);
      await panel.locator('#monitor').click();
      assert.equal(await page.evaluate(() => window.runtimeMessages.filter(message => message.type === 'SE_OPEN_MONITOR').length), 1);
      assert.deepEqual(errors, []);
    } finally { await page.close(); }
  }
  report.scenarios.push('Saved finished/interrupted exports recover without execution; an active run in another tab is only linked to its monitor');
}

async function monitorAppearance(browser) {
  const page = await browser.newPage({ viewport: { width: 1100, height: 850 } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const snapshot = savedDataset();
  snapshot.status = 'partial';
  snapshot.selection.requested_count = 10;
  const detail = appText('collector_reading_replies', [1, 10, 1, '/1']);
  const job = { id: 'visual-run', tabId: 7, state: 'running', source: snapshot.source, options: { count: 10 }, dataset: snapshot, progress: { phase: 'replies', detail, collected: 1, requested: 10, replies: 1 }, updatedAt: '2026-12-07T12:00:00.000Z' };
  try {
    await page.route('https://exporter.example/**', route => {
      const name = new URL(route.request().url()).pathname.replace(/^\//, '');
      if (!['monitor.html', 'monitor.css', 'monitor.js', 'i18n.js', 'export.js'].includes(name)) return route.abort();
      const type = name.endsWith('.css') ? 'text/css' : name.endsWith('.js') ? 'application/javascript' : 'text/html';
      return route.fulfill({ contentType: type, body: fs.readFileSync(path.join(extension, name)) });
    });
    await page.addInitScript(({ catalog, english, locale, job }) => {
      window.monitorJob = job;
      window.monitorDownloads = [];
      window.browser = {
        i18n: { getUILanguage: () => locale === 'pt_BR' ? 'pt-BR' : 'en-US', getMessage: (key, values = []) => (catalog[key] || english[key])?.message.replace(/\$(\d+)/g, (match, index) => String(values[Number(index) - 1] ?? match)) || '' },
        runtime: { sendMessage: async message => {
          if (message.type === 'SE_GET_JOB') return { ok: true, job: window.monitorJob };
          if (message.type === 'SE_DOWNLOAD') { await new Promise(resolve => setTimeout(resolve, 300)); window.monitorDownloads.push(message); return { ok: true }; }
          return { ok: true };
        } },
        storage: { onChanged: { addListener() {} } },
      };
    }, { catalog: catalogs[activeLocale], english: catalogs.en, locale: activeLocale, job });
    await page.goto('https://exporter.example/monitor.html');
    await page.locator('#detail').waitFor({ state: 'visible' });
    assert.equal(await page.locator('#detail').innerText(), detail);
    assert.equal(await page.locator('#status').innerText(), appText('collectingMessages'));
    for (const scheme of ['light', 'dark']) {
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
      for (const width of [1100, 320]) {
        await page.setViewportSize({ width, height: width === 320 ? 640 : 850 });
        const surface = await page.evaluate(() => ({ background: getComputedStyle(document.documentElement).backgroundColor, color: getComputedStyle(document.documentElement).color, detail: getComputedStyle(document.querySelector('#detail')).color, overflow: document.documentElement.scrollWidth - innerWidth }));
        assert.ok(contrast(surface.background, surface.color) >= 4.5);
        assert.ok(contrast(surface.background, surface.detail) >= 4.5);
        assert.ok(surface.overflow <= 1, 'monitor must fit a narrow viewport without horizontal scrolling');
        const controls = await page.locator('button:visible').evaluateAll(elements => elements.map(element => { const box = element.getBoundingClientRect(); return { id: element.id, width: box.width, height: box.height, transition: getComputedStyle(element).transitionDuration }; }));
        assert.ok(controls.every(control => control.width >= 44 && control.height >= 44));
        assert.ok(controls.every(control => control.transition.split(',').every(value => parseFloat(value) === 0)));
        await page.screenshot({ path: path.join(artifacts, `monitor-${scheme}-${width}.png`), fullPage: true });
      }
    }
    await page.locator('#json').focus();
    await page.keyboard.press('Enter');
    assert.equal(await page.locator('#json').getAttribute('aria-busy'), 'true');
    assert.equal(await page.locator('#json').innerText(), appText('requestingDownload'));
    await page.locator('#json').evaluate(button => button.click());
    await page.waitForFunction(() => window.monitorDownloads.length === 1);
    assert.equal(await page.locator('#json').getAttribute('aria-busy'), 'false');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'json');
    const exported = JSON.parse(await page.evaluate(() => window.monitorDownloads[0].text));
    assert.equal(exported.status, 'partial');
    assert.equal(exported.threads[0].parent.text, 'Saved summary');
    assert.deepEqual(errors, []);
    report.scenarios.push('Monitor light/dark, reduced motion and narrow layout: live phase detail, readable contrast, 44px actions, immediate download feedback and preserved partial JSON');
  } finally { await page.close(); }
}

async function main() {
  fs.mkdirSync(artifactRoot, { recursive: true });
  const localeFilter = process.env.EXPORTER_UI_LANGUAGE;
  if (localeFilter && !['en', 'pt_BR'].includes(localeFilter)) throw new Error('EXPORTER_UI_LANGUAGE must be en or pt_BR.');
  const scenario = process.env.EXPORTER_UI_SCENARIO;
  if (scenario && !['keyboard', 'modes', 'layout', 'persistence', 'recovery', 'monitor'].includes(scenario)) throw new Error('EXPORTER_UI_SCENARIO must be keyboard, modes, layout, persistence, recovery, or monitor.');
  const browser = await firefox.launch({ headless: true, ...(process.env.FIREFOX_PATH ? { executablePath: process.env.FIREFOX_PATH } : {}) });
  try {
    for (const locale of localeFilter ? [localeFilter] : ['en', 'pt_BR']) {
      activeLocale = locale;
      artifacts = path.join(artifactRoot, locale);
      fs.mkdirSync(artifacts, { recursive: true });
      const firstScenario = report.scenarios.length;
      if (!scenario || scenario === 'keyboard') await keyboardAndCollection(browser);
      if (!scenario || scenario === 'modes') await channelModes(browser);
      if (!scenario || scenario === 'layout') await smallViewports(browser);
      if (!scenario || scenario === 'persistence') { await persistenceAndRemoteStop(browser); await persistenceFailures(browser); }
      if (!scenario || scenario === 'recovery') await savedRecovery(browser);
      if (!scenario || scenario === 'monitor') await monitorAppearance(browser);
      for (let index = firstScenario; index < report.scenarios.length; index++) report.scenarios[index] = `[${locale}] ${report.scenarios[index]}`;
    }
    fs.writeFileSync(path.join(artifactRoot, 'ui-test-report.json'), JSON.stringify(report, null, 2));
    console.log(`PASS: ${report.scenarios.length} Firefox UI/accessibility scenarios with actual DOM parser, collector, and formatter.`);
    for (const scenario of report.scenarios) console.log(`- ${scenario}`);
    console.log(`Screenshots and measurements: ${artifactRoot} (synthetic messages only).`);
  } finally { await browser.close(); }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
