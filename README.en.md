# Slack Thread Exporter — 1.5.2

[Português](README.md)

A Firefox extension that exports Slack messages with their thread replies to **JSON** for an LLM or further processing. The compact interface follows Firefox's language, with English and Brazilian Portuguese support.

Requires **Firefox desktop 140+**.

## Install

1. Download the [source ZIP](https://github.com/oyogi/slack-thread-exporter/archive/refs/heads/main.zip) and extract it.
2. Open `about:debugging#/runtime/this-firefox`.
3. Click **Load Temporary Add-on…** and select `extension/manifest.json` inside the extracted folder. A packaged Firefox extension ZIP can be selected directly.
4. Open a Slack channel and click **Slack Thread Exporter** in Firefox's extensions menu.

This temporary installation ends when Firefox restarts. Permanent installation requires Mozilla signing; do not change signature verification settings.

## Use

- Choose **1–1,000 parent messages**; the default is **10**. Replies do not count toward that limit.
- Choose **Latest messages** (default) or **Current position** to start at the visible part of the channel and collect older messages.
- Follow everything inside the Slack panel, without opening another page. The default wait is **500 ms**, adjustable with a slider.
- Download a partial result during collection or stop at any time. **Download export** opens **Save As** so you can choose the folder.

The panel detects internal channel navigation without reloading and waits for the new channel to load before collecting. The panel follows channel changes and returns after reloading Slack. Open it once from the extension button; collection never starts automatically. Changing channels during a collection stops it and preserves the partial result. You can use other tabs while the original Slack tab remains open on the same channel.

## Data and limitations

Collection and downloads remain on the device. Only the latest checkpoint is kept in extension-local storage; a new collection replaces it. You can recover it after closing or reloading the Slack tab, but do not rely on recovery after removing or reinstalling the add-on.

Site access is limited to `app.slack.com`. The extension does not send exports to GitHub or an LLM and needs no Slack API tokens. It reads what the interface can load, does not download attachments, and identifies incomplete results. See the [privacy policy](PRIVACY.md).

## Development

See [DEVELOPMENT.md](DEVELOPMENT.md), [test results](VALIDATION.md), and the [Mozilla publication guide](PUBLISHING.md). This version still needs submission and signing by Mozilla. All [examples](examples/) are invented.

## License

[MIT](LICENSE) — copyright 2026 Yogi.
