# Validation — version 1.3.0

Validated on 6 December 2026. The real extension entry test ran in **standard Mozilla Firefox 153.0**, separately in **en-US and pt-BR**, using isolated profiles. Regression and component UI tests used Playwright Firefox 153. All Slack messages and replies in these tests were invented. No authenticated Slack session, private HTML, credentials, or real exports were used or packaged.

## Results

| Check | Result |
| --- | --- |
| JSON formatter suite | **8 passed** |
| Collector and DOM regression suite in Firefox | **12 passed, 0 failed, 1 intentionally skipped** |
| Background ownership, persistence, and lifecycle suite | **11 passed** |
| Localization catalogs, substitutions, and original message preservation | **7 passed** |
| Unit and regression tests combined | **38 passed, 0 failed, 1 intentionally skipped** |
| Panel, checkpoint, keyboard, and recovery scenarios | **14 passed: 7 in each language** |
| Catalog completeness | **179 keys in English and Brazilian Portuguese; all static references resolved** |
| Compact panel placement | **Top = 0, right = 0, width = 336 CSS pixels**, constrained to the viewport |
| Keyboard focus, touch-sized controls, and narrow layouts | Passed; controls at least 44 CSS pixels, no horizontal overflow at 320 px |
| Real toolbar action → background → isolated content scripts | **Passed in both native Firefox locales** |
| Native language selection | Checked against Firefox's actual application locale, without an i18n mock |
| Slack document hidden while another tab is selected | **Verified with document.hidden and selected browser-tab URL** |
| Complete collection in the inactive Slack tab | **2 parent threads and 4 replies in each native run** |
| Single JSON action, complete/partial/recovered downloads | **6 valid files saved: 3 per native locale** |
| Reload/close Slack and reopen saved progress | Passed in both native runs |
| Clear saved export, then reload the monitor | Passed in both native runs |
| Mozilla web-ext 10.9.0 lint | **0 errors, 0 warnings, 0 notices** |
| JavaScript syntax and whitespace checks | Passed |
| ZIP paths, manifest versions, and archive integrity | Checked during packaging |
| Conventional Commit history and Git bundle | Checked during packaging |

The intentionally skipped test optionally reads an original private HTML snapshot. That input was not supplied. All other collector tests ran, including virtualized channel/thread scrolling, timestamp ordering, current-position anchoring, delayed thread switching, cancellation, channel changes, unavailable history, and explicitly partial results.

## Localization and JSON output

The interface uses the native WebExtension `browser.i18n` API. Both catalogs cover every statically referenced JavaScript message, HTML localization attribute, and manifest message. Tests check matching numeric placeholders, English fallbacks when the API is unavailable, literal dollar signs in substitutions, and real collector/background progress and error messages.

The component UI tests use the production catalogs through a test implementation of that API. The native entry tests separately exercise the actual Firefox implementation in en-US and pt-BR installations. `--locale` checks the expected application language; it does not force or emulate it.

Only JSON is exposed and generated in version 1.3. The Markdown serializer, button, examples, and allowed download MIME type were removed. Tests confirm that UI language changes do not translate or alter Slack text, identifiers, or original message ordering. Stable JSON field names and existing question/review mappings are preserved.

## Persistence and concurrency

The background suite verifies rejection of untrusted senders, wrong frames, source mismatches, updates from a different tab, and stale run identifiers. It checks that a second run cannot replace an active one; old checkpoints cannot overwrite a finished or newer run; Stop is relayed to the source; and clearing an active or stale job is refused.

It also checks recovery after event-page recreation, Slack reload/close, browser startup, and a missing collector. Interrupted snapshots are marked partial and collection is never restarted automatically. Simulated storage failure preserves the last durable snapshot and displays an error; the saved data remains readable and clearable even if the interruption state itself cannot be written. Concurrent monitor-opening requests create one tab, and Open Slack opens the saved channel when the original tab has navigated elsewhere.

In each language, panel tests verify that collection starts in the original Slack tab before the progress page opens. A burst of 25 progress events is coalesced with at most one save in flight. The final save follows the checkpoint flush, and the panel remains active through that acknowledgement. Remote Stop confirms immediately and rejects a stale identifier. Failures in beginning, saving, finalizing, or opening the monitor keep any available result downloadable in the source panel.

Saved finished/interrupted jobs are recovered without starting the collector. The UI preserves latest/current starting points, automatic known-channel structure, keyboard navigation, Escape/minimize, touch targets, and focus during progress updates. It exposes one download action and moves focus to that action when appropriate after collection.

## Real Firefox entry and downloads

`tests/entry-smoke.py` installs the production add-on temporarily without disabling signature enforcement. Marionette clicks its real Firefox toolbar button. The production background injects the localization helper, parser, collector, formatter, and closed-shadow panel through the real extension API. The panel's edge placement and translated controls are checked at this entry point.

Clicking Collect opens the extension's monitor in a separate active tab. The test checks that the original Slack document reports `document.hidden === true`, that its visibility state is hidden, and that the monitor remains the selected browser tab. It then verifies the complete two-thread/four-reply result and a real JSON file saved through extension messaging, a Blob URL, and Firefox's download API.

Further checks close and reopen the monitor through the toolbar from `about:blank`, stop another collection through the monitor and save its partial JSON, reload the inactive Slack tab after a checkpoint, and save the interrupted result. Closing both tabs and reopening through the toolbar recovers the saved result. Clear saved export remains cleared after the monitor reloads. These flows passed separately in English and Portuguese.

A local HTTPS proxy serves invented markup at the fixture Slack URL and refuses external destinations. Temporary certificates, profiles, and test exports are removed after the test. They never enter the repository or release packages.

### Why the entry test needs standard Firefox

The Playwright-patched Firefox build forces documents active through its automation machinery. That makes it unsuitable for proving inactive-tab behavior, even when controlled by Marionette. The entry test rejects that build and uses standard Firefox. Both Mozilla Firefox 153.0 downloads used here were checked against Mozilla's published SHA-512 checksums. No getter, visibility state, document focus, native locale, or extension code was patched to make these tests pass.

### Exact limits

- The native operating-system Save As chooser is replaced by a test-only file picker selecting a temporary folder. Three save-mode picker calls were observed in each native run. Firefox's real download API and disk writes are exercised; the OS chooser itself was not verified.
- The user's installed Firefox profile and authenticated Slack workspace were not accessed. Prolonged collection against real Slack, browser suspension under memory pressure, Firefox Android, and a physical touchscreen were not verified.
- Full browser-restart recovery is covered by the background lifecycle test, not by a signed add-on surviving a real restart. Temporary installation ends on restart, and removing/reinstalling the add-on may remove storage. Download important results before restarting or updating a temporary installation.
- The collector still depends on Slack rendering and loading the requested content. The tests do not guarantee that future Slack markup, very long threads, unavailable history, or suspended tabs can be fully captured. Incomplete results retain explicit warnings.

## Reproduce

```bash
npm install
npx playwright install firefox
EXPORTER_BROWSER=firefox npm test
npm run test:ui
python3 -m pip install -r tests/requirements-entry.txt
FIREFOX_PATH=/path/to/english/firefox python3 tests/entry-smoke.py --locale en-US
FIREFOX_PATH=/path/to/portuguese/firefox python3 tests/entry-smoke.py --locale pt-BR
npm run lint
npm run build
```

Use standard Firefox installations with the actual application languages shown above. If the appropriate standard Firefox is available as `firefox` on PATH, the entry test does not require `FIREFOX_PATH`.

The source ZIP contains code, documentation, and invented fixtures only. The Git bundle preserves the clean 1.0.0 base, the 1.1.0 interface change, the 1.2.0 background/recovery update, and this 1.3.0 update. All four commit messages follow Conventional Commits. Earlier commit hashes and their tags changed when the messages were standardized; their file trees did not change. No remote history was rewritten.
