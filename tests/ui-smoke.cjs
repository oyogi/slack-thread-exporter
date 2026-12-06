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
const artifacts = path.resolve(process.env.EXPORTER_SCREENSHOT_DIR || path.join(os.tmpdir(), 'slack-exporter-ui-smoke'));
const report = { scenarios: [], controlMeasurements: [] };

async function createPage(browser, { channelId = 'C0ATDK81Z9N', viewport = { width: 1440, height: 1000 }, ...fixtureOptions } = {}) {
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
  await page.evaluate(() => {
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
  for (const file of ['dom.js', 'export.js', 'collector.js', 'panel.js']) await page.addScriptTag({ path: path.join(extension, file) });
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
  const { page, panel, errors } = await createPage(browser);
  try {
    assert.match(await panel.locator('#source').innerText(), /fixture-questions/);
    assert.equal(await panel.locator('#count').inputValue(), '10');
    assert.equal(await panel.locator('#position').inputValue(), 'latest');
    assert.equal(await panel.locator('[data-count]').count(), 0, 'count presets should be removed');
    assert.equal(await panel.locator('#mode').isVisible(), false, 'known question channel should use automatic layout');
    assert.equal(await panel.locator('#status').getAttribute('role'), 'status');
    assert.equal(await panel.locator('[aria-live="polite"]').count(), 1, 'status updates should have one polite live region');
    assert.match(await panel.locator('#mode-note').innerText(), /question/i);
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
    await checkTargets(page, 'collecting');
    await page.screenshot({ path: path.join(artifacts, 'panel-collecting.png') });
    await page.keyboard.press('Escape');
    await assertFocus(page, 'reopen', 'minimize should restore the button that reopened the panel');
    await page.waitForFunction(() => window.fixture.opened.length > 0, undefined, { timeout: 15000 });
    await showFromToolbar(page);
    assert.equal(await panel.locator('.panel').isVisible(), true);
    await assertFocus(page, 'stop', 'toolbar reopen while running should restore Stop');
    await panel.locator('#downloads').waitFor({ state: 'visible', timeout: 30000 });
    assert.match(await panel.locator('#summary').innerText(), /2 \/ 2 threads · 4 replies/);
    assert.match(await panel.locator('#status').innerText(), /finished|complete|ready/i);
    assert.equal(await panel.locator('#warning').isVisible(), false);
    assert.equal(await panel.locator('#count').isDisabled(), false);
    await assertFocus(page, 'markdown', 'completion should move focused Stop to the first download');
    await checkTargets(page, 'complete');
    await page.screenshot({ path: path.join(artifacts, 'panel-complete.png') });

    await panel.locator('#json').focus();
    await page.keyboard.press('Enter');
    await panel.locator('#markdown').focus();
    await page.keyboard.press('Enter');
    const downloads = await page.evaluate(() => window.downloadMessages);
    assert.equal(downloads.length, 2);
    assert.equal(downloads[0].type, 'SE_DOWNLOAD');
    assert.equal(downloads[0].mime, 'application/json');
    assert.equal(downloads[1].mime, 'text/markdown');
    assert.match(downloads[0].filename, /\.json$/);
    assert.match(downloads[1].filename, /\.md$/);
    const data = JSON.parse(downloads[0].text);
    assert.equal(data.selection.requested_count, 2);
    assert.equal(data.selection.mode, 'auto');
    assert.equal(data.counts.captured_threads, 2);
    assert.equal(data.counts.captured_replies, 4);
    assert.equal(data.export_mode, 'questions');
    assert.match(data.threads[0].question.text, /Structured question/);
    assert.match(data.threads[0].answers[0].text, /Answer 1/);
    assert.match(downloads[1].text, /Structured question \/ first captured reply/);
    assert.doesNotMatch(downloads[1].text, /requested_count_collected/);
    assert.match(await panel.locator('#status').innerText(), /download requested/i);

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
      return /^1 \/ 5 threads/.test(root.querySelector('#summary').textContent);
    }, undefined, { timeout: 15000 });
    await panel.locator('#stop').focus();
    await page.keyboard.press('Space');
    await panel.locator('#downloads').waitFor({ state: 'visible', timeout: 5000 });
    assert.match(await panel.locator('#status').innerText(), /stopped/i);
    await panel.locator('#json').click();
    const stopped = JSON.parse(await page.evaluate(() => window.downloadMessages.at(-1).text));
    assert.equal(stopped.status, 'stopped');
    assert.equal(stopped.selection.requested_count, 5);
    assert.ok(stopped.threads.length >= 1 && stopped.threads.length < 5);
    await checkTargets(page, 'stopped');
    assert.deepEqual(errors, []);
    report.scenarios.push('Known question channel: keyboard order, focus restoration, Escape scope, progress, minimize/reopen, complete exports, reinjection, and Stop retention');
  } finally { await page.close(); }
}

async function channelModes(browser) {
  const review = await createPage(browser, { channelId: 'C0C4AKT9ZDK', channelCount: 2, replyCount: 1 });
  try {
    assert.equal(await review.panel.locator('#mode').isVisible(), false);
    assert.match(await review.panel.locator('#mode-note').innerText(), /review/i);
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

async function smallViewports(browser) {
  const { page, panel, errors } = await createPage(browser, { viewport: { width: 320, height: 640 }, channelId: 'CUNKNOWN123', channelCount: 2 });
  try {
    await setFastDelay(panel);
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
            pageOverflow: document.documentElement.scrollWidth - innerWidth,
          };
        });
        assert.ok(layout.panel.left >= -1 && layout.panel.right <= 321, `${height}px view: panel must fit horizontally`);
        assert.ok(layout.panel.top >= -1 && layout.panel.bottom <= height + 1, `${height}px view: panel must fit vertically`);
        assert.ok(layout.focused.left >= -1 && layout.focused.right <= 321, `${selector}: focused control must fit horizontally`);
        assert.ok(layout.focused.top >= -1 && layout.focused.bottom <= height + 1, `${selector}: focused control must scroll into view`);
        assert.ok(layout.panelOverflow <= 1, `${height}px view: panel must not scroll horizontally (${layout.panelOverflow}px overflow)`);
        assert.ok(layout.pageOverflow <= 1, `${height}px view: exporter must not add document overflow (${layout.pageOverflow}px overflow)`);
      }
      await checkTargets(page, `320×${height}`);
      await page.screenshot({ path: path.join(artifacts, `panel-320x${height}.png`) });
    }
    assert.deepEqual(errors, []);
    report.scenarios.push('320px narrow and 320×400 zoom-like viewport: focused controls remain reachable, targets remain 44px, no horizontal overflow');
  } finally { await page.close(); }
}

async function main() {
  fs.mkdirSync(artifacts, { recursive: true });
  const scenario = process.env.EXPORTER_UI_SCENARIO;
  if (scenario && !['keyboard', 'modes', 'layout'].includes(scenario)) throw new Error('EXPORTER_UI_SCENARIO must be keyboard, modes, or layout.');
  const browser = await firefox.launch({ headless: true, ...(process.env.FIREFOX_PATH ? { executablePath: process.env.FIREFOX_PATH } : {}) });
  try {
    if (!scenario || scenario === 'keyboard') await keyboardAndCollection(browser);
    if (!scenario || scenario === 'modes') await channelModes(browser);
    if (!scenario || scenario === 'layout') await smallViewports(browser);
    fs.writeFileSync(path.join(artifacts, 'ui-test-report.json'), JSON.stringify(report, null, 2));
    console.log(`PASS: ${report.scenarios.length} Firefox UI/accessibility scenarios with actual DOM parser, collector, and formatter.`);
    for (const scenario of report.scenarios) console.log(`- ${scenario}`);
    console.log(`Screenshots and measurements: ${artifacts} (synthetic messages only).`);
  } finally { await browser.close(); }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
