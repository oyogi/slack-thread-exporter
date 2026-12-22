# Contributing

Bug reports, ideas and pull requests are welcome, in English or Portuguese.

1. Set up the project as described in [DEVELOPMENT.md](DEVELOPMENT.md).
2. Create a branch from `main` and keep the change focused.
3. Run `npm test` and `npm run lint`. If the panel changed, also run `npm run test:ui`.
4. Update [CHANGELOG.md](CHANGELOG.md) if users will notice the change.
5. Open a pull request and say what you tested.

## Rules

- Use invented messages and names. Never commit or post real Slack messages, exports,
  tokens or page HTML.
- Everything stays on the device: no telemetry, remote code or new permissions.
- Write interface text in English and Brazilian Portuguese, in `extension/_locales`.
- Keep the panel usable with the keyboard and in both light and dark themes.
- Use [Conventional Commits](https://www.conventionalcommits.org), such as `fix(collector): …`.
