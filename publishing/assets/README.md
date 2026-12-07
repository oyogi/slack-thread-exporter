# Listing assets

`icon-32.png`, `icon-64.png`, and `icon-128.png` are the production icon at listing-friendly sizes. Runtime sizes from 16 to 128 pixels are in `extension/icons/`. The icon represents parent/reply conversations and export with a white pictogram on teal. It does not reproduce Slack's logo.

The artwork was created for this project using the built-in image generation tool, then resized and stripped of metadata with ImageMagick. No runtime image processing or external image request is used by the extension. These committed assets are distributed under the project's MIT license.

Final generation prompt:

> Create one finished flat app icon. Full-bleed opaque square background, one solid uniform teal color #0F766E from edge to edge. No rounded outer tile, no border, no transparent regions at all. Center a crisp flat white pictogram: two overlapping speech bubbles, the front bubble containing three dots, and a small downward export arrow connected below. Strong simple vector-like geometry and thick strokes for visibility at 16px. No text, no letters, no Slack trademark/logo, no gradients, no shading, no shadow, no texture, no noise, no glow. All white shapes solid white; all remaining pixels opaque solid teal. Square 1:1 composition. Browser extension icon; no mockup.

Screenshots in this folder show the real extension interface over invented test conversations. No real Slack messages, names, workspace HTML, browser profile, or credentials are included. Captions in the listing drafts explicitly identify the demonstration data.

- `01-controls-en.png`: message count, starting-point segments, and the 500 ms default, in native English Firefox.
- `02-partial-pt-BR.png`: live progress and partial download, in native Brazilian Portuguese Firefox.

Both captures are 1280 × 800 pixels. The background is a minimal synthetic test page, not a screenshot of an authenticated workspace. Use `icon-64.png` for the listing icon; other sizes are supplied for the uploader's supported variants.
