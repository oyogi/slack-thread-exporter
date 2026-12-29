'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');

const context = vm.createContext({ URL });
vm.runInContext(fs.readFileSync(path.resolve(__dirname, '../extension/export.js'), 'utf8'), context);
const format = context.SlackExportFormat;
const local = value => JSON.parse(JSON.stringify(value));

function message(ts, text, extras = {}) {
  return { id: ts, ts, author: 'Example author', author_id: 'UEXAMPLE', text, permalink: 'https://example.slack.com/archives/CEXAMPLE/p1796000000123456', reply_count: null, attachments: [], edited: false, ...extras };
}

function dataset(channelId = 'CDEMOQUESTIONS', mode = 'questions') {
  return {
    schema_version: '1.0', exported_at: '2026-12-05T12:00:00.000Z',
    source: { workspace_id: 'TEXAMPLE', channel_id: channelId, channel_name: 'fixture', url: `https://app.slack.com/client/TEXAMPLE/${channelId}` },
    selection: { requested_count: 1, position: 'latest', mode },
    status: 'complete', stop_reason: 'requested_count_collected', warnings: [],
    threads: [{
      parent: message('1796000000.123456', 'Question summary'),
      replies: [message('1796000002.000002', 'The answer'), message('1796000001.000001', 'The structured question')],
      expected_replies: 2, completeness: 'complete', warnings: [],
    }],
  };
}

test('auto uses ordinary threads in any workspace and preserves an explicit layout in older exports', () => {
  for (const id of ['CDEMOQUESTIONS', 'GDEMOREVIEWS', 'DDEMODIRECT']) {
    const raw = dataset(id, 'auto');
    const result = JSON.parse(format.toJSON(raw));
    assert.equal(result.export_mode, 'threads');
    assert.deepEqual(result.threads, raw.threads);
    assert.equal(format.enrich({ ...raw, export_mode: 'reviews' }).export_mode, 'reviews');
    raw.selection.mode = 'questions';
    assert.equal(format.enrich({ ...raw, export_mode: 'reviews' }).export_mode, 'questions');
  }
});

test('question mapping uses first chronological reply and preserves original parent/reply data', () => {
  const raw = dataset();
  const original = structuredClone(raw);
  const result = local(format.enrich(raw));
  assert.equal(result.threads[0].question.text, 'The structured question');
  assert.equal(result.threads[0].answers[0].text, 'The answer');
  assert.equal(result.threads[0].question_summary.text, 'Question summary');
  assert.equal(result.threads[0].mapping_status, 'positional');
  assert.deepEqual(result.threads[0].replies, original.threads[0].replies);
  assert.deepEqual(raw, original);
  assert.equal(result.counts.captured_threads, 1);
  assert.equal(result.counts.captured_replies, 2);
});

test('timestamp ordering compares decimal strings accurately across lengths and fractional precision', () => {
  const raw = dataset();
  raw.threads[0].replies = [
    message('1796000001.000002', 'Third'),
    message('1796000001.000001', 'Second'),
    message('999999999.999999', 'First'),
    message('1796000001.1', 'Fourth'),
  ];
  const result = local(format.enrich(raw));
  assert.equal(result.threads[0].question.text, 'First');
  assert.deepEqual(result.threads[0].answers.map(reply => reply.text), ['Second', 'Third', 'Fourth']);
  assert.equal(result.threads[0].answers[0].ts, '1796000001.000001');
});

test('review mapping preserves every feedback reply without manufacturing an approval verdict', () => {
  const raw = dataset('GDEMOREVIEWS', 'reviews');
  const result = local(format.enrich(raw));
  assert.equal(result.export_mode, 'reviews');
  assert.equal(result.threads[0].task.text, 'Question summary');
  assert.equal(result.threads[0].review_feedback.length, 2);
  assert.equal(result.threads[0].verdict, undefined);
  assert.equal(result.threads[0].approved, undefined);
  assert.match(result.mapping_note, /No approval verdict is inferred/);
});

test('missing and incomplete question threads cannot be silently represented as verified answers', () => {
  const raw = dataset();
  raw.status = 'partial';
  raw.threads[0].completeness = 'partial';
  raw.threads[0].warnings.push('Thread did not load completely');
  const partial = local(format.enrich(raw));
  assert.equal(partial.threads[0].mapping_status, 'provisional');
  assert.equal(JSON.parse(format.toJSON(raw)).threads[0].mapping_status, 'provisional');
  assert.match(partial.mapping_note, /earlier replies may be missing/);
  raw.threads[0].replies = [];
  const empty = local(format.enrich(raw));
  assert.equal(empty.threads[0].question, null);
  assert.deepEqual(empty.threads[0].answers, []);
  assert.equal(empty.status, 'partial');
  assert.equal(JSON.parse(format.toJSON(raw)).threads[0].question, null);
});

test('JSON round-trip retains Unicode, multiline code, attachment metadata, and exact IDs', () => {
  const raw = dataset();
  const text = 'Olá, question!\n\n```cpp\nif (a < b) {\n  return "✓";\n}\n```\n\nA literal ``` sequence.';
  raw.threads[0].replies[1].text = text;
  raw.threads[0].replies[1].attachments = [{ title: 'Reference', text: 'Visible details', url: 'https://example.com/reference' }];
  const roundtrip = JSON.parse(format.toJSON(raw));
  assert.equal(roundtrip.threads[0].question.text, text);
  assert.equal(roundtrip.threads[0].question.ts, '1796000001.000001');
  assert.deepEqual(roundtrip.threads[0].question.attachments, raw.threads[0].replies[1].attachments);
  assert.match(roundtrip.analysis_note, /quoted data/);
});

test('JSON includes counts and warnings while preserving source text as data', () => {
  const raw = dataset();
  raw.source.channel_name = 'A\n# misleading heading';
  raw.status = 'stopped';
  raw.selection.requested_count = 20;
  raw.warnings.push('User stopped the collection');
  raw.threads[0].parent.permalink = 'javascript:alert(1)';
  const result = JSON.parse(format.toJSON(raw));
  assert.equal(result.counts.captured_threads, 1);
  assert.equal(result.counts.requested_threads, 20);
  assert.equal(result.counts.captured_replies, 2);
  assert.equal(result.status, 'stopped');
  assert.deepEqual(result.warnings, ['User stopped the collection']);
  assert.equal(result.source.channel_name, raw.source.channel_name);
  assert.equal(result.threads[0].parent.permalink, raw.threads[0].parent.permalink);
});

test('repeated enrichment is stable and export filenames cannot escape the downloads directory', () => {
  const raw = dataset();
  assert.equal(format.toJSON(format.enrich(raw)), format.toJSON(raw));
  raw.source.channel_name = '../../folder\\unsafe:*?name';
  const filename = format.filename(raw, 'json');
  assert.match(filename, /^slack-[A-Za-z0-9_-]+\.json$/);
  assert.doesNotMatch(filename, /\.\.|[\\/]/);
});

test('download names preserve accented channel names and distinguish unfinished snapshots', () => {
  const data = { source: { channel_name: '#revisão-técnica', channel_id: 'CDEMO' }, threads: [{}] };
  for (const status of ['partial', 'stopped', 'running']) {
    assert.match(format.filename({ ...data, status }), /^slack-revisao-tecnica-1-threads-\d+T\d+Z-partial\.json$/);
  }
  assert.doesNotMatch(format.filename({ ...data, status: 'complete' }), /-partial\.json$/);
  data.source.channel_name = '設計';
  assert.match(format.filename(data), /^slack-CDEMO-/);
});
