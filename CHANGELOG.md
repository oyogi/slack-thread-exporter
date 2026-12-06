# Changelog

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
