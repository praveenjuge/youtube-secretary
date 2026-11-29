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

## Tests

```bash
bun run test:e2e                                         # isolated, fresh data folder
YTS_REAL_DATA=1 bunx playwright test e2e/real-*.spec.ts  # against your real signed-in data
```
