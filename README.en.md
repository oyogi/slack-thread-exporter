# Slack Thread Exporter — 1.4.0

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
- Start collection and follow the progress tab. Keep the original Slack tab on the same channel and Firefox open; you can work in other tabs.
- Stop at any time and download the partial result. **Download export** opens **Save As** so you can choose the folder.

The panel sits against the page's top and right edges. Configured channels automatically use question or review structure. Original message text is preserved without automatic translation.

## Data and limitations

Collection and downloads remain on the device. Only the latest checkpoint is kept in extension-local storage; a new collection replaces it. You can recover it after closing or reloading the Slack tab, but do not rely on recovery after removing or reinstalling the add-on.

The extension does not send exports to GitHub or an LLM and needs no Slack API tokens. It reads only what the interface can load, does not download attachments, and marks incomplete results. Slack changes or tab suspension can interrupt collection.

## Development

See [DEVELOPMENT.md](DEVELOPMENT.md) for architecture, JSON structure, and test commands; [VALIDATION.md](VALIDATION.md) records coverage and limitations. All [examples](examples/) use invented data.

## License

[MIT](LICENSE) — copyright 2026 Yogi.
