# Accessibility

Everything in the export panel should work with a keyboard, a small window or a screen reader.

## What to expect

- All controls work with the keyboard. Arrow keys change options and sliders. **Esc**
  minimizes the panel. The focus is visible and returns to where it was.
- Progress and errors are announced to screen readers.
- Buttons are at least 44 pixels tall, and the panel fits windows as narrow as 320 pixels.
- The panel follows the light or dark message background when available and falls back to Firefox's color preference. A fixed underline marks the selected option even in forced-colors mode.
- During collection, separate labeled controls let you stop and keep a partial result or download a snapshot while collection continues.

- The reply-limit hint is associated with both count inputs. Labeled buttons beside the slider adjust the count by one, with 44 px touch targets and a disabled state at the limits. The progress bar describes processed conversations, and the total shows what can already be downloaded.
- Completed and partial results use text and distinct symbols. **New collection** exposes its expanded state and moves focus to the count field. Collapsing the form preserves the saved download.

This applies to Firefox Desktop 140 or later. See the [tests](VALIDATION.md).

## Known limits

- What screen readers actually say has not been verified yet.
- Slack's own interface is outside the control of this extension.

## Report a barrier

[Open an issue](https://github.com/oyogi/slack-thread-exporter/issues/new/choose), in English
or Portuguese, and say what you were trying to do. If you use assistive technology, tell us which.
