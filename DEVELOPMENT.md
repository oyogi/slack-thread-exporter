# Development

The extension is plain JavaScript with no compilation step or runtime dependencies. Development tooling requires **Node.js 22+** and **Python 3.9+**.

## Setup and checks

```bash
npm ci
npx playwright install firefox chromium
npm test
npm run test:ui
npm run test:spa # synthetic pushState channel switching (Chromium)
npm run lint
python3 -m pip install -r tests/requirements-entry.txt
npm run test:entry
npm run build
```

`npm test` covers formatting, the collector, checkpoint batching, background lifecycle, the saved-job watcher, and localization. Browser-dependent tests explicitly skip when a usable browser is missing; inspect the test summary. UI tests use Playwright Firefox and invented Slack fixtures.

### Actual Firefox entry point

`test:entry` requires standard desktop Firefox on `PATH`, or selected by `FIREFOX_PATH`. It installs the production add-on in a disposable profile, clicks its real toolbar action, collects from a hidden Slack fixture tab, and saves files through the production download API. It also checks settings across two Slack tabs and reloads without mocking extension storage. The OS file chooser is replaced by a test picker; disk writes remain real. An isolated local proxy serves invented Slack content and refuses external traffic.

The test expects `en-US` by default. `--locale` verifies the installed Firefox's real language; it does not change or emulate it:

```bash
FIREFOX_PATH=/path/to/english/firefox python3 tests/entry-smoke.py --locale en-US
FIREFOX_PATH=/path/to/portuguese/firefox python3 tests/entry-smoke.py --locale pt-BR
```

To verify the upload artifact in a visible Firefox window, run this from a graphical session with the matching Firefox distribution. The test normally runs headlessly and packages the working tree. With `--addon` it installs the selected ZIP directly.

```bash
npm run build
FIREFOX_PATH=/path/to/portuguese/firefox npm run test:entry -- --headed --locale pt-BR --addon dist/slack-thread-exporter-firefox-v1.6.3.zip --screenshots test-artifacts/pt-BR
```

Playwright's patched Firefox changes background-tab visibility, so the entry test rejects it. Component tests may still use it. See [VALIDATION.md](VALIDATION.md) for results, including the separate OS file chooser check. The synthetic tests cannot verify an authenticated Slack workspace.

## Architecture

| Path | Responsibility |
| --- | --- |
| `extension/background.js` | Firefox action, checkpoint ownership, serialized preference updates, progress coordination, downloads. |
| `extension/bootstrap.js` | Restore an activated panel on Slack client pages without starting collection. |
| `extension/dom.js` | Slack selectors and rich-text extraction. |
| `extension/collector.js` | Parent selection, thread identity, scrolling, cancellation. |
| `extension/checkpoints.js` | Lazy snapshot batching, serialized saves, and final flush. |
| `extension/export.js` | JSON grouping and serialization. |
| `extension/panel.js` | One in-page panel for settings, progress, stopping, downloads, and recovery. |
| `extension/jobs.js` | Observe saved jobs, coalesce refreshes, and reject stale responses. |
| `extension/i18n.js`, `extension/_locales/` | Native Firefox localization with English and Brazilian Portuguese catalogs. |
| `tests/`, `scripts/` | Invented fixtures, regression checks, examples, packaging. |

The manifest requests `scripting`, `downloads`, `storage`, and site access only to `https://app.slack.com/*`. The first toolbar action enables panel restoration on Slack client pages. The persistent site permission lets the panel return after full document navigation, when Firefox revokes `activeTab`. Loading the panel never starts collection. Private browsing is disabled. Extension pages disable outgoing connections through their content security policy.

Settings are saved as validated field patches through `SE_SAVE_PREFERENCES`. The background reads, merges, and writes each patch under its shared mutation queue. Opening or minimizing an existing panel changes only `minimized`, preserving newer settings from another tab. Late preference reads cannot hide a panel the user has started using or replace options they have edited.

Layout overrides use one Firefox local-storage key per workspace/channel pair. Returning to ordinary threads removes the key. The panel captures the resolved layout in the run options so changing channels or preferences cannot reinterpret a running export. Earlier JSON with an explicit `export_mode` keeps its roles. A legacy raw checkpoint whose only layout is `auto` remains downloadable as ordinary parent messages and replies.

## JSON contract

| Fields | Meaning |
| --- | --- |
| `source`, `selection` | Source channel and collection criteria. |
| `status`, `stop_reason`, `counts`, `warnings` | Outcome, counts, and run limitations. |
| `threads[].parent`, `threads[].replies` | Original captured parent and replies. |
| `expected_replies`, `completeness`, `warnings` | Expected count and verification for each thread. |
| `question_summary`, `question`, `answers`, `mapping_status` | Additional question-mode roles. |
| `task`, `review_feedback` | Additional review-mode roles. |

Question mode uses the first chronological reply as the structured question, with subsequent replies as answers or discussion. If a thread is incomplete, these roles are provisional; a missing question stays `null`. Review mode retains all feedback without inferring approval. Role fields repeat the captured messages for convenient consumption rather than representing additional messages.

Keep timestamps as exact strings, preserve original message text, and retain completeness warnings. A thread's parent or reply permalink must establish membership before attaching replies. Interface language must not change JSON field names or translate Slack text. The [example exports](examples/) demonstrate both configured layouts with invented content.

For new collections, `source.url` contains the canonical workspace/channel address. Do not include the tab's query parameters, hash or open thread path. Message permalinks keep their own thread information. If the channel ID in a message's timestamp link conflicts with the row attribute, keep Collect disabled until Slack finishes replacing the rows. A conflict during collection interrupts the affected data and retains verified content.

## Local recovery

Firefox `storage.local` keeps one result. A replacement holds the prior job in a private fallback field until the first nonempty checkpoint or final save. The fallback never enters the new dataset or the panel's active snapshots. Clearing leaves files on disk intact. Checkpoints are ordered by run identity so stale updates cannot overwrite a newer result.

Progress updates are combined before copying the dataset, with at most one save in flight. Finishing flushes the latest snapshot before the final result. The panel can observe a run in another Slack tab and exposes partial download, Stop, and recovery in the same interface. The job watcher coalesces refreshes and guards against stale replies.

Changing the source channel, closing, reloading, or discarding Slack interrupts collection. The panel can recover the last saved checkpoint, labeled interrupted/partial; collection does not restart automatically. A detached panel host is reattached without stealing focus or undoing minimization. A storage failure must remain visible. Do not promise recovery across temporary add-on removal, reinstallation, or browser restart; downloaded files are the copy to keep.

The collector reports both `collected` and `processed`. A captured parent is immediately eligible for a partial download. The progress bar advances only after the collector has processed that parent. These counters belong to panel state. They do not modify the JSON schema. Terminal states show the result first and associate the editable form with a single job ID. Opening the form cannot replace the saved job.

Downloads request `saveAs: true`. Firefox chooses the initial location using its settings and previous choices, and the user selects the final path. Unfinished filenames end in `-partial.json`. A terminal download event or a lookup confirming completion enables the folder shortcut. The background checks the tab and a random receipt stored with the ID in `storage.session`. The panel cannot select an arbitrary download ID. The extension never uploads these files to GitHub or another service.

The collector waits for visible message placeholders before selecting parents. If loading does not settle within its bounded wait, it reports the limitation and retains already captured messages. The latest complete observation of a message wins even if an edit shortened the text; an explicitly truncated preview cannot erase a previously complete observation. A failed identity check excludes the invalid row while preserving replies already verified in the same pass.

## Release

See [PUBLISHING.md](PUBLISHING.md) for AMO submission, the permanent add-on ID, release packages, and the migration from the old temporary ID. Packaging uses a reviewed Git file list, a source allowlist, stable archive metadata, and SHA-256 output. Run it after staging reviewed new files. The install ZIP contains runtime files and LICENSE only; the submission kit contains listing materials and sources.

## Contributing

Use [Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/), for example:

```text
feat(ui): simplify collection controls
fix(collector): retain partial replies when stopped
test(background): cover stale checkpoint updates
```

Use invented content in tests and examples. Never commit real Slack messages or HTML, exports, tokens, credentials, certificates, or browser profiles. Review new files and packaging rules before committing. Version control contains the extension project only; it is separate from local collection data.

Code is licensed under [MIT](LICENSE). Release history is in [CHANGELOG.md](CHANGELOG.md).
