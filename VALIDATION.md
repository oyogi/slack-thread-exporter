# Validation

## 1.6.3 release candidate

The unsigned desktop Firefox ZIP contains 53,738 bytes. Its SHA-256 is `7053f155861b5f1ce855252fef46a9299fd496d4290f79805873c7877a92fc76` with Python 3.12.14 and zlib 1.3.2. The first AMO upload used version 1.6.2 before the two Slack fixes below. Use 1.6.3 for the next submission.

| Check | Observed result |
| --- | --- |
| Runtime comparison | Compared all 14 entries against the corrected 1.6.2 ZIP used in the signed-in test. The only difference is the version value in `manifest.json`. The extension ID, permissions and all scripts are unchanged. |
| Automated checks | 99 tests passed with zero failures. One optional test requiring a private HTML fixture was skipped. All 14 Firefox UI scenarios and the Chromium navigation test passed. |
| Native desktop Firefox | The 1.6.3 ZIP ran in Firefox 153.9.0 ESR in pt-BR and en-US on isolated Xvfb displays with `--headed --addon`. Local fixtures exercised the toolbar, settings, tab visibility, channel changes, recovery, Stop and Clear. Each language wrote and parsed four JSON files using a test file picker. |
| Package and compatibility | The runtime, source and AMO kit rebuild identically offline. The source includes both language guides with light and dark panel captures. Local lint reported zero errors, zero notices and the single Android warning described below. |

The signed-in Slack test below used the revised 1.6.2 package. The maintainer separately confirmed password-only access to the demonstration account. Validate 1.6.3 in AMO before submitting it for review.

## 1.6.2 release candidate

The recovered source was based on GitHub revision `a8f0c79`. The release branch also includes the CI, documentation and test updates from `c741991`. After two fixes from testing in Slack, the unsigned Firefox ZIP is 53,738 bytes and has SHA-256 `fe93d4c4ca1c45aeb5742957eac16aff0e241af1ca6fee2a8a3854828a74f798` with Python 3.12.14 and zlib 1.3.2. All conversations used invented content.

| Check | Observed result |
| --- | --- |
| Recovered offline demo | All 9 cases passed in desktop Firefox. The standalone HTML exercises the original embedded collector. |
| `npm test` | 99 passed, 0 failed. Only the optional private Slack HTML test was skipped. Browser cases ran in Playwright Firefox 153.0. |
| `npm run test:ui` | All 14 Firefox scenarios passed, seven per language, including keyboard navigation, small displays, dark mode, failed saves and recovery. |
| `npm run test:spa` | Chromium switched channels and exported both layouts with no reload. A locally fulfilled HTTPS document exercised the real History API and download receipts. |
| `npm run test:entry` with `--addon` | In separate headless profiles, Firefox 153.9.0 ESR on Linux passed in pt-BR and en-US. The real toolbar action, native localization, tab visibility, reload recovery, settings, Stop and Clear passed. The extension opened no tabs. |
| Downloads | Each native run wrote and parsed four real files using the test picker. These covered a complete export, live partial, manual stop and interrupted recovery. |
| Signed-in Slack web client | Installed the revised ZIP in a visible Firefox 153.9.0 ESR window on Linux in pt-BR. In each of two demo channels, selected the latest two conversations with a 500 ms delay. Both files saved through the system dialog and contained two parents, four replies and no warnings. All 12 timestamps were unique. Text, parent links, permalinks and channel IDs matched. |
| Manual interaction | Editing the count left the Slack draft empty. Reload restored the saved result. Switching channels in the same tab and collecting again produced only the second channel's messages. Clear removed the saved copy. |
| `web-ext lint` 10.9.0 | 0 errors, 0 notices and 1 compatibility warning. Android introduced the data consent key in 142. This version targets desktop Firefox 140+ only. |
| Packaging | The runtime ZIP contains the manifest at its root, readable extension files and the MIT license. The submission kit includes two 1280 × 800 Playwright Firefox screenshots of the production panel on an invented conversation. |

### Corrections verified

- A channel join notice previously displaced a requested parent. The parser now skips empty system notices and breaks author inference across them. Regression cases protect messages with text, files, reply controls, a reply count or an expansion control.
- Slack previously redirected digits from the count field to its message composer. Key events from the panel stay inside it. The keyboard tests also check that the surrounding page still receives keys when focus is outside the panel.
- Conflicting row and timestamp channel IDs block the start of collection. A conflict during a thread read preserves verified replies and marks the thread partial. New source URLs omit query, fragment and thread-view details. The original message links keep their own thread data.
- Preference warnings survive starting a run, even if the storage error is received before Collect. A rejected replacement keeps the prior export and its save warning.
- Tests now clone toolbar arguments across Node VM contexts and supply a secure local document for SPA downloads. The native harness accepts a specific ZIP and a graphical session. See [DEVELOPMENT.md](DEVELOPMENT.md) for reproduction.

### Remaining coverage

The automated browser tests use local fixtures. The separate signed-in check covered two short channel histories in a demonstration workspace. Longer histories, other Slack layouts, screen-reader speech, other operating systems and the oldest supported Firefox version still need coverage. Provide working reviewer access through the private AMO field. The revised ZIP needs its own AMO validation, review and signing.

## Earlier 1.6.2 preparation

The following results were recorded with the recovered source before native browser testing.

| Check | Result |
| --- | --- |
| Format, source identity, collector, background, checkpoints, polling and localization | 73 regression cases passed in a hosted V8 runtime with in-memory filesystem, test and browser API adapters. The production scripts and test assertions were used. |
| Toolbar through download | Twelve synthetic runs combined three Slack route types (channel, private group and direct conversation in distinct test workspaces), two starting points and two languages. Each used the toolbar handler, keyboard minimize and reopen, theme change, live download, stop, reopen setup, complete download and clear. Every run checked the source, two replies, partial suffix, Save As request, badge, saved state, step buttons, JSON Blob contents and scoped folder action. A DOM adapter supplied rows. These checks cannot establish compatibility with Slack's current markup or verify writes to disk. |
| Preview fixtures | The packaged parser, collector and JSON formatter processed the demonstration's virtualized rows in an in-memory DOM adapter. In each of three conversations, Latest returned the ten expected parents and eight replies. Current position returned four specific parents and three replies. Each message's text, author and reply membership matched the invented input. Timers were accelerated. |
| Navigation and loading | The 24 parser and collector runs covered three conversation types across eight scenarios each. These included switching channels, stopping, requesting 1,000 parents from a 12-message fixture, both structured layouts and a 45-reply thread. Isolated cases covered old timestamp links during channel switches, quoted links, skipped authors, delayed and stuck placeholders, and an empty channel. |
| Package and source | JavaScript parsed, both catalogs and placeholders agreed, and the root package, lockfile and manifest versions matched. Both old channel identifiers were absent from the candidate. ZIP entries were unpacked and checked against the reviewed inputs. |
| Accessibility | Text/background token pairs exceeded 4.5:1 in both palettes. The focus, input border and progress bar colors exceeded 3:1 against their adjacent backgrounds. The packaged SVG has matching 32, 64 and 128 px artwork. |

## Historical validation — 1.5.3

### Automated checks on main

The 1.5.3 panel was exercised with invented data on 2026-12-27. [CI](https://github.com/oyogi/slack-thread-exporter/actions/workflows/ci.yml) repeats these checks on pushes to main and pull requests.

| Check | Result |
| --- | --- |
| `npm test` with Playwright Firefox | 78 passed, 1 optional local HTML fixture skipped |
| `npm run test:ui` | 14 passed across English and Brazilian Portuguese, including simulated storage failures |
| `npm run test:spa` | Chromium exported two synthetic channels after in-page navigation |
| `npm run lint` | No errors. One compatibility warning for Firefox for Android versions below 142. This add-on targets desktop Firefox. |
| `npm run build` | Firefox, source and submission archives built and checked |

This run did not exercise an authenticated Slack workspace, the native desktop toolbar or Mozilla's submission validator. The results below describe earlier runs.

### Release review on 2026-12-07

All fixtures, message text, exports, and screenshots are invented. No authenticated Slack workspace, private HTML, credentials, or real exports were used or packaged.

## Additional checks in 1.5.3

- 56 non-browser regression tests passed.
- Local Chromium tests with invented Slack messages verified count slider synchronization, exact numeric input, saved preferences, light/dark layout, and channel switching.
- The Firefox-only UI suite, toolbar entry test, and Mozilla lint were not rerun because Firefox and Node development dependencies were unavailable. Earlier results below are historical.
- Publication review: regenerated both 1280 × 800 listing screenshots from the unmodified 1.5.3 panel in a synthetic Chromium fixture; updated icon documentation, localized listing text, privacy policy, reviewer notes and test-workspace instructions.
- Re-ran all 56 non-browser tests and bilingual Chromium checks: range keyboard bounds, numeric input synchronization, saved preferences, partial JSON, and a new collection after a same-document channel switch.
- Native Firefox, the Mozilla lint tool, the AMO validator, and authenticated Slack are still pending. The test-workspace credentials must be supplied privately by the maintainer. No runtime changes were made in the publication-only review.

## Additional checks in 1.5.2

- **56 unit/regression tests passed** for background routing, stale sender URLs, trusted-page checks, preferences, checkpoints, export format, and localization (Node.js 22).
- **Synthetic SPA navigation test passed in Chromium**: pushState first changes the route, the old channel is blocked while the list is stale, and two subsequent exports use distinct question/review structures without reload or toolbar reinjection. The test contains invented messages only and runs on `about:blank` with an isolated test-only location adapter.
- JavaScript syntax checks passed for all changed scripts. The six new PNG icon sizes were inspected visually, and both locale catalogs contain the new loading message.
- **Not run in this environment:** the authenticated live Slack experience, native Firefox toolbar test, the complete 1.5.1 browser test suite, and `web-ext lint` (Firefox and some npm dependencies were unavailable in the container). Results in the older table below are from the previous 1.5.1 release and must not be presented as newly reverified results.

## Results (carried over from v1.5.1)

| Check | Result |
| --- | --- |
| JSON formatting and original-data preservation | 8 passed |
| Collector and DOM regression tests | 20 passed; 1 optional private-HTML test skipped because no private fixture was supplied |
| Background lifecycle, authorization, navigation, preference merging, and download tests | 26 passed |
| Localization and placeholder tests | 7 passed |
| Checkpoint ordering and batching | 5 passed |
| Saved-job watcher and snapshot tests | 8 passed |
| Full `npm test` run | **74 passed, 0 failed, 1 skipped** |
| Bilingual Firefox UI scenarios | **14 passed**: 7 English, 7 Portuguese, including the new startup and preference regressions |
| Native Firefox toolbar entry | **2 passed**, standard Firefox **153.0**, real `en-US` and `pt-BR` builds; includes the two-tab preference regression |
| Native JSON downloads | **8 files**: complete, live partial, stopped partial, and interrupted recovery in each language |
| Extra tabs created by the extension | **0** in both native runs |
| `web-ext` 10.9.0 lint | **0 errors, 0 notices, 1 Android compatibility warning**, explained below |

## Reliability regressions fixed in 1.5.1

The review reproduced failures against the preceding implementation before applying fixes. New automated coverage verifies:

- A loading newest message is awaited rather than silently replaced with an older one. A permanent placeholder produces an explicit error without an invented anchor; a loading gap discovered later preserves captured threads as partial.
- A complete parent or reply edited to a shorter text replaces the earlier observation. An explicitly truncated preview does not overwrite previously captured full text.
- An expanded message toggle is clicked once and remains expanded. Verified replies survive a later channel/thread identity mismatch, while the invalid reply remains excluded.
- Stop or pagehide during a delayed BEGIN response prevents collector startup and subsequent Slack clicks, with the correct stop reason.
- An old tab's open/minimize action cannot overwrite newer collection settings. Concurrent validated preference patches preserve distinct fields; invalid fields and untrusted senders cannot mutate saved preferences.
- A late preference read cannot minimize a panel after the user has begun editing or take focus away from the count field.
- Failure of an optional download status lookup does not revoke a Blob after Firefox has accepted its download. Actual download-creation errors still return failure and release the unused Blob.
- Unavailable activation storage does not block opening the usable panel, and the restoration limitation is shown in the interface.

These use invented messages and controlled loading/storage faults. They establish the specific regression behavior, not compatibility with every live Slack layout.

## One-panel interface

The real toolbar action opens only the in-page Slack panel. It sits at top 0/right 0, is 336 CSS pixels wide, and fits smaller viewports. Collection settings, progress, partial/final JSON download, Stop, recovery, and Clear are all available there. No monitor page or `tabs.create` path remains.

The default quantity is 10, the starting point is latest messages, and the default loading interval is 500 ms. Position and fallback structure use native radio groups with sliding selection indicators and arrow-key navigation. The interval uses a native range input. Validated preferences are remembered locally.

Tests cover native keyboard activation, focus transfer, Escape, minimizing/reopening, action feedback, suppressed duplicate downloads, and clickable targets of at least 44 CSS pixels. Light/dark and reduced-motion modes were checked in component tests, including 320 × 400 and 320 × 640 viewports with reachable focused controls and no horizontal overflow. Screenshots were inspected visually.

## Navigation and interruption

The panel updates its channel and automatic structure after Slack route changes without another toolbar click. Removing the host reconnects it. Minimization and the page's existing focus are preserved during automatic updates. A reload restores the activated panel without starting collection or taking focus; returning to a visible tab refreshes its saved export.

The native entry tests exposed a race between `pagehide` finishing the collector and the new document's bootstrap. The fix preserves typed interruption reasons and marks reload results interrupted in either ordering. Regression tests require `source_tab_reloaded`, retain captured replies, and reject a false user-stop warning in the panel, root JSON warnings, and thread warnings. Explicit Stop keeps its proper user-stop reason. Channel changes remain partial and retain their original source identity.

Late checkpoint/END messages cannot overwrite a newer or interrupted job. A failed save retains the local in-memory export. Explicit Clear can release an obsolete local copy after confirming a different job exists, without deleting the newer job. Private-session and untrusted senders are rejected.

## Native Firefox entry

`tests/entry-smoke.py` temporarily installs the production add-on and clicks its actual toolbar button. It verifies native localization, radios/range keyboard input, channel changes, detached-host restoration, and collection of 2 parent messages with 4 replies while the source document reports `document.hidden === true`.

Each locale also verifies completed-export recovery after reload, a partial download while collection continues, Stop, interrupted-checkpoint recovery, Clear persistence, and reopening the existing Slack panel from the toolbar on another tab. A second Slack fixture tab changes the actual controls to 30 messages, current position, and 1200 ms. Reloads prove that minimizing the first tab's stale form and reopening the second tab preserve those newer settings; extension storage is not mocked. The installed manifest is checked for `scripting`, `downloads`, and `storage`, the single Slack host permission, and the absence of `activeTab`.

An isolated local proxy supplies invented content and blocks external traffic. Firefox's message transport, extension storage, locale API, Blob downloads, document visibility, and disk writes remain real. The OS file chooser is replaced by a test picker. The native harness rejects Playwright's patched Firefox because that build alters background-tab visibility; Playwright Firefox is used only for component/collector tests.

## Lint and publication

The sole lint warning is `KEY_FIREFOX_ANDROID_UNSUPPORTED_BY_MIN_VERSION`: desktop minimum 140 supports the data-consent declaration, while Android introduced it in 142. The validator considers hypothetical Android compatibility even without `gecko_android`, because Developer Hub can enable Android separately. [Mozilla maintainers explain this behavior](https://github.com/mozilla/web-ext/issues/3561).

This release is prepared for **desktop Firefox only**. Select only desktop platforms in AMO. The warning is documented rather than hidden or addressed by declaring untested Android support. Local validation does not mean the extension has been submitted, signed, or approved by Mozilla.

Packaging includes only allowlisted project files. Runtime and source ZIP entries are checked against the final Git tree, the manifest sits at the root of the runtime ZIP, and repeated builds produce matching SHA-256 values. Listing screenshots contain only the synthetic native-test conversation. See [PUBLISHING.md](PUBLISHING.md) for the submission kit and owner steps.

## Historical limitations in 1.5.1

- The user's authenticated Slack workspace and the current real Slack DOM. Long real-world runs, loading limits, and tab suspension under memory pressure still need a live workspace check.
- The operating system's actual Save As dialog. Firefox's download request and completed files were verified with the test picker.
- Physical touch hardware, screen-reader output, Android, macOS, Windows, and every supported Firefox version. Native runs used Linux desktop Firefox 153.0.
- Real back/forward-cache restoration: pagehide/pageshow cancellation is tested synthetically; the native fixture uses no-store and does not prove BFCache caching.
- A signed add-on surviving a full browser restart, and AMO submission, review, or signing. Lifecycle tests cover interruption; temporary add-on installation ends at browser restart. Uninstalling/reinstalling can erase saved results.

These checks are correctness and interaction tests, not a benchmark of live Slack throughput. The shorter default delay does not remove thread-identity, loading, or completeness checks.

## Reproduce

See [DEVELOPMENT.md](DEVELOPMENT.md) for installation, test, lint, and package commands, including separate native locale runs. Inspect skipped-test counts: missing browser executables are skips, not successful browser coverage.
