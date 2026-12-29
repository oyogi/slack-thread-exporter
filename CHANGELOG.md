# Changelog

## 1.6.3

- Exclude empty Slack system notices such as channel joins from the parent count. Preserve posts with message text, attachments or thread controls.
- Keep keyboard input in the export panel from reaching Slack's message composer.

## 1.6.2

- Keep unresolved settings warnings visible when starting or clearing a collection. A refused replacement also retains the previous save error.
- Wait when a message's timestamp link and channel ID disagree. If a conflict appears during collection, keep verified messages and report the interruption.
- Keep the export source URL limited to the workspace and channel. Message text and permalinks are unchanged.
- Keep the saved result until the replacement writes its first parent. Recover the prior result after empty, stopped or interrupted replacements. A stale panel must review a newer result before replacing it.
- Confirm download completion, preserve the export when Firefox interrupts a download, and offer **Show in folder** only after confirmation. The shortcut is scoped to one tab and its last completed download.
- Add single-message adjustments to the slider, supporting keyboard and touch. Keep the original numeric input and range.

## 1.6.1

- Keep completed and partial results compact. **New collection** opens settings without replacing the current result.
- Count a parent toward the progress bar after its replies have been processed. A live JSON snapshot can already include that parent.
- Distinguish complete and partial results in the toolbar, minimized panel and download name. Preserve readable channel names when they contain accents.
- Check Slack timestamp links when channel IDs are missing, ignore quoted links and reset author inference after skipped rows.
- Wait for visible reply placeholders to settle. Keep a partial result when loading stalls and handle empty channels sooner.
- Keep the stop and download actions accessible on short displays and limit background work when the panel is minimized.

## 1.6.0

- Default to ordinary threads in every workspace. A question or review layout chosen under Collection options is remembered locally for that channel.
- Remove built-in channel IDs, distinguish real conversation routes from Slack navigation views, and avoid attributing a parent to a skipped row's author.
- Group advanced settings together and underline the selected starting point.
- Match the visible conversation’s light or dark background. Use a plum header, green export buttons and a speech bubble with a download arrow in the toolbar.
- Treat counts such as “1 mil respostas” and “1 thousand replies” as unknown until an exact count is available.
- Keep links quoted in messages and attachments separate from the message permalink.
- Keep the focused control and its outline visible in short windows.
- Load the packaged SVG in the Firefox panel tests.

## 1.5.3

- Add a synchronized message-count slider and numeric input, with keyboard support and saved preferences.
- Compact the panel and remove redundant help text while retaining progress, warnings, and partial exports.

## 1.5.2

- Detect Slack channel switches made with `history.pushState()` without reopening the add-on or reloading the tab.
- Verify the live channel URL when starting a run, even if Firefox retains an older content-script sender URL.
- Disable collection while the new channel is still displaying the previous channel's rows or loading placeholders, preventing wrong-channel exports.
- Redesign the add-on icon as an original multicolor channel mark with a download arrow, with SVG source and clear raster sizes.
- Add regression tests for route notifications, stale document identifiers, and a browser simulation that exports from both channel types without reloading.

## 1.5.1

- Wait for pending channel messages before fixing the starting point or choosing the next parent; a bounded timeout keeps captured data and reports incomplete loading instead of silently skipping messages.
- Preserve the latest complete message after an edit, including shortened text, and keep full text when a later observation is only a preview.
- Avoid clicking text controls that are already expanded and retain verified replies if a later row fails the thread identity check.
- Cancel pending collection startup without subsequent Slack scrolling or clicks.
- Save only changed preference fields through a serialized background merge, so an older tab cannot overwrite another tab's settings when opened or minimized.
- Preserve focus and panel visibility when saved preferences arrive after the user starts interacting.
- Keep an accepted download alive if its optional status lookup fails, and keep the panel accessible when activation preferences cannot be saved.
- Add regression coverage and native Firefox checks with invented data. The add-on ID, permissions, 500 ms default, and in-page interface are unchanged.

## 1.5.0

- Kept collection, live progress, partial downloads, stopping, recovery, and clearing saved results in one Slack panel; removed the separate progress page.
- Replaced short selects with keyboard-accessible sliding radio groups and a loading-interval slider, defaulting to 500 ms. Remembered collection preferences locally.
- Made the panel follow channel changes, reattach after Slack replaces its host, and return after reload without automatically starting collection or taking focus.
- Restricted persistent site access to app.slack.com and disabled private browsing so local checkpoints cannot retain private-session messages.
- Changed the add-on ID to slack-thread-exporter@oyogi and prepared desktop Firefox publication, bilingual listing text, privacy information, reviewer notes, and a new icon.
- Added reproducible Firefox, source, and AMO submission packages with stable archive metadata and SHA-256 checksums.

## 1.4.0

- Shortened the Portuguese and English READMEs and moved technical reference material into DEVELOPMENT.md.
- Refined the edge-aligned panel and progress page with automatic light/dark themes, a fixed panel header, readable contrast, and reduced-motion support.
- Added live collection details and immediate, keyboard-friendly feedback for downloads, opening progress, and clearing saved results.
- Coalesced progress events before snapshot creation, serialized checkpoint saves, and retained a final flush before collection finishes.
- Reused lightweight monitor counts, paused polling in hidden or completed views, and protected against stale responses after Stop, Clear, or newer storage updates.
- Expanded checkpoint, monitor, keyboard, theme, and native Firefox entry tests using invented data only.

## 1.3.0

- Added automatic Brazilian Portuguese and English interface localization based on Firefox's language, without translating Slack message contents or changing JSON field names.
- Anchored the compact panel to the top and right edges of the page while retaining large keyboard- and touch-friendly controls.
- Standardized downloads on JSON, preserving original parent/reply data and question/review grouping with one download action.
- Retained background-tab collection, stop with partial results, the progress page, and recovery of the latest local checkpoint.
- Added a Portuguese main README, an English README, and the MIT license with copyright 2026 Yogi.
- Standardized the local history's commit messages using Conventional Commits. The first three commits keep their original file trees but have new commit IDs; existing remote histories are not rewritten automatically.

## 1.2.0

- Added a separate progress tab while collection continues in the original Slack tab, preserving both latest-message and current-position selection.
- Added local checkpoints for the latest export, recovery after the Slack tab reloads or closes, partial downloads during collection, and an explicit Clear saved export action.
- Added progress access through the toolbar from other websites and Stop through the progress page.
- Kept collection based on the Slack interface; no authorized Slack app, API token, host access, external service or server is needed.
- Added checks for run ownership, stale actions, ordered checkpoint delivery, interrupted runs, and storage failures.
- Preserved the collector, parser, question/review mapping, and Markdown/JSON formatting.
- Added background lifecycle tests and expanded the real Firefox toolbar test to cover inactive-tab collection, saved-result recovery, and partial downloads.

## 1.1.0

- Reduced panel margins, decoration, and color variation; kept large keyboard- and touch-friendly controls.
- Replaced count presets with one numeric field.
- Removed the format selector from recognized channels; retained a fallback on other channels.
- Kept latest messages as the default and current position as the alternate starting point.
- Retained thread collection, Stop with partial results, and local Markdown/JSON downloads.
- Improved keyboard focus, minimizing, progress states, and responsive layout.
- Added regression tests for the compact controls and a test of the real Firefox extension entry point using invented Slack content.
- Added a Git ignore list and reviewed-source packaging to keep generated exports, snapshots, browser profiles, credentials, and build artifacts out of version control.
- Preserved the original 1.0.0 source as the first local Git commit.

## 1.0.0

Original local Firefox exporter with thread collection, question/review mappings, and Markdown/JSON output.
