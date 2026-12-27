<div align="center">

# Slack Thread Exporter

**Save Slack conversations as JSON with the original message and replies for each thread.**

![Firefox 140+](https://img.shields.io/badge/Firefox-140%2B-ff7139?logo=firefoxbrowser&logoColor=white)
[![CI](https://github.com/oyogi/slack-thread-exporter/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/oyogi/slack-thread-exporter/actions/workflows/ci.yml)
[![License MIT](https://img.shields.io/badge/license-MIT-1a5fb4)](LICENSE)

[Install](#temporary-installation) · [First export](#first-export) · [JSON examples](#inside-the-json) · [Português](README.md)

<img src="docs/progress-en.png" width="336" alt="Slack panel in the fictional project-demo channel showing one of four threads collected and two replies">

</div>


## Temporary installation

1. In **Firefox 140 or later on desktop**, download and extract the [source ZIP](https://github.com/oyogi/slack-thread-exporter/archive/refs/heads/main.zip).
2. Open `about:debugging#/runtime/this-firefox`, click **Load Temporary Add-on…** and select `extension/manifest.json` in the extracted folder. If you already have the packaged extension ZIP, select that file directly.
3. Open a channel on `app.slack.com` and choose **Slack Thread Exporter** from the extensions menu. The panel follows your Firefox language, in English or Brazilian Portuguese.

The temporary installation ends when Firefox restarts. Version 1.5.3 still needs submission and signing by Mozilla for permanent installation. Leave signature verification enabled.

## First export

To export the last ten conversations in a channel, leave **Messages** at **10**, choose **Latest** and click **Collect**. Each parent message counts once, even if it has dozens of replies.

<details>
<summary>See the panel controls for a four-thread export</summary>

<img src="docs/settings-en.png" width="336" alt="Message count, starting point, structure and adjustable loading delay in the English panel">

</details>

- Choose **1 to 1,000** parent messages. To work back through history from the visible part of the channel, select **Current position**. The loading delay defaults to **500 ms**.
- You can use other tabs. Keep the source tab open on the same channel. Switching channels, closing the tab or reloading interrupts collection. The panel follows navigation and waits for the new channel to load before you can start again.
- While collection runs, choose **Download partial export** to save progress. Once it finishes, click **Download export** and pick a folder in **Save As**.

## Inside the JSON

| Structure | What to look for in each thread |
| --- | --- |
| Threads | `parent` holds the original message and `replies` contains the responses. |
| [Questions](examples/example-questions.json) | The first chronological reply becomes `question`. Later replies go into `answers`. |
| [Reviews](examples/example-reviews.json) | `task` identifies the work and `review_feedback` collects comments without inferring approval. |

The examples use invented data. All three formats preserve the original messages. Check `expected_replies`, `completeness` and `warnings` before analyzing a thread. A missing reply can change which text appears as the question. See the [JSON reference](DEVELOPMENT.md#json-contract).

## Privacy and recovery

Site access is limited to `app.slack.com`. The extension reads what the interface can load. It uses no API tokens, skips attachment downloads and never sends exports to external services or language models. Private browsing is disabled for this extension.

Firefox keeps only the latest collection in extension-local storage. Reopen the panel to recover the last saved progress. Collection starts only when you click **Collect** and replaces the saved data. Download the JSON before starting another collection, restarting the browser or removing the extension.

[Privacy](PRIVACY.md) · [Development](DEVELOPMENT.md) · [Test results](VALIDATION.md) · [Mozilla submission](PUBLISHING.md)

[Contributing](CONTRIBUTING.md) · [Report a bug](https://github.com/oyogi/slack-thread-exporter/issues/new?template=bug.yml) · [Security](SECURITY.md)
