'use strict';
// All examples are invented. No private Slack text is bundled.
const fs = require('node:fs');
const path = require('node:path');
require('../extension/export.js');

const out = path.resolve(__dirname, '../examples');
fs.mkdirSync(out, { recursive: true });
const message = (ts, author, text) => ({
  id: ts, ts, author, author_id: null, author_inferred: false, text,
  permalink: null, reply_count: null, attachments: [], edited: false,
});
function dataset(channelId, name, parent, replies) {
  parent.reply_count = replies.length;
  return {
    schema_version: '1.0', exported_at: '2026-12-05T22:00:00.000Z',
    source: { workspace_id: 'TEXAMPLE', channel_id: channelId, channel_name: name, url: null },
    selection: { requested_count: 1, position: 'latest', mode: 'auto' },
    status: 'complete', stop_reason: 'requested_count_collected',
    warnings: ['DEMONSTRATION ONLY: every message in this example is invented.'],
    threads: [{ parent, replies, expected_replies: replies.length, completeness: 'complete', warnings: [] }],
  };
}
const examples = {
  'example-questions': dataset('C0ATDK81Z9N', 'example-questions',
    message('1796500000.000001', 'Example author', 'How should the service handle an empty result set?'),
    [
      message('1796500001.000002', 'Question workflow', 'Question: What should the API return when a search has no matches?\n\nContext: The successful response includes an items array and a next_cursor field.'),
      message('1796500020.000003', 'Example responder', 'Return an empty items array and set next_cursor to null. Keep the success response shape consistent.'),
      message('1796500030.000004', 'Another responder', 'Add a test for an empty first page and an empty final page.\n\n```json\n{"items": [], "next_cursor": null}\n```'),
    ]),
  'example-reviews': dataset('C0C4AKT9ZDK', 'example-reviews',
    message('1796500100.000005', 'Review workflow', 'Rework requested — Example task 1234'),
    [message('1796500101.000006', 'Example reviewer', 'Please add coverage for an empty result set and verify that the response still includes next_cursor.\n\nThe pagination logic otherwise matches the requirement.')]),
};
for (const [name, data] of Object.entries(examples)) {
  fs.writeFileSync(path.join(out, `${name}.json`), SlackExportFormat.toJSON(data));
  fs.writeFileSync(path.join(out, `${name}.md`), SlackExportFormat.toMarkdown(data));
}
console.log('Wrote four synthetic example exports.');
