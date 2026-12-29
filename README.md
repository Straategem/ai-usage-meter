# Wedgetail AI

**See how much of your AI limits you have left, without giving anyone your data.**

A small Windows app that shows your Claude, ChatGPT, Gemini, Copilot and Grok usage in one see-through window on your desktop, and warns you before you run out.

- **Private by design.** Nothing about you or your use is collected. No account, no analytics, no ads, no server of ours.
- **Open source.** Every line is here to read, under the [MIT licence](LICENSE).
- **Open to suggestions.** [Tell us what would make it better](../../issues/new/choose), or send a change yourself.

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
- These tools change often. If a reading stops working, the app says so instead of showing old numbers, and a [daily check](#keeping-up-with-the-tools) looks for changes.

## Features

- One window with a tab for each app, sized to fit so there is nothing to scroll
- Sits behind your other windows on the desktop; click it or the tray icon to bring it forward, or pin it on top
- Add or remove apps at any time with the **+** tab
- Bars that go from green to yellow to red as you use more, with a marker for how far through the period you are
- Shows which Claude Code sessions are working on this computer, with their model, effort level and tokens. Claude's bars pulse gently while one is working and stay still when none is
- A 14-day chart of Claude Code tokens; hover over a day for the split by model, sessions and busiest hour
- Real-world cost: what your Claude Code use would have cost at Anthropic's published API prices, for today, 7 days and 14 days. It is an estimate in US dollars, not a bill
- Updates itself from this project's releases (can be turned off in Settings)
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

## Privacy and security

**What is collected: nothing.** There is no telemetry, no crash reporting and nowhere for your data to be sent.

**What stays on your computer**

- Settings are kept in `%USERPROFILE%\.ai-usage-widget\`.
- API keys, if you add any, are encrypted by Windows for your user account. The window can save or remove a key but never read one back.
- Claude Code's logs hold your conversations. One small file, [usage.js](ai-usage-desktop/usage.js), opens them, and only token counts, model names, effort levels and times leave it. Session names come from Claude Code's list of open sessions.

**What the app connects to**

| Where | Why | When |
| --- | --- | --- |
| GitHub | To look for a new version | Every 6 hours, unless you turn updates off |
| `api.anthropic.com`, `api.openai.com`, `openrouter.ai` | To read your spend | Only if you add a key for that service |

Plan limits are read by running each AI company's own tool. Those tools handle their own sign-in and make their own connections under their makers' terms. Wedgetail never reads your passwords or sign-in tokens. As with any website, GitHub can see your IP address when the app looks for an update.

**How it is locked down:** the window is sandboxed and cannot use the network at all; it can only ask for a short list of named things; links open only on known sites; and updates are checked against the release's published fingerprint before they are installed. The installer is not code-signed yet.

Found a weakness? See [SECURITY.md](SECURITY.md).

## Keeping up with the tools

- **Every day on GitHub**, [a check](.github/workflows/check-tools.yml) installs the newest Claude Code, Codex, Copilot CLI, Grok Build and Antigravity CLI and asks each one for its limits. It also compares the app's price table with Anthropic's price page. If something no longer answers as expected, it opens an issue. Nobody is signed in there, so it cannot check real numbers.
- **On your computer**, the app refuses numbers that cannot be right, and tells you if an app that used to work has not been read for an hour.

## Build from source

Requires [Node.js](https://nodejs.org/) 20 or later.

```powershell
cd ai-usage-desktop
npm install
npm start          # run the app
npm test           # check the readers against sample answers
npm run check      # check the AI tools installed on this computer
npm run dist       # build the Windows installer into dist\
```

To release a version, attach the `Setup` file, its `.blockmap` and `latest.yml` from `dist\` to the GitHub release. Installed apps find the update through `latest.yml`.

## Project layout

```
ai-usage-desktop/   Electron app
  main.js           window, tray, notifications, start with Windows
  limits.js         reads each app's limits
  usage.js          counts tokens in Claude Code's logs
  prices.js         API prices for the cost estimate
  keys.js           encrypted API keys and the requests that use them
  updater.js        updates from GitHub releases
  checks/           sample answers and the daily check
  app.js, app.css   the page: tabs, add/remove, settings
  logos.js          company logos
  glass.js, glass.css, desktop-pin.js   frosted glass and staying behind other windows
ai-usage/           An earlier version as a single web page for Claude artifacts
```

## Suggestions and contributions

Ideas, bug reports and code are all welcome, and you don't need to be a programmer. [Open an issue](../../issues/new/choose) or read [CONTRIBUTING.md](CONTRIBUTING.md). Good places to start: macOS and Linux builds, more AI apps, a usage export.

## Disclaimer

This is an independent project. It is not affiliated with, endorsed by or sponsored by Anthropic, OpenAI, Google, GitHub, xAI, OpenRouter or anyone else named here. Product names and logos are trademarks of their owners and are used only to identify the services. Logo files come from [Lobe Icons](https://github.com/lobehub/lobe-icons) (MIT License). The DM Sans and Outfit fonts are included under the SIL Open Font License.

## Who made this

Made with love by [Straategem](https://straategem.com). Website: [WedgetailAI.app](https://wedgetailai.app).

## License

[MIT](LICENSE)
