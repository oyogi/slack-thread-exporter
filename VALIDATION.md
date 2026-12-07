# Validation — 1.4.0

All fixtures, message text, exports, and screenshots used for these checks are invented. No authenticated Slack workspace, private HTML, credentials, or real exports were used or packaged.

## Results

| Check | Result |
| --- | --- |
| JSON formatting and original-data preservation | 8 passed |
| Collector and DOM regression tests in Firefox | 12 passed; 1 optional private-HTML test intentionally skipped |
| Background ownership, persistence, and lifecycle | 11 passed |
| Localization and message substitutions | 7 passed; 183 keys in each language |
| Lazy checkpoint batching, failures, and final flush | 5 passed |
| Monitor caching, polling, actions, and stale responses | 10 passed |
| **Unit and regression total** | **53 passed, 0 failed, 1 intentionally skipped** |
| Firefox component UI scenarios | **16 passed: 8 in English, 8 in Portuguese** |
| Standard Firefox toolbar entry | **Passed in native en-US and pt-BR Firefox 153.0** |
| Actual local JSON downloads | **6 valid files: complete, stopped, and interrupted in each language** |
| Mozilla web-ext 10.9.0 lint | **0 errors, 0 warnings, 0 notices** |
| JavaScript syntax, whitespace, and README links | Passed |
| Release ZIP integrity and reviewed file contents | Checked during packaging |

## Responsiveness and data safety

The checkpoint tests verify that 100 synchronous progress notifications create one snapshot containing the newest data. Slow writes remain serialized; pending updates do not copy large exports until their save starts. Normal saves are spaced at least one second apart, and finishing bypasses that delay to flush the latest queued snapshot before the final result. Capture/storage failures are reported, and closed queues ignore late progress.

Monitor rendering uses lightweight counts without enriching or sorting message contents. Tests verify reuse on unchanged data and action renders, invalidation for same-millisecond storage writes, and wake-up when a new collection starts. Hidden tabs and finished/empty views stop periodic polling; returning to the tab, storage events, and explicit retryable failures trigger appropriate refreshes.

Delayed responses and errors cannot restore data after Clear or overwrite a newer update. Downloads use the snapshot selected at click time and preserve raw message text. Busy actions suppress duplicate requests and retain keyboard focus. Existing sender, tab, channel, run-identity, and MIME restrictions remain covered.

## Interface checks

The panel remains flush with the top and right page edges at 336 CSS pixels, constrained to the viewport. Its header stays visible while its content scrolls. Tests cover keyboard order, Escape, focus restoration, minimizing/reopening, known-channel detection, both starting points, Stop, storage failures, recovery, and checkpoint/END ordering.

Both themes were checked in 320 × 640 and 320 × 400 viewports: no horizontal overflow, focused controls reachable, and targets at least 44 CSS pixels. Normal text and hints meet a 4.5:1 contrast ratio in the measured panel colors. Reduced-motion preference removes control transitions. Monitor checks cover both languages and themes, useful phase details, busy feedback, and partial downloads. Screenshots were inspected visually.

## Real Firefox entry

The native test installs the production add-on temporarily without disabling signature enforcement, clicks the real toolbar button, and exercises background injection and extension messaging. Each language run checks native `browser.i18n`, panel placement, collection of two parent threads and four replies while the Slack document reports `document.hidden === true`, and a complete JSON download.

It then reopens progress through the toolbar from `about:blank`, stops another collection and downloads its partial result, reloads the source tab after a checkpoint, and downloads the interrupted snapshot. Closing both tabs and reopening recovers the last result; clearing remains effective after reloading the monitor. Each download verifies the busy label and its restoration.

Standard Mozilla Firefox 153.0 downloads for both languages were checked against official SHA-512 checksums. Playwright Firefox is used for component/collector tests only: its automation changes tab visibility, so the native entry test rejects that build. The native test does not mock document visibility, the locale API, collection, storage, or downloads.

## Limits

- The native OS Save As chooser is replaced by an isolated test picker. Firefox's download API, Blob URLs, and disk writes are real; the OS chooser itself was not verified.
- The user's profile and authenticated Slack workspace were not accessed. Long real-world collections, tab suspension under memory pressure, Firefox Android, and a physical touchscreen were not verified.
- Full browser-restart recovery is covered by lifecycle tests, not by a signed add-on surviving a real restart. Temporary installation ends on restart, and removal/reinstallation can erase stored results.
- Slack rendering, loading, access, and history availability still determine what can be captured. Missing or unverified replies remain explicitly marked.
- Snapshot-count and polling tests demonstrate reduced redundant work; they are not a measured speedup for live Slack collection. Collector waiting, thread-identity checks, and scrolling safeguards remain unchanged.

## Reproduce

See [DEVELOPMENT.md](DEVELOPMENT.md) for setup, test, lint, and packaging commands, including the two native locale runs. Inspect skipped-test counts: missing browser installations are reported as skips, not successful browser coverage.
