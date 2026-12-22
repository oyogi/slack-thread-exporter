# Accessibility

Everything in the export panel should work with a keyboard, a small window or a screen reader.

## What to expect

- All controls work with the keyboard: arrow keys change options and sliders, **Esc**
  minimizes the panel. The focus is visible and returns to where it was.
- Progress and errors are announced to screen readers.
- Buttons are at least 44 pixels tall, and the panel fits windows as narrow as 320 pixels.
- It follows the light or dark theme and the reduced motion setting.

This applies to Firefox Desktop 140 or later. See the [tests](VALIDATION.md#one-panel-interface).

## Known limits

- What screen readers actually say has not been verified yet.
- Slack's own interface is outside the control of this extension.

## Report a barrier

[Open an issue](https://github.com/oyogi/slack-thread-exporter/issues/new/choose), in English
or Portuguese, and say what you were trying to do. If you use assistive technology, tell us which.
