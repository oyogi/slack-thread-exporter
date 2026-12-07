# Development

The extension is plain JavaScript with no compilation step or runtime dependencies. Development tooling requires **Node.js 22+** and **Python 3**.

## Setup and checks

```bash
npm install
npx playwright install firefox
npm test
npm run test:ui
npm run lint
python3 -m pip install -r tests/requirements-entry.txt
npm run test:entry
npm run build
```

`npm test` covers formatting, the collector, checkpoint batching, background lifecycle, monitor behavior, and localization. Browser-dependent tests explicitly skip when a usable browser is missing; inspect the test summary. UI tests use Playwright Firefox and invented Slack fixtures.

### Actual Firefox entry point

`test:entry` requires standard desktop Firefox on `PATH`, or selected by `FIREFOX_PATH`. It installs the production add-on in a disposable profile, clicks its real toolbar action, collects from a hidden Slack fixture tab, and saves files through the production download API. The OS file chooser is replaced by a test picker; disk writes remain real. An isolated local proxy serves invented Slack content and refuses external traffic.

The test expects `en-US` by default. `--locale` verifies the installed Firefox's real language; it does not change or emulate it:

```bash
FIREFOX_PATH=/path/to/english/firefox python3 tests/entry-smoke.py --locale en-US
FIREFOX_PATH=/path/to/portuguese/firefox python3 tests/entry-smoke.py --locale pt-BR
```

Playwright's patched Firefox changes background-tab visibility, so the entry test rejects it. Component tests may still use it. See [VALIDATION.md](VALIDATION.md) for results and what has not been verified, including the authenticated Slack workspace and the native OS chooser.

## Architecture

| Path | Responsibility |
| --- | --- |
| `extension/background.js` | Firefox action, checkpoint ownership, progress coordination, downloads. |
| `extension/dom.js` | Slack selectors and rich-text extraction. |
| `extension/collector.js` | Parent selection, thread identity, scrolling, cancellation. |
| `extension/checkpoints.js` | Lazy snapshot batching, serialized saves, and final flush. |
| `extension/export.js` | JSON grouping and serialization. |
| `extension/panel.js` | Controls injected into the Slack page. |
| `extension/monitor.*` | Progress tab, recovery, stopping, clearing saved results. |
| `extension/i18n.js`, `extension/_locales/` | Native Firefox localization with English and Brazilian Portuguese catalogs. |
| `tests/`, `scripts/` | Invented fixtures, regression checks, examples, packaging. |

The manifest requests `activeTab`, `scripting`, `downloads`, and `storage`. Access to the Slack page starts with the user's extension action. Extension pages disable outgoing connections through their content security policy.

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

## Local recovery

Only the latest export is stored in Firefox `storage.local`, not sync storage. A new collection replaces it; clearing it does not delete downloaded files. Checkpoints are ordered by run identity so stale updates cannot overwrite a newer result.

Progress updates are combined before copying the dataset, with at most one save in flight. Finishing flushes the latest snapshot before the final result. The monitor derives lightweight counts only when data changes and polls only while visible and active or recovering from a transient error; storage events and returning to the tab wake it.

Closing, reloading, or discarding Slack interrupts collection. The progress page can recover the last saved checkpoint, labeled interrupted/partial; collection does not restart automatically. A storage failure must remain visible. Do not promise recovery across temporary add-on removal, reinstallation, or browser restart; downloaded files are the copy to keep.

Downloads request `saveAs: true`. Firefox chooses the initial location using its settings and previous choices, and the user selects the final path. The extension never uploads these files to GitHub or another service.

## Contributing

Use [Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/), for example:

```text
feat(ui): simplify collection controls
fix(collector): retain partial replies when stopped
test(background): cover stale checkpoint updates
```

Use invented content in tests and examples. Never commit real Slack messages or HTML, exports, tokens, credentials, certificates, or browser profiles. Review new files and packaging rules before committing. Version control contains the extension project only; it is separate from local collection data.

Code is licensed under [MIT](LICENSE). Release history is in [CHANGELOG.md](CHANGELOG.md).
