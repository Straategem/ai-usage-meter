# AI Usage Meter

A small Windows tray app that shows how much of your Claude and ChatGPT plan limits you have used, on a desktop widget and in a full window with a 14-day chart, and warns you with a notification before you run out.

![App icon](ai-usage-desktop/build/icon.png)

## What it tracks

| Source | How it is measured | Window |
| --- | --- | --- |
| Claude plan limits (Pro, Max) | Your real 5-hour and weekly percentages, usage by product, and usage credits, asked from [Claude Code](https://code.claude.com/docs/en/setup) on your computer | As set by your plan |
| ChatGPT plan limits | Your real percentages, asked from [Codex](https://developers.openai.com/codex/cli) on your computer | As set by your plan |
| Claude Code tokens | Tokens read from Claude Code's local logs (`~/.claude/projects/**/*.jsonl`) | Rolling, default 5 hours |
| Anthropic API | Spend from the Anthropic Admin API cost report (needs an `sk-ant-admin…` key) | Calendar month |
| OpenAI API | Spend from the OpenAI organization costs API (needs an admin key) | Calendar month |

Limits are read every minute, and again when the computer wakes. Reading them uses none of your allowance.

Both sources can change with an update: Claude Code calls its usage request experimental, and Codex's is described in its app-server docs. If one stops working, the meter says so instead of showing old numbers.

Bonus credits, promotions and limit resets on Claude's usage page are not available to other apps, so they are not shown. Token counts leave out cached re-reads. Apart from the plan limits, every budget is yours to set, and the starting values are placeholders.

## Features

- Desktop widget that sits behind your other windows; drag it anywhere, and it stays put. Untick **Desktop widget** in the tray menu to hide it
- Tray icon with a coloured ring showing the highest percentage; right-click for each source, refresh and quit
- Windows notifications at 75% and 90% (both adjustable), once per crossing
- Pin the window on top of other windows; closing it hides it to the tray
- Starts with Windows, hidden in the tray (untick **Start with Windows** in the tray menu to stop this)
- Light and dark themes in a warm ivory, charcoal and clay palette

## Install

1. Download `AI Usage Meter Setup x.y.z.exe` from the [Releases](../../releases) page.
2. Run it. The installer is not code-signed, so Windows SmartScreen will warn you: choose **More info**, then **Run anyway**.
3. Open the full meter and expand **Accounts**. For each service, choose **Get** if its tool is missing, then **Sign in** and use your own Claude or ChatGPT account. You only need the ones you use.
4. Optionally, open **Budgets, alerts and API keys** in the app and set your limits. Add admin API keys there if you want API spend tracked.

## Privacy

- Settings and API keys are stored only on your computer, in `%USERPROFILE%\.ai-usage-widget\`.
- The app can read only that folder and Claude Code's log folder.
- For plan limits it runs your installed `claude` and `codex` programs, which handle their own sign-in. The app never reads your passwords or tokens.
- It makes network requests itself only to `api.anthropic.com` and `api.openai.com`, and only when you have added a key. Fonts load from Google Fonts.
- There is no telemetry.

## Build from source

Requires [Node.js](https://nodejs.org/) 20 or later.

```powershell
cd ai-usage-desktop
npm install
npm start          # run the app
npm run dist       # build the Windows installer into dist\
```

`node make-icon.mjs` redraws `build/icon.png`.

## Project layout

```
ai-usage-desktop/   Electron app (main.js, preload.js, limits.js, desktop-pin.js, index.html, widget.html, build/)
ai-usage/           The same meter as a single web page for Claude artifacts
```

## Contributing

Issues and pull requests are welcome. Ideas: macOS and Linux builds, more providers, a usage export.

## Disclaimer

This is an independent project. It is not affiliated with, endorsed by or sponsored by Anthropic or OpenAI. Claude, ChatGPT and other names are trademarks of their owners and are used only to describe what the app measures.

## License

[MIT](LICENSE)
