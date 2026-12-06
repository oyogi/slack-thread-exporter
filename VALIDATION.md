# Validation — version 1.1.0

Validated on 6 December 2026 in isolated Firefox 153 instances. Tests used invented Slack messages only. No authenticated Slack session, private HTML, credentials, or real exports were used or included in this repository.

The unchanged 1.0.0 baseline was recovered from the saved source ZIP and committed before editing. Its SHA-256 is `af5083bfc27ee591a12edf3f18642b70853af6e309a6746c0fb6b2a40efb3bac`.

## Results

| Check | Result |
| --- | --- |
| JavaScript syntax | Passed |
| Existing collector and formatter suite | **20 passed, 0 failed, 1 intentionally skipped** |
| Compact panel interaction and accessibility scenarios | **4 passed** |
| Visible controls measured across panel states | **48 measured, minimum 44 × 44 CSS pixels** |
| Narrow and short layouts | **320 × 640 and 320 × 400: no horizontal overflow** |
| Real Firefox toolbar action → production background → isolated content scripts | Passed |
| Real Markdown/JSON downloads and stopped-run download | **3 valid files saved** |
| Mozilla `web-ext` 10.9.0 lint | **0 errors, 0 warnings, 0 notices** |
| ZIP paths, manifests and archive integrity | Checked during packaging |
| Git history | Clean base commit followed by the interface update |

The one skipped regression test optionally reads the original private HTML snapshot. That input was deliberately not provided for this update. All other collector/formatter tests ran, including virtualized channel/thread scrolling, exact timestamp ordering, current-position anchoring, delayed thread switching, cancellation, channel changes, shortages, and explicit partial results.

## Panel interaction checks

The compact panel tests use the production parser, collector, formatter, and panel with invented Slack content. This layer mocks only the extension message/download transport. It covers:

- One numeric count field; no redundant count presets.
- Latest messages as the default and current position as the alternative.
- Automatic format with no selector in the two recognized channels.
- Generic threads plus a format fallback on unknown channels.
- Keyboard Tab/Enter/Space/Escape, reachable focus, minimizing, and reopening.
- Focus transfer from Collect to Stop and then Markdown only while focus remains in the panel.
- No focus stealing after the user returns to the Slack page.
- Progress, completion, partial results, stopping, and downloads.
- No duplicate panel or listeners after repeated activation.
- Touch-sized controls and layouts at narrow/short viewports.

## Real entry-point and download check

`tests/entry-smoke.py` installs the unchanged production extension files as a normal temporary Firefox add-on, without disabling signature enforcement. It clicks the real action button in the Firefox toolbar through WebDriver/Marionette. The panel is injected by `background.js` and `browser.scripting` in the isolated extension content environment with its closed Shadow DOM.

The script collects two parent threads with four replies, exports JSON and Markdown through the production extension messaging and `browser.downloads` APIs, and verifies the files on disk. It minimizes and reopens through the same toolbar action without losing data or duplicating the panel. A second run is stopped and a valid partial JSON file is also saved.

The browser runs in a disposable profile. A local HTTPS proxy serves invented Slack markup at the expected test URL and refuses other destinations; it does not forward requests to Slack. Temporary profiles, certificates and generated exports are removed after the test and are never included in the source or Git history.

### Exact limits

- The native operating-system Save As chooser is replaced by a test-only file picker that chooses a temporary folder. The real Firefox download API, generated blob, extension messaging, and disk writes are exercised. Three save-mode picker calls were observed.
- The installed Firefox profile and authenticated Slack workspace of the user were not accessed.
- Touch target sizes and narrow layouts were checked in Firefox automation; a physical touchscreen was not used.
- The tests do not guarantee compatibility with future Slack markup or content that Slack cannot load. The unchanged collector records partial/unknown completeness when appropriate.

## Reproduce

```bash
npm install
npx playwright install firefox
EXPORTER_BROWSER=firefox npm test
npm run test:ui
python3 -m pip install -r tests/requirements-entry.txt
npm run test:entry
npm run lint
npm run build
```

Set `FIREFOX_PATH` for the entry test if you use a different installed Firefox. The source ZIP contains only code, documentation, and invented fixtures; the companion Git bundle contains the two reviewed commits.
