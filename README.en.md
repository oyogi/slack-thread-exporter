<div align="center">

# Slack Thread Exporter

**Save Slack conversations as JSON with the original message and replies for each thread.**

<a href="https://github.com/oyogi/slack-thread-exporter/actions/workflows/ci.yml"><img src="https://github.com/oyogi/slack-thread-exporter/actions/workflows/ci.yml/badge.svg?branch=main" alt="CI" align="middle"></a>
`Firefox 140+`
[`v1.6.3`](extension/manifest.json)
[`MIT`](LICENSE)

[Install](#temporary-installation) · [First export](#first-export) · [JSON examples](#inside-the-json) · [Privacy](PRIVACY.md#english) · [Português](README.md)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/progress-en-dark.png">
  <img src="docs/progress-en.png" width="336" alt="Panel in the fictional project-demo channel with two of four threads and four replies available to download.">
</picture>

</div>

Choose how many parent messages to save. If you select **10** and they have
**32 replies**, the file can contain all 42 messages grouped into ten threads.
Follow the export in the same Slack tab.

## Temporary installation

1. Download the [source ZIP](https://github.com/oyogi/slack-thread-exporter/archive/refs/heads/main.zip) and extract it.
2. In **Firefox 140 or later on desktop**, open `about:debugging#/runtime/this-firefox`.
3. Click **Load Temporary Add-on…** and select `extension/manifest.json` in the extracted folder. If you already have the packaged `slack-thread-exporter-firefox-v1.6.3.zip`, select that ZIP directly.
4. Open a channel on `app.slack.com` and choose **Slack Thread Exporter** from the extensions menu. The panel follows your Firefox language, in English or Brazilian Portuguese.

The temporary installation ends when Firefox restarts. Permanent installation
requires Mozilla signing. Leave signature verification enabled.

## First export

To save the last ten conversations, leave **Parent messages** at **10**, select
**Latest** and click **Collect**. Once it finishes, click **Download JSON** and
choose a folder in **Save As**. Use **Show in folder** to find the file.

<details>
<summary>See the controls for a four-thread export</summary>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/settings-en-dark.png">
  <img src="docs/settings-en.png" width="336" alt="Panel set to four parent messages, Latest, Threads and a 500 ms loading delay.">
</picture>

</details>

- **Count.** Enter a number from 1 to 1,000, drag the slider or adjust by one with **−** and **+**. Replies and channel join notices do not count toward this limit.
- **Starting point.** Select **Current position** to work back through history from the visible part of the channel. Change the default **500 ms** loading delay in **Collection options**.
- **Progress.** The total shows messages available to download. The bar advances after each thread is processed. You can use other tabs. Keep the source tab open on the same channel.
- **Partial results.** **Download partial JSON** saves progress while collection continues. **Stop and keep results** ends collection. Changing channels, reloading or closing the tab interrupts collection and preserves the last saved progress. Incomplete files end in `-partial.json`.

## Inside the JSON

| Structure | What to look for in each thread |
| --- | --- |
| Threads | `parent` holds the original message and `replies` contains the responses. |
| [Questions](examples/example-questions.json) | The first chronological reply becomes `question`. Later replies go into `answers`. |
| [Reviews](examples/example-reviews.json) | `task` identifies the work and `review_feedback` collects comments without inferring approval. |

The examples use invented data. All three structures preserve the original messages.
Check `expected_replies`, `completeness` and `warnings` before analyzing a thread.
If the first reply is missing, a different message may appear in `question`.
See the [JSON reference](DEVELOPMENT.md#json-contract).

Every channel starts with **Threads**. Select **Questions** or **Reviews** under
**Collection options** to remember that format for the channel. Select **Threads**
to clear the preference. When upgrading from 1.5.3, choose the format again for
channels that used the old built-in mapping.

## Privacy and recovery

Site access is limited to `app.slack.com`. The extension reads what the interface
can load. It uses no API tokens, skips attachment downloads and never sends
messages to its developer or other services. Private browsing is disabled
for the extension.

Firefox keeps the latest result and your preferences on the device. Reloading
Slack restores the panel without starting collection. **New collection** keeps
the previous copy until the first message of the new collection is saved.
**Clear saved copy** leaves downloads intact. Download any files you want to keep
before removing the extension.

[Privacy](PRIVACY.md#english) · [Development](DEVELOPMENT.md) · [Test results](VALIDATION.md) · [Mozilla submission](PUBLISHING.md)

[Contributing](CONTRIBUTING.md) · [Report a bug](https://github.com/oyogi/slack-thread-exporter/issues/new?template=bug.yml) · [Security](SECURITY.md)
