# Wedgetail AI (beta)

**See how much of your AI limits you have left, without giving anyone your data.**

A small desktop app that shows your Claude, ChatGPT, Gemini, Copilot and Grok usage in one see-through window, and warns you before you run out.

| Windows 10 and 11 | Mac | Linux | iPhone and iPad |
| --- | --- | --- | --- |
| [Ready now](../../releases/latest) | Coming soon | Coming soon | Coming soon |

- **Privacy first.** No data is collected about you. It is a standalone app that runs on your own computer, with no Wedgetail account, no analytics, no ads and no server of ours.
- **Open source.** Every line is here to read, under the [MIT licence](LICENSE).
- **Open to suggestions.** [Tell us what would make it better](../../issues/new/choose), or send a change yourself.

<img src="ai-usage-desktop/build/icon.png" width="128" alt="Wedgetail icon: an eagle's eye with a ring of colours from green to red">

> **This is a beta.** Claude is the best tested. ChatGPT (through Codex) and GitHub Copilot have only had brief checks with a real account. Gemini, Grok, OpenRouter, the API spend readers and the Gemini API counts have not been tested with a real account. If something looks wrong, [please tell us](../../issues/new/choose).

## Screenshots

| Light | Dark | Warns you early |
| :---: | :---: | :---: |
| <img src="docs/screens/claude-light.png" width="260" alt="The Claude tab in light colours: a dial at 58 percent marked On track, three limits, running sessions, estimated cost and 14 days of tokens"> | <img src="docs/screens/claude-dark.png" width="260" alt="The same Claude tab in dark colours"> | <img src="docs/screens/chatgpt-pace.png" width="260" alt="The ChatGPT tab marked Using it quickly, saying when the 5-hour limit will run out"> |

| Pick the apps you use | Settings |
| :---: | :---: |
| <img src="docs/screens/apps.png" width="260" alt="The add or remove apps screen, listing the AI services that can be tracked"> | <img src="docs/screens/settings.png" width="260" alt="The settings screen: colours, warning levels, start with Windows and updates"> |

The figures shown are made up.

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
| Gemini API | Requests and tokens for each model, for 14 days. No amounts of money (see below) | [Google Cloud CLI](https://cloud.google.com/sdk/docs/install) | Every 10 minutes |

Good to know:

- **ChatGPT:** OpenAI only reports the Codex allowance to other apps. Its help pages say [Plus, Pro and Business share one allowance across ChatGPT and Codex](https://help.openai.com/en/articles/20001625-understanding-chatgpt-and-codex-shared-usage-limits). Free and Go are not mentioned, so ordinary chats on those plans may not show up.
- **Gemini and Grok** were built from published formats and tested with sample data, not yet with a live account. Please open an issue if yours looks wrong.
- **Gemini** is never read in the background, because Google has not clearly said that is allowed.
- **Gemini API:** Google has no way for other apps to read your spend or remaining credit, so this tab shows counts only. They come from Google Cloud Monitoring and run a few minutes late. Your project needs its Cloud Monitoring API turned on.
- **Not possible yet:** Cursor's individual plans have no documented way for other apps to read usage. Bonus credits, promotions and limit resets on Claude's usage page are not available to other apps either.
- These tools change often. If a reading stops working, the app says so instead of showing old numbers, and a [daily check](#keeping-up-with-the-tools) looks for changes.

## Features

- One window with a tab for each app, sized to fit so there is nothing to scroll
- Sits behind your other windows on the desktop; click it or the tray icon to bring it forward, or pin it on top
- Drag it by the bar at the top, to any screen. If it gets lost, the tray menu has **Move to the top right corner**
- Add or remove apps at any time with the **+** tab
- Bars that go from green to yellow to red as you use more, with a marker for how far through the period you are
- Says when a limit will run out if you keep going at the same pace, and tells you when a used-up limit is back
- Shows which Claude Code sessions are working on this computer, with their model, effort level and tokens. Claude's bars pulse gently while one is working and stay still when none is
- A 14-day chart of Claude Code tokens; hover over a day for the split by model, sessions and busiest hour
- A 14-day chart of the fullest limit each day for ChatGPT, Gemini, Copilot and Grok, built up while the app runs
- Real-world cost: what your Claude Code use would have cost at Anthropic's published API prices, for today, 7 days and 14 days. It is an estimate in US dollars, not a bill
- Updates itself from this project's releases (can be turned off in Settings)
- Windows notifications at 75% and 90% (both adjustable), once per crossing
- Tray icon with a coloured ring showing the highest percentage
- Light or dark colours, or match Windows
- Starts with Windows (can be turned off in Settings)
- Keyboard: **Ctrl+1** to **Ctrl+9** for the tabs, arrow keys to move between them, **F5** to refresh, **Ctrl+,** for Settings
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
- `history.json` in the same folder holds one number for each app and day: the highest percentage reached. It goes back two months, and removing an app deletes its numbers.
- API keys, if you add any, are encrypted by Windows for your user account. The window can save or remove a key but never read one back.
- Claude Code's logs hold your conversations. One small file, [usage.js](ai-usage-desktop/usage.js), opens them, and only token counts, model names, effort levels and times leave it. Session names come from Claude Code's list of open sessions.

**What the app connects to**

| Where | Why | When |
| --- | --- | --- |
| GitHub | To look for a new version | Every 6 hours, unless you turn updates off |
| `api.anthropic.com`, `api.openai.com`, `openrouter.ai` | To read your spend | Only if you add a key for that service |
| `monitoring.googleapis.com` | To read your Gemini API counts | Only if you add Gemini API |

Plan limits are read by running each AI company's own tool. Those tools handle their own sign-in and make their own connections under their makers' terms. Wedgetail never reads your passwords, and never reads those tools' sign-in tokens, with one exception: if you add Gemini API, it asks Google's own tool for a temporary access token, sends it only to Google to read your counts, and never saves it. One small file, [gapi.js](ai-usage-desktop/gapi.js), does this. As with any website, GitHub can see your IP address when the app looks for an update.

**How it is locked down:** the window is sandboxed and cannot use the network at all; it can only ask for a short list of named things; links open only on known sites; and what it accepts from other tools and websites is limited in size and checked.

**Updates must be signed.** From 0.9.5, the app only installs an update signed with the project's own key, which is kept off GitHub. The signature covers the version and the installer's fingerprint, and the file is checked again just before it runs, so a break-in at GitHub would not be enough to send you a fake one. This is separate from Windows code signing, which the installer does not have yet: that is why SmartScreen warns you when you install it by hand.

**It only installs for you**, in your own programs folder, and never needs administrator rights.

**How it is checked:** [security tests](ai-usage-desktop/checks/security.test.js) run with every change to the readers. Version 0.9.5 followed a review of the code by two AI reviewers working separately. That is not the same as a professional audit, and no app can promise to be unbreakable.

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
npm test           # check the readers, settings files and forecasts
npm run check      # check the AI tools installed on this computer
npm run dist       # build the Windows installer into dist\
npm run sign       # sign the update (needs the project's private key)
```

To release a version, attach the `Setup` file, its `.blockmap` and `latest.yml` from `dist\` to the GitHub release. Run `npm run sign` first: installed apps find the update through `latest.yml` and refuse it without the signature. If you publish your own version, put your own public key in `signed.js`.

## Project layout

```
ai-usage-desktop/   Electron app
  main.js           window, tray, notifications, start with Windows
  limits.js         reads each app's limits
  gapi.js           Gemini API counts from Google Cloud Monitoring
  usage.js          counts tokens in Claude Code's logs
  prices.js         API prices for the cost estimate
  keys.js           encrypted API keys and the requests that use them
  files.js          saves settings files safely
  pace.js           works out when a limit will run out
  updater.js        updates from GitHub releases
  signed.js         checks that an update was signed by the project
  body.js           reads web replies, up to a limit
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

## Help

For support, look through the [issues](../../issues) or [ask a question](../../issues/new/choose). Something broken? [Report a bug](../../issues/new?template=problem.yml).

## Who made this

Made with love by [Straategem](https://straategem.com). Website: [WedgetailAI.app](https://wedgetailai.app).

## License

[MIT](LICENSE)
