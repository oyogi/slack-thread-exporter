# Listing assets

The icon pairs a plum speech bubble with three message lines and a green download arrow. Firefox loads `extension/icons/icon.svg` for the toolbar and panel. The 32, 64 and 128 pixel PNGs use the same artwork for the listing.

Generate both 1280 × 800 screenshots for the submitted version. The script renders the production panel with invented messages in Playwright Firefox and mocks extension transport.

- `01-controls-en.png`: English light theme, message slider and exact count, position, structure, and delay.
- `02-partial-pt-BR.png`: Brazilian Portuguese dark theme, live collection progress and partial download.

The AMO kit includes the two full-page captures. The two READMEs use separate images in `docs/` to show settings and progress in light and dark themes in each language. The source ZIP includes all eight panel images. To regenerate both sets, run the following commands.

```bash
python3 -m pip install playwright
python3 -m playwright install firefox
python3 scripts/capture-listing.py
python3 scripts/capture-listing.py --readme
python3 scripts/package.py
```

Set `CHROMIUM_PATH` to use an existing Chromium executable. The capture script blocks network requests, uses only invented messages, and never modifies production UI styling. It requires no Slack login. Do not replace the screenshots with real workspace data. Upload `icon-64.png` and both screenshots with the captions in the listing drafts.
