# Listing assets

The listing icon is an original multicolor channel mark with a download arrow, not the official Slack logo. `extension/icons/icon.svg` is the runtime source; the PNG variants here are for the AMO listing (32, 64 and 128 pixels).

The two current 1280 × 800 screenshots use the real 1.5.3 panel and invented messages in a local Chromium fixture with mocked extension transport. They are not native Firefox or authenticated Slack screenshots.

- `01-controls-en.png`: English light theme, message slider and exact count, position, structure, and delay.
- `02-partial-pt-BR.png`: Brazilian Portuguese dark theme, live collection progress and partial download.

Generated screenshots are included in the AMO kit rather than tracked in Git. To regenerate them:

```bash
python3 -m pip install playwright
python3 -m playwright install chromium
python3 scripts/capture-listing.py
python3 scripts/package.py
```

Set `CHROMIUM_PATH` to use an existing Chromium executable. The capture script blocks network requests, uses only invented messages, and never modifies production UI styling. It requires no Slack login. Do not replace the screenshots with real workspace data. Upload `icon-64.png` and both screenshots with the captions in the listing drafts.
