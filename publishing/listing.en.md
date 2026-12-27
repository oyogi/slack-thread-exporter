# AMO listing — English

## Name

Slack Thread Exporter

## Summary

Export Slack messages and their thread replies to local JSON. Choose a message count, follow progress inside Slack, and save complete or partial results.

## Description

Turn Slack conversations into structured JSON for your own analysis. Choose 1–1,000 parent messages. Thread replies do not count toward that limit.

- Start from the latest messages or your current position.
- Follow progress, stop collection, and download a partial result in the same Slack panel.
- Switch channels without reopening the panel. Changing channels during collection stops the current run and preserves the partial export.
- Recover the latest saved export after a tab reload.
- Use the slider, step buttons or numeric input to choose a count. Adjust the loading interval (500 ms by default).
- Use English or Brazilian Portuguese, based on your Firefox language.

The panel sits at the top right of the page and supports keyboard navigation. It matches the conversation's light or dark background, falling back to your Firefox preference. Collection starts only when you ask it to.

**Local processing.** No Slack API app, token, exporter account, or remote service is required. Your exports and the latest checkpoint stay on your device. The extension does not send messages to its developer, GitHub, or an LLM. Downloaded files are yours to use or share separately.

**Site access.** Access is limited to app.slack.com so the panel can follow channels, return after a reload, and read the messages you choose to export. Open it once using the Firefox extension button.

**Limits.** Requires Firefox desktop 140+ and access to Slack in your browser. Keep the source tab open on the same channel while collecting; other tabs can be used. Changes to Slack or suspension of its tab can interrupt collection. Incomplete or unverified replies are labeled in the export. Attachment files are not downloaded. Private browsing and Android are not supported in this release.

This is an independent extension, not affiliated with or endorsed by Slack or Salesforce.

## Links

- Homepage: https://github.com/oyogi/slack-thread-exporter
- Support: https://github.com/oyogi/slack-thread-exporter/issues
- Privacy policy for the AMO field — use the English section of the bundled PRIVACY.md for this version.
- License: MIT

## Screenshot captions

1. Choose the message count, starting point, and loading interval. Invented demonstration conversation.
2. Track collection and save a partial or finished export inside Slack. Invented demonstration conversation.


## Version notes — 1.6.2

Collection defaults to ordinary threads in every supported channel. Choose a question or review layout for a particular channel under Collection options. The panel follows the light or dark appearance of the conversation. Look for the speech bubble with a download arrow in the Firefox toolbar. Opening New collection keeps your current result available. Partial filenames end in `-partial.json`. Use the − and + buttons to adjust the count. After downloading the JSON, choose Show in folder to locate it.
