# Validation — version 1.2.0

Validated on 6 December 2026. The real extension entry test ran in **standard Mozilla Firefox 153**, using an isolated profile. The regression and component UI tests used Playwright Firefox 153. All Slack messages and replies in these tests were invented. No authenticated Slack session, private HTML, credentials, or real exports were used or packaged.

## Results

| Check | Result |
| --- | --- |
| Existing collector and formatter suite | **20 passed, 0 failed, 1 intentionally skipped** |
| Background ownership, persistence and lifecycle suite | **11 passed** |
| Regression and background tests combined | **31 passed, 0 failed, 1 intentionally skipped** |
| Compact panel, checkpoint protocol and recovery scenarios | **7 passed** |
| Separate monitor states, controls and safe rendering | Passed with invented jobs |
| Keyboard focus, touch-sized controls and narrow layouts | Passed; controls at least 44 CSS pixels, no horizontal overflow at 320 px |
| Real toolbar action → production background → isolated content scripts | Passed in standard Firefox |
| Slack document hidden while another tab is selected | **Verified with document.hidden and selected browser-tab URL** |
| Complete collection in the inactive Slack tab | **2 parent threads and 4 replies** |
| Real Markdown/JSON and partial/recovered downloads | **4 valid files saved** |
| Reload/close Slack and reopen saved progress | Passed |
| Clear saved export, then reload the monitor | Passed |
| Mozilla web-ext 10.9.0 lint | **0 errors, 0 warnings, 0 notices** |
| JavaScript syntax and whitespace checks | Passed |
| Collector, parser and formatter diff against 1.1.0 | Unchanged |
| ZIP paths, manifest versions and archive integrity | Checked during packaging |

The intentionally skipped test optionally reads the original private HTML snapshot. That input was not supplied for this update. All other collector tests ran, including virtualized channel/thread scrolling, timestamp ordering, current-position anchoring, delayed thread switching, cancellation, channel changes, unavailable history, and explicitly partial results.

## Persistence and concurrency

The background suite verifies rejection of untrusted senders, wrong frames, source mismatches, updates from a different tab, and stale run identifiers. It checks that a second run cannot replace an active one; old checkpoints cannot overwrite a finished or newer run; Stop is relayed to the source; and clearing an active or stale job is refused.

It also checks recovery after event-page recreation, Slack reload/close, browser startup, and a missing collector. Interrupted snapshots are marked partial and collection is never restarted automatically. Simulated storage failure preserves the last durable snapshot and displays an error; the saved data remains readable and clearable even if the interruption state itself cannot be written. Concurrent monitor-opening requests create one tab, and Open Slack opens the saved channel when the original tab has navigated elsewhere.

The panel tests verify that collection starts in the original Slack tab before the progress page opens. A burst of 25 progress events is coalesced with at most one save in flight. The final save follows the checkpoint flush, and the panel remains active through that acknowledgement. Remote Stop confirms immediately and rejects a stale identifier. Failures in beginning, saving, finalizing, or opening the monitor keep any available result downloadable in the source panel.

Saved finished/interrupted jobs are recovered without starting the collector. The UI preserves latest/current options, automatic known-channel formats, keyboard navigation, Escape/minimize, touch targets, and focus during progress updates.

The separate monitor was checked with running, stopping, finished, interrupted, empty, polling-error and storage-error states. It supports partial downloads, stops/focuses/clears only the displayed run ID, treats message text as text rather than HTML, and does not move focus during routine refreshes.

## Real Firefox entry and downloads

`tests/entry-smoke.py` installs the production add-on temporarily without disabling signature enforcement. Marionette clicks its real Firefox toolbar button. The production background injects the parser, collector, formatter and closed-shadow panel through the real extension API.

Clicking Collect opens the extension's monitor in a separate active tab. The test checks that the original Slack document reports `document.hidden === true`, that its visibility state is hidden, and that the monitor remains the selected browser tab. It then verifies the complete two-thread/four-reply result and real JSON/Markdown files saved through extension messaging, Blob URLs and Firefox's download API.

Further checks close and reopen the monitor through the toolbar from about:blank, stop another collection through the monitor, save its partial JSON, reload the inactive Slack tab after a checkpoint, save the interrupted result, close both tabs, and recover the saved result through the toolbar. Clear saved export remains cleared after the monitor reloads.

A local HTTPS proxy serves invented markup at the fixture Slack URL and refuses external destinations. Temporary certificates, profiles and test exports are removed after the test. They never enter the repository or release packages.

### Why the entry test needs standard Firefox

The Playwright-patched Firefox build forces documents active through its automation machinery. That makes it unsuitable for proving inactive-tab behavior, even when controlled by Marionette. The entry test rejects that build and uses a standard Firefox installation. For this validation, the Mozilla Firefox 153 download was checked against Mozilla's published SHA-512 checksum. No getter, visibility state, document focus or extension code was patched to make the test pass.

### Exact limits

- The native operating-system Save As chooser is replaced by a test-only file picker selecting a temporary folder. Four save-mode picker calls were observed. Firefox's real download API and disk writes are exercised.
- The user's installed Firefox profile and authenticated Slack workspace were not accessed. Prolonged collection against real Slack, browser suspension under memory pressure, Firefox Android and a physical touchscreen were not verified.
- Full browser-restart recovery is covered by the background lifecycle test, not by an installed-and-signed add-on surviving a real restart. Temporary installation ends on restart and removing/reinstalling the add-on may remove storage. Download important results before restarting or updating a temporary installation.
- The collector still depends on Slack rendering and loading the requested content. The tests do not guarantee that future Slack markup, very long threads, unavailable history or suspended tabs can be fully captured. Incomplete results retain explicit warnings.

## Reproduce

```bash
npm install
npx playwright install firefox
EXPORTER_BROWSER=firefox npm test
npm run test:ui
python3 -m pip install -r tests/requirements-entry.txt
FIREFOX_PATH=/path/to/standard/firefox npm run test:entry
npm run lint
npm run build
```

If standard Firefox is available as `firefox` on PATH, the entry test does not require FIREFOX_PATH. The source ZIP contains code, documentation and invented fixtures only. The Git bundle additionally preserves the clean 1.0.0 base, the 1.1.0 interface change and this 1.2.0 update.
