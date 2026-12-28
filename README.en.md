<div align="center">

# Slack Thread Exporter 1.6.2

**Save Slack conversations as JSON with the original message and replies for each thread.**

<a href="https://github.com/oyogi/slack-thread-exporter/actions/workflows/ci.yml"><img src="https://github.com/oyogi/slack-thread-exporter/actions/workflows/ci.yml/badge.svg?branch=main" alt="CI" align="middle"></a>
`Firefox 140+`
[`MIT`](LICENSE)

[Install](#temporary-installation) · [First export](#first-export) · [JSON examples](#inside-the-json) · [Português](README.md)

<img src="docs/progress-en.png" width="336" alt="Slack panel in the fictional project-demo channel showing two of four threads and four replies available to download">

</div>

## Temporary installation

1. Use `slack-thread-exporter-firefox-v1.6.2.zip` or extract the source archive from this version.
2. Open `about:debugging#/runtime/this-firefox` and select **Load Temporary Add-on…**.
3. Choose the Firefox ZIP directly or select `extension/manifest.json` in the extracted folder. Its `version` should read `1.6.2`.
4. Open a Slack channel and click **Slack Thread Exporter** in Firefox's extensions menu.

This temporary installation ends when Firefox restarts. Permanent installation requires Mozilla signing. Keep signature verification enabled.

## First export

In an open channel, leave **Parent messages** at **10**, select **Latest** and click **Collect**. Replies are counted separately. Collection starts only when you request it.

<details>
<summary>See the panel controls for a four-thread export</summary>

<img src="docs/settings-en.png" width="336" alt="Message count, starting point, structure and adjustable loading delay in the English panel">

</details>

- Choose **1–1,000 parent messages**. Type the count, drag the slider or adjust it with **−** and **+**.
- Choose **Latest** (default) or **Current position** to start at the visible part of the channel and collect older messages.
- Follow everything inside the Slack panel, without opening another page. The default wait is **500 ms**, adjustable with a slider.
- **Download partial JSON** saves a snapshot while collection continues. **Stop and keep results** ends collection and retains the available messages.
- Use **Download JSON** when the export is complete. Firefox opens **Save As** so you can choose a folder. After a confirmed download, select **Show in folder** to locate the file. Cancelling keeps the export available. Unfinished files end in `-partial.json`.
- **New collection** opens the settings. Your prior result is replaced when the first message from the new collection is saved. **Clear saved copy** leaves downloads on disk.

The total includes parents already available for download. The bar advances after each parent and its replies have been processed. The toolbar shows ✓ for completed exports and ! with a partial-export tooltip if collection stopped or an export is incomplete.

The panel returns after reloading Slack and follows channel changes. Wait for the new channel to load before starting another collection. You can use other tabs. Keep the source tab open on the same channel until collection finishes. Switching channels, closing the tab or reloading it interrupts collection and preserves the partial result.

The **Export threads** panel matches the light or dark background of the open conversation. If the page does not indicate a theme, it uses the Firefox preference. Each channel starts with **Threads**. In **Collection options**, choose **Questions** or **Reviews** for a particular channel. Firefox remembers the choice when you return. Select **Threads** to remove that customization. When upgrading from 1.5.3, choose a layout once for channels that used the old built-in mapping.

## Inside the JSON

| Structure | What to look for in each thread |
| --- | --- |
| Threads | `parent` holds the original message and `replies` contains the responses. |
| [Questions](examples/example-questions.json) | The first chronological reply becomes `question`. Later replies go into `answers`. |
| [Reviews](examples/example-reviews.json) | `task` identifies the work and `review_feedback` collects comments without inferring approval. |

The examples use invented data. All three formats preserve the original messages. Check `expected_replies`, `completeness` and `warnings` before analyzing a thread. A missing reply can change which text appears as the question. See the [JSON reference](DEVELOPMENT.md#json-contract).

## Privacy and recovery

Firefox keeps the latest result and panel preferences in extension-local storage. Reopen the panel to download the last saved copy. Download any files you want to keep before removing or reinstalling the extension.

Site access is limited to `app.slack.com`. The extension reads messages that the interface can load. It uses no API tokens, skips attachment downloads and never sends exports to external services or language models. Private browsing is disabled for the extension.

[Privacy](PRIVACY.md) · [Development](DEVELOPMENT.md) · [Test results](VALIDATION.md) · [Mozilla submission](PUBLISHING.md)

[Contributing](CONTRIBUTING.md) · [Report a bug](https://github.com/oyogi/slack-thread-exporter/issues/new?template=bug.yml) · [Security](SECURITY.md)
