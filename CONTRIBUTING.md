# Contributing

Thank you for helping. Ideas count as much as code.

**Suggest something or report a problem:** [open an issue](../../issues/new/choose). Please leave out API keys and anything private from screenshots.

**Change the code**

1. Fork the project and make a branch.
2. In `ai-usage-desktop`, run `npm install`, then `npm start` to try the app.
3. Run `npm test` and `npm run check`.
4. Open a pull request that says what changes for the person using the app.

**Privacy rules every change must keep**

- No telemetry, analytics or crash reporting.
- No new connection without a clear need, a line in the README's table, and a way to avoid it.
- Never read, store or send anyone's sign-in tokens. Ask the maker's own tool instead. The one exception is `gapi.js`, which borrows a temporary Google token and never saves it.
- Conversation text never leaves `usage.js`.
