<p align="center">
  <img src="build/icon-preview.png" width="128" height="128" alt="YouTube Secretary icon">
</p>

<h1 align="center">YouTube Secretary</h1>

<p align="center">
  A native macOS secretary for your YouTube channel.<br>
  It plans what to make, keeps you on schedule, writes titles and descriptions with Claude,<br>
  prepares thumbnail prompts, cuts Shorts, uploads, and watches comments and stats.
</p>

<p align="center">
  <a href="https://github.com/praveenjuge/youtube-secretary/releases/latest"><b>Download for Mac</b></a> ·
  <a href="https://github.com/praveenjuge/youtube-secretary/releases">Release notes</a> ·
  <a href="https://github.com/praveenjuge/youtube-secretary/issues">Report an issue</a>
</p>

<p align="center">
  <a href="https://github.com/praveenjuge/youtube-secretary/actions/workflows/release.yml"><img src="https://github.com/praveenjuge/youtube-secretary/actions/workflows/release.yml/badge.svg" alt="Release"></a>
  <img src="https://img.shields.io/badge/macOS-14%2B-111?logo=apple" alt="macOS 14+">
  <img src="https://img.shields.io/badge/Apple%20silicon-native-111" alt="Apple silicon">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-111" alt="MIT license"></a>
</p>

---

## What it does

**Your day**
- **Today:** weekly goal (3 long videos and 3 Shorts by default), streak, gaps, your next free hour to record, and one line from Claude on what to focus on
- **Pipeline:** Idea, Scripted, Recorded, Editing, Ready, Scheduled, Published, as a board or a calendar
- **Recording day:** pick a batch of ideas, Claude outlines each one, and publish dates spread over the next week
- **Trend radar:** every day Claude searches the web for news in your topics and turns it into ideas with sources
- **Smart reminders:** finds a free hour in your Calendar and nudges harder the longer it's been since your last upload

**Each video**
- **Script:** an outline or full script in your voice, with a full-screen teleprompter
- **Title and description:** title options, descriptions with chapters, tags, and every version kept
- **Thumbnail:** prompts for your image tool, then drop images back in and preview them next to your recent videos
- **Shorts:** Claude finds self-contained moments, and ffmpeg exports 9:16 clips with burned-in captions
- **Publish:** a checklist (file, chapters, thumbnail, working links), then upload or schedule
- **Share:** captions for X, LinkedIn, Instagram and TikTok, and a blog post with screenshots
- **Insights:** a retention curve, with Claude explaining each drop-off from the transcript

**Your channel**
- **Comments:** unanswered comments with questions first, and reply drafts you approve before posting
- **Refresh old videos:** ranks old uploads by how much they'd gain. Low-risk fixes (chapters, link footer) can apply automatically, and every change can be undone
- **Analytics:** views, watch time, top videos, and a weekly report from Claude every Monday
- **Competitors, Keywords, A/B tests:** see what's taking off on similar channels, find search phrases people type, and swap titles or thumbnails to compare

It feels like a Mac app: a translucent sidebar, a ⌘, Settings window, a full menu bar with shortcuts (⌘1 to ⌘9, ⌘N, ⌘K), a menu bar item, notifications, and automatic updates.

## Install

1. Download the latest `.dmg` from [Releases](https://github.com/praveenjuge/youtube-secretary/releases/latest) and drag the app to Applications. Builds are signed with a Developer ID and notarized by Apple.
2. Install the tools it uses: `brew install ffmpeg whisper-cpp`
3. Open **Settings › Accounts** and connect:
   - **Claude:** no API key needed. Run `ant auth login` once and the app uses that session. `ANTHROPIC_API_KEY` also works.
   - **YouTube:** create a Google Cloud project, enable the *YouTube Data API v3* and *YouTube Analytics API*, create an OAuth client of type **Desktop app**, and add its JSON in Settings. Then sign in and pick your channel.
4. Follow the setup checklist on Today.

The app checks GitHub Releases every few hours and offers to restart when an update is ready. You can also use **YouTube Secretary › Check for Updates…**.

## Privacy

Everything lives on your Mac in `~/Library/Application Support/YouTube Secretary`: a SQLite database, your thumbnails and clips. Google tokens are encrypted with the macOS Keychain. Transcription runs locally with whisper.cpp. The only data that leaves your Mac goes to YouTube (your channel), Anthropic (the text Claude works on), and GitHub (update checks).

## Good to know

- Google limits refresh tokens for OAuth apps in *Testing* mode to 7 days. Publish your Google app to production to avoid signing in weekly.
- Google may keep uploads from unverified API projects private. The app tells you when that happens.
- YouTube's API doesn't expose click-through rate or search volume, so A/B tests compare views per day and keyword ideas come from YouTube's autocomplete.
- Calendar reminders build a small EventKit helper on first use (needs the Xcode command line tools: `xcode-select --install`), and macOS asks once for Calendar access.

## Development

```bash
bun install
bun run dev        # run with hot reload
bun run dist       # build a signed .app, .dmg and .zip into dist/
```

Tests drive the real app with Playwright:

```bash
bun run test:e2e                                         # isolated, fresh data folder
YTS_REAL_DATA=1 bunx playwright test e2e/real-*.spec.ts  # against your signed-in data
```

Every push to `main` runs [`.github/workflows/release.yml`](.github/workflows/release.yml), which builds, signs, notarizes and publishes a release as `0.2.<run number>`. It needs these repository secrets: `CSC_LINK` (base64 Developer ID `.p12`), `CSC_KEY_PASSWORD`, `APPLE_API_KEY_P8`, `APPLE_API_KEY_ID` and `APPLE_API_ISSUER` (an App Store Connect API key).

Built with Electron, React, SQLite (`node:sqlite`), the Anthropic SDK, the YouTube Data and Analytics APIs, whisper.cpp, ffmpeg and [Vadivam icons](https://vadivam.praveenjuge.com). See [SPEC.md](SPEC.md) for the original plan.

## License

[MIT](LICENSE)
