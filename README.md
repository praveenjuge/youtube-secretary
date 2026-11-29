# YouTube Secretary

A personal macOS Electron app that runs my YouTube channel like a secretary: plans videos, keeps me on schedule, writes titles and descriptions with Claude, prepares thumbnail prompts, cuts Shorts, uploads, and watches comments and stats. See [SPEC.md](SPEC.md) for the plan.

## Setup

```bash
bun install
bun run dev
```

- **Claude:** no API key needed. The app uses your `ant auth login` session (or `ANTHROPIC_API_KEY` if set). Run `ant auth login` once.
- **YouTube:** in Settings, add the Google OAuth *Desktop* client JSON, then sign in and pick your channel. Tokens are encrypted with macOS Keychain (`safeStorage`) and stored in `~/Library/Application Support/YouTube Secretary`.
- **Tools:** `ffmpeg` and `whisper-cli` from Homebrew (`brew install ffmpeg whisper-cpp`).

## What it does

- **Today:** weekly goal (3 long + 3 Shorts by default), streak, gaps, and a daily focus line from Claude
- **Pipeline:** Idea → Scripted → Recorded → Editing → Ready → Scheduled → Published board, calendar, Claude idea suggestions
- **Recordings:** watches a folder, adds new videos as drafts, transcribes them locally with whisper.cpp
- **Title & description:** Claude drafts titles, descriptions, chapters and tags in your voice; every version is kept; apply to YouTube with one click
- **Thumbnail:** Claude writes image prompts and overlay text; drop images back in; preview next to your recent videos
- **Shorts:** Claude picks moments from the transcript; ffmpeg exports 9:16 with burned-in captions; each clip becomes a Short draft
- **Publish:** checklist (file, chapters, thumbnail, working links), upload, schedule via YouTube's own publishAt
- **Comments:** unanswered comments with questions first, Claude reply drafts, you approve before posting
- **Analytics:** views, watch time, top videos, a Claude-written weekly report every Monday
- **Refresh old videos:** ranks old videos by how much they'd gain; low-risk fixes (chapters, link footer) apply automatically and can be undone from Activity
- **Script:** Claude writes an outline or full script from your notes and best videos; full-screen teleprompter
- **Recording day:** pick ideas, Claude outlines them, publish dates spread over the next week
- **Share:** cross-post captions for X, LinkedIn, Instagram and TikTok; blog post with screenshots from the video
- **Trend radar:** Claude searches the web daily for news in your topics and turns it into idea cards with sources
- **Smart reminders:** finds a free hour in your Calendar (EventKit helper, asks once), nudges harder the longer it's been since your last upload
- **Insights:** retention curve with Claude explaining each drop-off from the transcript
- **Competitors:** track similar channels, spot their outlier videos, get gap ideas
- **Keywords:** YouTube autocomplete phrases ranked for your channel (YouTube shares no search volume)
- **A/B tests:** swap titles or thumbnails every few days and compare views per day (the API has no CTR)
- **⌘K palette:** jump to any page or video, or capture an idea
- **Menu bar + notifications:** goal progress, what's next, comment count; nudges at most once a day each

## Good to know

- Calendar reminders build a small helper app on first use (`xcrun swiftc`, so Xcode command line tools are needed) and macOS asks once for Calendar access.

- The Google OAuth client lives in the `willow-youtube` Google Cloud project (the account hit its project limit), so the consent screen says "Willow YouTube".
- That project is in **Testing** mode. Google expires refresh tokens for Testing apps after 7 days, so you'll need to sign in again weekly unless the app is moved to production in Google Cloud Console.
- Google may lock uploads from unverified API projects to private. The app detects this and tells you to publish from Studio.
- YouTube API quota is 10,000 units/day. A full sync is cheap; caption downloads (used for chapters on old videos) cost 250 units each, so the refresh queue works in small batches.

## Tests

```bash
bun run test:e2e                                         # isolated, fresh data folder
YTS_REAL_DATA=1 bunx playwright test e2e/real-*.spec.ts  # against your real signed-in data
```
