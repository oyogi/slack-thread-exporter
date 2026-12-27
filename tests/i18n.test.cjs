'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');

const extension = path.resolve(__dirname, '../extension');
const catalogs = Object.fromEntries(['en', 'pt_BR'].map(locale => [locale,
  JSON.parse(fs.readFileSync(path.join(extension, '_locales', locale, 'messages.json'), 'utf8')),
]));
const source = name => fs.readFileSync(path.join(extension, name), 'utf8');
const files = fs.readdirSync(extension).filter(name => /\.(?:js|html)$/.test(name));
const manifest = JSON.parse(source('manifest.json'));

function slots(value) {
  return [...new Set([...String(value).replace(/\$\$/g, '').matchAll(/\$(\d+)/g)].map(match => Number(match[1])))].sort((a, b) => a - b);
}

function staticReferences() {
  const references = [];
  for (const filename of files) {
    const contents = source(filename);
    for (const match of contents.matchAll(/\bt\s*\(\s*(["'`])([A-Za-z0-9_@]+)\1/g)) {
      references.push({ key: match[2], filename, kind: 'call' });
    }
    // Includes attributes inside the panel's static HTML template.
    for (const match of contents.matchAll(/data-i18n(?:-[a-z-]+)?\s*=\s*(["'])([A-Za-z0-9_@]+)\1/g)) {
      references.push({ key: match[2], filename, kind: 'attribute' });
    }
  }
  for (const match of source('manifest.json').matchAll(/__MSG_([A-Za-z0-9_@]+)__/g)) {
    references.push({ key: match[1], filename: 'manifest.json', kind: 'manifest' });
  }
  return references.filter(reference => !reference.key.startsWith('@@'));
}

function literalFallbacks() {
  const entries = [];
  const pattern = /\bt\s*\(\s*(["'])([A-Za-z0-9_@]+)\1\s*,\s*("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')/g;
  for (const filename of files.filter(name => name.endsWith('.js'))) {
    for (const match of source(filename).matchAll(pattern)) {
      // The expression is restricted to one quoted JS literal from our source.
      entries.push({ key: match[2], filename, fallback: vm.runInNewContext(match[3]) });
    }
  }
  return entries;
}

function localizedContext(locale, mode = 'native') {
  const calls = [];
  const catalog = catalogs[locale];
  const browser = mode === 'absent' ? undefined : {
    i18n: {
      getUILanguage() {
        if (mode === 'throw') throw new Error('Synthetic unavailable i18n API');
        return locale === 'pt_BR' ? 'pt-BR' : 'en';
      },
      getMessage(key, substitutions = []) {
        calls.push({ key, substitutions: [...substitutions] });
        if (mode === 'throw') throw new Error('Synthetic unavailable i18n API');
        if (mode === 'missing' || !catalog[key]) return '';
        // Stand-in for Firefox's catalog lookup. Native Firefox behavior is
        // covered separately by the actual extension-entry integration test.
        return catalog[key].message.replace(/\$\$|\$(\d+)/g, (match, index) => index ? String(substitutions[Number(index) - 1] ?? '') : '$');
      },
    },
  };
  const context = vm.createContext({ ...(browser ? { browser } : {}), URL, Blob, AbortController, setTimeout, clearTimeout, console });
  vm.runInContext(source('i18n.js'), context, { filename: 'i18n.js' });
  return { context, browser, calls, helper: context.SlackExportI18n };
}

test('English and Brazilian Portuguese cover every static JS, HTML, and manifest message reference', () => {
  const englishKeys = Object.keys(catalogs.en).sort();
  assert.ok(englishKeys.length > 0);
  assert.deepEqual(Object.keys(catalogs.pt_BR).sort(), englishKeys);
  const references = staticReferences();
  assert.ok(references.some(reference => reference.kind === 'call'));
  assert.ok(references.some(reference => reference.kind === 'attribute'));
  assert.ok(references.some(reference => reference.kind === 'manifest'));
  for (const [locale, catalog] of Object.entries(catalogs)) {
    for (const [key, entry] of Object.entries(catalog)) {
      assert.equal(typeof entry.message, 'string', `${locale}/${key} must have a message string`);
      assert.ok(entry.message.trim(), `${locale}/${key} must not be empty`);
    }
    for (const reference of references) {
      assert.ok(Object.hasOwn(catalog, reference.key), `${reference.filename}: ${reference.key} is missing from ${locale}`);
    }
  }
  assert.equal(manifest.default_locale, 'en');
  assert.ok(manifest.background.scripts.indexOf('i18n.js') >= 0);
  assert.ok(manifest.background.scripts.indexOf('i18n.js') < manifest.background.scripts.indexOf('background.js'));
});

test('numeric placeholders agree across both catalogs and their literal fallbacks', () => {
  for (const key of Object.keys(catalogs.en)) {
    assert.deepEqual(slots(catalogs.pt_BR[key].message), slots(catalogs.en[key].message), `${key}: Portuguese must preserve the same substitution positions`);
  }
  const fallbacks = literalFallbacks();
  assert.ok(fallbacks.some(entry => entry.key === 'collector_reading_replies'));
  for (const { key, fallback, filename } of fallbacks) {
    assert.deepEqual(slots(fallback), slots(catalogs.en[key].message), `${filename}: ${key} fallback and catalog substitutions disagree`);
  }
  for (const reference of staticReferences().filter(entry => entry.kind !== 'call')) {
    assert.deepEqual(slots(catalogs.en[reference.key].message), [], `${reference.filename}: ${reference.key} is static markup and supplies no substitutions`);
  }
});

test('native catalog lookup interpolates progress values in English and Portuguese', () => {
  const expected = {
    en: 'Reading replies for message 2 of 10 (3/4)…',
    pt_BR: 'Lendo respostas da mensagem 2 de 10 (3/4)…',
  };
  for (const locale of ['en', 'pt_BR']) {
    const { helper, calls } = localizedContext(locale);
    assert.equal(helper.t('collector_reading_replies', 'Fallback $1/$2 ($3)', [2, 10, '3/4']), expected[locale]);
    assert.deepEqual(calls.at(-1), { key: 'collector_reading_replies', substitutions: ['2', '10', '3/4'] });
    assert.equal(helper.language, locale === 'pt_BR' ? 'pt-BR' : 'en');
  }
});

test('missing or unavailable native i18n uses the English fallback without reinterpreting dollar signs', () => {
  const literal = '$& $` $\' $$ $1 R$ 20 <b>literal</b>';
  for (const mode of ['absent', 'missing', 'throw']) {
    const { helper } = localizedContext('pt_BR', mode);
    assert.equal(helper.t('not_a_catalog_key', 'Value: $1; again: $1; next: $2.', [literal, '✓']), `Value: ${literal}; again: ${literal}; next: ✓.`);
    assert.equal(helper.t('not_a_catalog_key', '[$1] [$2] [$3] [$4]', [0, false, null, '$&']), '[0] [false] [] [$&]');
    assert.equal(helper.t('not_a_catalog_key', 'Literal $ and unmatched $3; $1', ['ok']), 'Literal $ and unmatched $3; ok');
    if (mode !== 'missing') assert.equal(helper.language, 'en');
  }
});

test('the real collector emits localized progress, missing-reply warnings, and validation errors', async () => {
  for (const locale of ['en', 'pt_BR']) {
    const { context } = localizedContext(locale);
    const channel = { workspace_id: 'TEXAMPLE', channel_id: 'CEXAMPLE', url: 'https://app.slack.com/client/TEXAMPLE/CEXAMPLE' };
    const parent = { id: '1796000000.000001', ts: '1796000000.000001', channel_id: channel.channel_id, text: 'Original question', reply_count: 4 };
    const replies = Array.from({ length: 3 }, (_, index) => ({
      id: `179600000${index + 1}.000001`, ts: `179600000${index + 1}.000001`, channel_id: channel.channel_id,
      thread_ts: parent.ts, text: `Original reply ${index + 1}`, author: 'Original author',
    }));
    const panel = {};
    context.document = {};
    context.location = { href: channel.url };
    context.SlackExportDOM = {
      channelContext: () => channel,
      getReplyButton: () => ({ click() {} }),
      findThreadPanel: () => panel,
      getThreadParent: () => parent,
      findScrollContainer: () => null,
      messageRows: () => [parent, ...replies],
      parseMessage: row => row,
      getExpandButtons: () => [],
      threadReplyCount: () => 4,
    };
    vm.runInContext(source('collector.js'), context, { filename: 'collector.js' });
    const progress = [];
    const collector = new context.SlackExportCollector({ onProgress: event => progress.push(event) });
    const record = { parent, replies: [], expected_replies: 4, completeness: 'partial', warnings: [] };
    collector.options = { count: 10, delayMs: 300 };
    collector.result = { source: channel, threads: [{ replies: [] }, record] };
    collector.pause = async () => {}; // Only remove real-time waits; keep the production collection path.
    await collector.readThread(record, {});
    assert.equal(progress.find(event => event.phase === 'replies').detail, locale === 'pt_BR'
      ? 'Lendo respostas da mensagem 2 de 10 (3/4)…'
      : 'Reading replies for message 2 of 10 (3/4)…');
    assert.equal(record.completeness, 'partial');
    assert.equal(record.warnings[0], locale === 'pt_BR'
      ? 'O Slack indicou 4 respostas, mas 3 foram coletadas antes de o carregamento parar ou atingir o tempo limite.'
      : 'Slack showed 4 replies, but 3 were collected before loading stopped or timed out.');
    await assert.rejects(collector.start({ count: 0 }), { message: catalogs[locale].collector_invalid_count.message });
  }
});

test('the real background returns its localized authorization error through the message API', async () => {
  for (const locale of ['en', 'pt_BR']) {
    const { context, browser } = localizedContext(locale);
    const handlers = [];
    const event = { addListener() {} };
    browser.runtime = {
      id: 'synthetic-extension', getURL: name => `moz-extension://synthetic/${name}`,
      onMessage: { addListener: fn => handlers.push(fn) }, onStartup: event, onInstalled: event,
    };
    browser.action = { onClicked: event };
    browser.tabs = { onRemoved: event, onUpdated: event };
    browser.downloads = { onChanged: event };
    vm.runInContext(source('background.js'), context, { filename: 'background.js' });
    const response = await handlers[0]({ type: 'SE_GET_JOB' }, { id: 'untrusted-extension', frameId: 0, url: 'https://example.com/', tab: { id: 1 } });
    assert.equal(response.ok, false);
    assert.equal(response.error, catalogs[locale].background_open_exporter.message);
  }
});

test('JSON preserves original Slack text and identifiers in both UI languages', () => {
  const original = {
    schema_version: '1.0', exported_at: '2026-12-06T12:00:00.000Z',
    source: { workspace_id: 'TEXAMPLE', channel_id: 'CDEMOQUESTIONS', channel_name: 'Original R$ 20 <channel>', url: 'https://app.slack.com/client/TEXAMPLE/CDEMOQUESTIONS' },
    selection: { requested_count: 1, position: 'current', mode: 'questions' }, status: 'complete', stop_reason: 'requested_count_collected', warnings: [],
    threads: [{
      parent: { id: '1796000000.123456', ts: '1796000000.123456', author: 'João $1', text: 'Download export\nOriginal English plus português. <b>Do not translate</b>', attachments: [] },
      replies: [
        { id: '1796000001.000001', ts: '1796000001.000001', author: 'Original workflow', text: 'Question: preserve $& and $1.\n```cpp\nreturn "✓";\n```', attachments: [{ title: 'Original attachment', text: 'Original $1 text', url: 'https://example.com/reference' }] },
        { id: '1796000002.000002', ts: '1796000002.000002', author: 'Original reviewer', text: 'Collecting messages and replies…\nEsta resposta já está em português.', attachments: [] },
      ], expected_replies: 2, completeness: 'complete', warnings: [],
    }],
  };
  const before = structuredClone(original);
  const outputs = [];
  for (const locale of ['en', 'pt_BR']) {
    const { context } = localizedContext(locale);
    vm.runInContext(source('export.js'), context, { filename: 'export.js' });
    const output = JSON.parse(context.SlackExportFormat.toJSON(original));
    assert.deepEqual(output.source, original.source);
    assert.deepEqual(output.threads[0].parent, original.threads[0].parent);
    assert.deepEqual(output.threads[0].replies, original.threads[0].replies);
    assert.deepEqual(output.threads[0].question, original.threads[0].replies[0]);
    assert.deepEqual(output.threads[0].answers, original.threads[0].replies.slice(1));
    assert.equal(output.export_mode, 'questions');
    assert.equal(output.status, 'complete');
    assert.equal(context.SlackExportFormat.runNote('user_stopped'), catalogs[locale].export_user_stopped.message);
    outputs.push(output);
  }
  assert.deepEqual(outputs[0].threads, outputs[1].threads);
  assert.deepEqual(original, before, 'formatting must not mutate the original messages');
});
