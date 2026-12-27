# Notes for AMO reviewers — 1.6.2

## Purpose and access

This extension exports Slack parent messages and their thread replies to local JSON using the already-rendered Slack web interface. It has no Slack API integration, server, account system, telemetry, analytics, advertising, or remote executable code. There are no embedded credentials or login tokens.

The add-on is an independent project. It does not impersonate Slack or use Slack's logo. Its public repository contains only extension code, documentation, tooling, and invented test data.

Normal use requires a Slack login and a channel with test messages and thread replies. The maintainer must append access details for a dedicated demonstration account/workspace in the private AMO reviewer field before submission. No credentials belong in this public file or ZIPs. The offline fixture offers additional reproducible checks.

## Manual check

1. Install the add-on in Firefox desktop 140+.
2. Open a Slack channel and click the add-on toolbar action. The compact panel opens inside Slack; no progress tab is created.
3. Select two parent messages using the numeric input, slider or step buttons, choose **Latest** or **Current position**, and leave the default **500 ms** loading interval.
4. Select **Collect**. The extension scrolls the channel and opens thread replies through Slack's own UI. The source tab must remain open on that channel; other tabs may be used.
5. Save a partial export while collection runs, or choose **Stop and keep results**. Download opens Firefox’s Save As dialog for a single JSON file. After completion, use **Show in folder** to locate it.
6. Change channels while idle: the panel updates without another toolbar click. Reload Slack: the panel returns and the latest saved result can be downloaded. Collection never restarts automatically.
7. Choose **Clear saved copy** to remove the local checkpoint. Previously downloaded files are unaffected. To run another collection without clearing first, open **New collection** and select **Collect again**.

The first toolbar activation enables panel restoration on subsequent Slack client pages. This restores UI only, not a running collector. On other websites the toolbar may focus an existing Slack tab; it never creates a page. Private browsing is disabled because checkpoints must not persist private-session data.

## Permissions

- `https://app.slack.com/*`: restore the panel across document navigation and read the user-selected channel's rendered messages. Content bootstrap is restricted to Slack client pages.
- `scripting`: inject the bundled panel and collector after activation.
- `storage`: save preferences and only the latest export/checkpoint in `storage.local`, never `storage.sync`.
- `downloads`: save user-requested JSON with `saveAs: true`.
- `data_collection_permissions.required: ["none"]`: no data is transmitted to a developer server or third party. The extension reads and stores messages locally and writes a user-requested download; see PRIVACY.md for the precise practices.

There are no cookies, all-sites, browsing-history, native-messaging, or web-request permissions. Extension pages use `connect-src 'none'`. The extension does not inject scripts into the page's MAIN world or read its authentication state.

The release targets desktop Firefox only; Android should not be selected in Developer Hub. `web-ext lint` may report `KEY_FIREFOX_ANDROID_UNSUPPORTED_BY_MIN_VERSION` because `gecko.strict_min_version` is 140 and Android's data-consent support starts at 142. The linter also considers Android when `gecko_android` is absent, as [explained by Mozilla maintainers](https://github.com/mozilla/web-ext/issues/3561). Desktop Firefox 140 supports the declared data-consent key. No Android compatibility claim is made to silence that conditional warning.

## Export behavior

Messages retain their original text and exact timestamp strings. Missing replies and interrupted runs remain explicitly marked in JSON. Every new workspace/channel pair uses ordinary parent and reply grouping. Choose a question or review layout in Collection options, switch channels, and return to confirm the choice is local to that channel. Selecting Threads removes the override. No personal channel or workspace IDs are shipped.

Changing the source channel during collection stops the run and keeps the saved partial result. Reloading or closing the source tab also interrupts the run; it cannot continue without a live Slack document. The latest stored checkpoint can be recovered from the panel. The first new checkpoint containing a parent replaces that result. Empty runs preserve the previous result.

## Source and reproduction

The project repository is https://github.com/oyogi/slack-thread-exporter. Use the matching 1.6.2 source archive to reproduce this package. The submitted extension is plain, readable JavaScript with no build transform, minification, obfuscation, bundler, or runtime dependency. npm dependencies are development/test tools only, pinned by package-lock.json. `python3 scripts/package.py` creates the ZIP by copying reviewed files; Python 3.9+ is required.

After extracting the source ZIP, the runtime package can be rebuilt offline with `python3 scripts/package.py`. For the development tests (optional):

```bash
npm ci
npx playwright install firefox chromium
npm test
npm run test:ui
npm run test:spa
npm run lint
npm run build
```

`tests/entry-smoke.py` additionally installs the production extension in standard desktop Firefox and clicks its real toolbar button. Its isolated proxy serves only invented Slack fixtures and blocks external traffic. The test generates temporary localhost TLS material and a temporary Firefox profile; neither is part of the add-on. Only the OS file chooser is replaced; Blob creation, the download API, and disk writes are real. See DEVELOPMENT.md and VALIDATION.md for commands and limitations.

The add-on identity is `slack-thread-exporter@oyogi`, unchanged since 1.5.0. Earlier temporary builds used `slack-thread-exporter@yogi.local`; those are separate installations with separate storage. The release has not been claimed as signed or published before AMO confirms it.
