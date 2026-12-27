# Slack Thread Exporter — 1.6.2

[Português](README.md)

A Firefox extension that exports Slack messages with their thread replies to **JSON** for an LLM or further processing. The compact interface follows Firefox's language, with English and Brazilian Portuguese support.

Requires **Firefox desktop 140+**.

## Install

1. Use `slack-thread-exporter-firefox-v1.6.2.zip` or extract the source archive from this version.
2. Open `about:debugging#/runtime/this-firefox` and select **Load Temporary Add-on…**.
3. Choose the Firefox ZIP directly or select `extension/manifest.json` in the extracted folder. Its `version` should read `1.6.2`.
4. Open a Slack channel and click **Slack Thread Exporter** in Firefox's extensions menu.

This temporary installation ends when Firefox restarts. Permanent installation requires Mozilla signing. Keep signature verification enabled.

## Use

- Choose **1–1,000 parent messages**. The default is **10**. Type the count, drag the slider or adjust it with **−** and **+**. Replies do not count toward that limit.
- Choose **Latest** (default) or **Current position** to start at the visible part of the channel and collect older messages.
- Follow everything inside the Slack panel, without opening another page. The default wait is **500 ms**, adjustable with a slider.
- **Download partial JSON** saves a snapshot while collection continues. **Stop and keep results** ends collection and retains the available messages.
- Use **Download JSON** when the export is complete. Firefox opens **Save As** so you can choose a folder. After a confirmed download, select **Show in folder** to locate the file. Cancelling keeps the export available. Unfinished files end in `-partial.json`.
- **New collection** opens the settings. Your prior result is replaced when the first message from the new collection is saved. **Clear saved copy** leaves downloads on disk.

The total includes parents already available for download. The bar advances after each parent and its replies have been processed. The toolbar shows ✓ for completed exports and ! with a partial-export tooltip if collection stopped or an export is incomplete.

The panel detects internal channel navigation without reloading and waits for the new channel to load before collecting. The panel follows channel changes and returns after reloading Slack. Open it once from the extension button. Collection never starts automatically. Changing channels during a collection stops it and preserves the partial result. You can use other tabs while the original Slack tab remains open on the same channel.

The **Export threads** panel matches the light or dark background of the open conversation. If the page does not indicate a theme, it uses the Firefox preference. Each channel starts with **Threads**. In **Collection options**, choose **Questions** or **Reviews** for a particular channel. Firefox remembers the choice when you return. Select **Threads** to remove that customization. When upgrading from 1.5.3, choose a layout once for channels that used the old built-in mapping.

## Data and limitations

Collection and downloads remain on the device. Only the latest checkpoint is kept in extension-local storage. You can recover it after closing or reloading the Slack tab, but do not rely on recovery after removing or reinstalling the add-on.

Site access is limited to `app.slack.com`. The extension does not send exports to GitHub or an LLM and needs no Slack API tokens. It reads what the interface can load, does not download attachments, and identifies incomplete results. See the [privacy policy](PRIVACY.md).

## Development

See [DEVELOPMENT.md](DEVELOPMENT.md), [test results](VALIDATION.md), and the [Mozilla publication guide](PUBLISHING.md). This version still needs submission and signing by Mozilla. All [examples](examples/) are invented.

## License

[MIT](LICENSE) — copyright 2026 Yogi.
