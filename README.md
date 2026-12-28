# Wedgetail AI usage tracker

A small Windows app that shows how much of your Claude, ChatGPT, Gemini, Copilot and Grok limits you have used, in one see-through window on your desktop with a tab for each app. It warns you before you run out. (Called AI Usage Meter up to version 1.4.)

<img src="ai-usage-desktop/build/icon.png" width="128" alt="Wedgetail icon: a feather running from green to red">

## What it tracks

Add only the apps you use. Plan limits are read through each maker's own command-line tool on your computer, which handles its own sign-in.

| App | What you see | Read through | Checked |
| --- | --- | --- | --- |
| Claude | 5-hour and weekly limits, use by product, usage credits, and Claude Code tokens for 14 days | [Claude Code](https://code.claude.com/docs/en/setup) | Every minute |
| ChatGPT | Your Codex allowance (see below) | [Codex](https://developers.openai.com/codex/cli) | Every minute |
| Gemini | Google AI plan limits | [Antigravity CLI](https://antigravity.google/docs/cli/install) | When you open its tab or press refresh |
| Copilot | GitHub Copilot allowance | [Copilot CLI](https://docs.github.com/en/copilot/how-tos/copilot-cli/set-up-copilot-cli/install-copilot-cli) | Every 5 minutes |
| Grok | Weekly or monthly limit | [Grok Build](https://docs.grok.com/build/overview) | Every 10 minutes |
| OpenRouter | This month's spend and key limit | An API key | Every 5 minutes |
| Claude API, OpenAI API | This month's spend against a budget you set | An admin key | Every 5 minutes |

Good to know:

- **ChatGPT:** OpenAI only reports the Codex allowance to other apps. Its help pages say [Plus, Pro and Business share one allowance across ChatGPT and Codex](https://help.openai.com/en/articles/20001625-understanding-chatgpt-and-codex-shared-usage-limits). Free and Go are not mentioned, so ordinary chats on those plans may not show up.
- **Gemini and Grok** were built from published formats and tested with sample data, not yet with a live account. Please open an issue if yours looks wrong.
- **Gemini** is never read in the background, because Google has not clearly said that is allowed.
- **Not possible yet:** Cursor's individual plans have no documented way for other apps to read usage. Bonus credits, promotions and limit resets on Claude's usage page are not available to other apps either.
- These tools can change with an update. If a reading stops working, the app says so instead of showing old numbers.

## Features

- One window with a tab for each app, sized to fit so there is nothing to scroll
- Sits behind your other windows on the desktop; click it or the tray icon to bring it forward, or pin it on top
- Add or remove apps at any time with the **+** tab
- Bars that go from green to yellow to red as you use more, with a marker for how far through the period you are
- Windows notifications at 75% and 90% (both adjustable), once per crossing
- Tray icon with a coloured ring showing the highest percentage
- Light or dark colours, or match Windows
- Starts with Windows (untick **Start with Windows** in the tray menu to stop this)
- Frosted glass (the blur needs Windows 11 with **Transparency effects** on)

## Install

1. Download the `Setup` file from the [Releases](../../releases) page.
2. Run it. The installer is not code-signed, so Windows SmartScreen will warn you: choose **More info**, then **Run anyway**.
3. Apps whose tools you already have appear by themselves. Press **+** to add more. If a tool is missing or signed out, the app's tab has a button to get it or sign in with your own account.

To remove an app, press **+**, then **Remove**. This also deletes any key you saved for it here. Your account isn't touched.

## Privacy

- Settings and API keys are stored only on your computer, in `%USERPROFILE%\.ai-usage-widget\`.
- The app can read only that folder and Claude Code's log folder.
- For plan limits it runs the tools listed above, which handle their own sign-in. The app never reads your passwords or tokens.
- It makes network requests itself only to `api.anthropic.com`, `api.openai.com` and `openrouter.ai`, and only when you have added a key. Fonts load from Google Fonts.
- There is no telemetry.

## Build from source

Requires [Node.js](https://nodejs.org/) 20 or later.

```powershell
cd ai-usage-desktop
npm install
npm start          # run the app
npm run dist       # build the Windows installer into dist\
```

## Project layout

```
ai-usage-desktop/   Electron app
  main.js           window, tray, notifications, start with Windows
  limits.js         reads each app's limits
  app.js, app.css   the page: tabs, add/remove, settings
  logos.js          company logos
  glass.js, glass.css, desktop-pin.js   frosted glass and staying behind other windows
ai-usage/           An earlier version as a single web page for Claude artifacts
```

## Contributing

Issues and pull requests are welcome. Ideas: macOS and Linux builds, more providers, a usage export.

## Disclaimer

This is an independent project. It is not affiliated with, endorsed by or sponsored by Anthropic, OpenAI, Google, GitHub, xAI, OpenRouter or anyone else named here. Product names and logos are trademarks of their owners and are used only to identify the services. Logo files come from [Lobe Icons](https://github.com/lobehub/lobe-icons) (MIT License).

## License

[MIT](LICENSE)
