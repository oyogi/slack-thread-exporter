# Validation — version 1.0.0

Validated on 5 December 2026 using Node.js and an isolated headless Firefox 153 (Playwright Firefox build 1538). No signed-in Slack session was accessed. The supplied HTML was used locally as a read-only fixture; it is not included in either ZIP.

## Results

| Check | Result |
| --- | --- |
| JavaScript syntax, all extension scripts | Passed |
| Pure formatter tests | 8 passed |
| Firefox DOM and collector tests, including original HTML snapshot | 13 passed |
| Combined test run | **21 passed, 0 failed, 0 skipped** |
| Firefox panel interaction smoke test | Passed |
| Mozilla `web-ext` 10.9.0 lint | **0 errors, 0 warnings, 0 notices** |
| Temporary add-on installation using `web-ext run` in isolated Firefox | Installed successfully |
| Generated JSON examples and ZIP integrity | Checked during packaging |

The original HTML produced six channel parents, each advertising one reply, plus the correctly identified open thread root and its single reply. Exact timestamp IDs, text, paragraph breaks, mentions, emoji, and attachment-control filtering were checked.

## Browser scenarios

- Distinguish channel parents from the open thread.
- Preserve paragraphs, code indentation, link URLs, localized emoji, and mentions.
- Collect the latest N parents across a channel that removes offscreen rows.
- Collect all 14 replies in a thread with a 150-pixel viewport.
- Anchor Current position to visible messages and exclude newer overscan rows.
- Report a partial result when fewer parents exist than requested.
- Report a partial thread when Slack advertises more replies than load.
- Wait for the correct thread parent during delayed panel switches.
- Retain captured work when stopped while another thread is stuck.
- Stop after a channel change and keep the original source identity.
- Preserve raw data while adding question or review fields.
- Keep missing structured questions missing and provisional roles explicit.
- Parse the supplied HTML without making outgoing requests.

The panel test exercised count presets and custom counts, progress, minimizing and reopening while collecting, completed results, Markdown/JSON content and MIME types, repeated injection, resetting a previous run, and Stop with partial retention. It used the production parser, collector, formatter, and UI against invented messages. Download transport was mocked for this UI test.

## Limits of this verification

The live authenticated Slack application and its network timing were not tested. Firefox successfully loaded the add-on, but the full toolbar-to-actual-file-save path was not exercised against the user's Slack session. File downloads use Firefox's documented `downloads` API with locally generated blobs.

The tests verify the supplied markup and simulated virtual scrolling. They cannot guarantee compatibility with future Slack markup, inaccessible history, deleted messages, workspace retention rules, or file contents that are not displayed in the message interface. Collection warnings are part of the exported data and should be retained during analysis.

## Reproduce

From the source directory:

```bash
npm install
npx playwright install firefox
EXPORTER_BROWSER=firefox npm test
npm run test:ui
npm run lint
python3 scripts/package.py
```

The supplied-snapshot test is optional and is skipped unless `SLACK_HTML_SNAPSHOT` points to a local copy matching the original example. All fixtures included in the source archive contain invented message text.
