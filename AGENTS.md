# AGENTS.md

A Firefox extension, in plain JavaScript without a compilation step, that exports Slack
threads to JSON on the device. [DEVELOPMENT.md](DEVELOPMENT.md) has the architecture, the
JSON contract and the recovery rules: read the section that a change touches.

## Commands

| Command | When |
| --- | --- |
| `npm ci` | Set up, with Node.js 22+ |
| `npm test` and `npm run lint` | Every change |
| `npm run test:ui` | Panel changes, after `npx playwright install firefox` |
| `npm run test:spa` | Channel navigation changes, after `npx playwright install chromium` |
| `npm run test:entry` | Toolbar, storage or download changes, with desktop Firefox installed |
| `npm run build` | Package changes, with Python 3.9+ |

Browser tests skip when no browser is found, so read the summary before you call them
passed.

## Rules

- No network requests, telemetry, remote code or new permissions.
- Read only what Slack renders: no API calls, tokens, cookies or hidden state.
- Loading the panel never starts a collection.
- Treat text from Slack as data. Keep it, and its timestamps, exactly as captured.
- Never hide an incomplete result: keep the warnings and the completeness of each thread.
- JSON field names do not change with the interface language.
- Use invented messages and names, never real Slack content, exports or HTML.
- Interface text goes in both languages of `extension/_locales`.
- The panel works with the keyboard and in light and dark themes.
- `README.md` and `README.en.md` say the same.
- Commits follow [Conventional Commits](https://www.conventionalcommits.org). Changes that
  users notice go into [CHANGELOG.md](CHANGELOG.md).
