# AI Usage Meter

A small Windows tray app that shows how much of your Claude and ChatGPT budget you have used, as a ring and a 14-day chart, and warns you with a notification before you run out.

![App icon](ai-usage-desktop/build/icon.png)

## What it tracks

| Source | How it is measured | Window |
| --- | --- | --- |
| Claude Code | Tokens read from Claude Code's local logs (`~/.claude/projects/**/*.jsonl`) | Rolling, default 5 hours |
| Anthropic API | Spend from the Anthropic Admin API cost report (needs an `sk-ant-admin…` key) | Calendar month |
| OpenAI API | Spend from the OpenAI organization costs API (needs an admin key) | Calendar month |
| Claude.ai chats | Messages you log with a +1 button or the tray menu | Rolling, default 5 hours |
| ChatGPT chats | Messages you log with a +1 button or the tray menu | Rolling, default 3 hours |

Claude.ai and ChatGPT do not offer an API for consumer chat limits, so those two are counted by hand. Every budget is yours to set: providers do not publish exact caps, and the starting values are placeholders.

## Features

- Tray icon with a coloured ring showing the highest percentage; right-click for each source, quick logging, refresh and quit
- Windows notifications at 75% and 90% (both adjustable), once per crossing
- Pin the window on top of other windows; closing it hides it to the tray
- Starts with Windows, hidden in the tray (untick **Start with Windows** in the tray menu to stop this)
- Light and dark themes in a warm ivory, charcoal and clay palette

## Install

1. Download `AI Usage Meter Setup x.y.z.exe` from the [Releases](../../releases) page.
2. Run it. The installer is not code-signed, so Windows SmartScreen will warn you: choose **More info**, then **Run anyway**.
3. Open **Budgets, alerts and API keys** in the app and set your limits. Add admin API keys there if you want API spend tracked.

## Privacy

- Settings, API keys and your message log are stored only on your computer, in `%USERPROFILE%\.ai-usage-widget\`.
- The app can read only that folder and Claude Code's log folder.
- It makes network requests only to `api.anthropic.com` and `api.openai.com`, and only when you have added a key. Fonts load from Google Fonts.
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
ai-usage-desktop/   Electron app (main.js, preload.js, index.html, build/icon.png)
ai-usage/           The same meter as a single web page for Claude artifacts
```

## Contributing

Issues and pull requests are welcome. Ideas: macOS and Linux builds, more providers, a usage export.

## Disclaimer

This is an independent project. It is not affiliated with, endorsed by or sponsored by Anthropic or OpenAI. Claude, ChatGPT and other names are trademarks of their owners and are used only to describe what the app measures.

## License

[MIT](LICENSE)
