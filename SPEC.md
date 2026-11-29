# YouTube Secretary: App Spec

A personal Electron app that runs @praveenjuge like a secretary: plans what to make, keeps you on schedule, writes the metadata, prepares thumbnails prompts, cuts Shorts, uploads, and watches comments and stats.

## Where the channel is today (29 Nov 2026)

- 285 subscribers, 232 public videos: 228 long-form, 4 Shorts (all May 2023)
- Last upload: 2 Sep 2026 (about 3 months ago)
- Niche: Figma, shadcn/ui, Tailwind, design tips, AI/dev tool reviews, your own products (MynaUI, Niram, Teak, Vadivam)
- Biggest hit: "How I use shadcn/ui in Figma Projects" (20.9K views). Most others are 50 to 2K
- Thumbnails: raw screen frames, no text, no face
- Descriptions: mostly just a link footer. No chapters, hashtags or keywords
- 1 unanswered viewer question, 4 hidden/test videos

The app should fix the last three points first: thumbnails, descriptions, and consistency.

## Decisions

| Area | Choice |
|-|-|
| Platform | Electron desktop app, macOS |
| UI | Mac-native look: sidebar, vibrancy, system font, light/dark |
| YouTube | Full API: read, upload, edit metadata, set thumbnails, schedule |
| AI | Anthropic API (Claude). Default model `claude-opus-5-5` |
| Thumbnails | App writes image prompts + text overlay ideas. You generate elsewhere and drop images in |
| Video input | Watch a recordings folder, transcribe locally with Whisper |
| Shorts | Both: clips cut from long videos, plus standalone Shorts ideas |
| Clip cutting | ffmpeg cuts and crops to 9:16 |
| Autonomy | Auto-apply low-risk changes, ask for everything else |
| Cadence goal | 3 long-form + 3 Shorts per week |
| Nudges | macOS notifications, menu bar widget, daily brief |
| Existing videos | Import all 232, audit, build a refresh queue |

## Features

### 1. Today (daily brief)
The home screen. What to record, edit, publish and reply to today, plus streak and weekly goal progress (e.g. "Long 1/3, Shorts 0/3"). One AI line on what to focus on.

### 2. Pipeline + calendar
- Board: Idea, Scripted, Recorded, Editing, Ready, Scheduled, Published
- Each card is a long video or a Short. Shorts can link to a parent video
- Calendar view with drag to schedule. Gaps against the 3+3 goal are highlighted
- Idea inbox: quick capture from the menu bar. AI can suggest ideas based on what performed well and what's new in your niche

### 3. Recordings folder watcher
- You pick a folder (Screen Studio, Cap, OBS output, etc.)
- New video files become draft cards automatically
- Each file gets transcribed locally (whisper.cpp), with word timestamps stored

### 4. Metadata studio (titles, descriptions, tags)
For each video, from its transcript:
- 5 to 10 title options in your voice, each with a short reason
- Full description: hook line, product/link block, chapters with timestamps, your standard footer
- Tags and 2 to 3 hashtags
- Side-by-side compare, edit, then save. Every saved version is kept
- Voice profile: built once from your 232 titles and your top performers, then reused (prompt cached)
- Link library: MynaUI, Niram, Teak, socials. Descriptions pull from it so links stay consistent

### 5. Thumbnail desk
- AI writes 3 thumbnail concepts per video: image prompt for your image tool, short overlay text (2 to 4 words), layout notes
- Copy-prompt button
- Drop generated images back onto the video. Keep all versions, mark one as active
- Preview grid: see your thumbnail next to your recent ones at YouTube sizes (desktop, mobile, dark/light) to check it stands out
- Pushes the active one to YouTube on publish

### 6. Shorts workshop
- From a long video's transcript, AI picks 3 to 5 clip moments (start, end, hook, title)
- You adjust in/out points on a mini timeline
- ffmpeg exports a 9:16 file (center crop or a chosen crop box), optional burned-in captions
- Each clip becomes a Short card linked to its parent
- Standalone Shorts ideas live in the same pipeline

### 7. Publisher
- Upload video, set title, description, tags, thumbnail, category, visibility, publish time
- Schedule via YouTube's own scheduled publish (no need for the app to be open)
- Pre-publish checklist: thumbnail set, chapters present, links valid, title length OK

### 8. Comment inbox
- All unanswered comments across videos in one list
- AI drafts a reply in your voice. You approve, edit or skip
- Questions flagged at the top (they can also become video ideas)

### 9. Analytics + weekly report
- Views, watch time, CTR, average view duration per video (YouTube Analytics API)
- Every Monday: an AI summary of last week, what worked, what to try next

### 10. Old video refresh
- First launch imports all videos and scores each one: weak title, empty description, no chapters, plain thumbnail, missing product link
- Refresh queue sorted by potential (views vs. how weak the metadata is)
- Low-risk fixes auto-apply (see Autonomy). Title and thumbnail changes wait for you

### 11. Menu bar + notifications
- Menu bar: streak, next item due, unanswered comments count, quick idea capture
- Notifications: "Nothing scheduled for Thursday", "Transcript ready for X", "2 new questions", weekly report ready

## Autonomy rules

| Auto (logged, undoable) | Needs your approval |
|-|-|
| Add your link footer to old descriptions | Any title change |
| Add chapters to old descriptions | Thumbnails |
| Fix broken or outdated product links | Uploads and scheduling |
| Transcribe, draft metadata, draft replies | Posting comment replies |
| | Visibility changes or deletes (never automatic) |

Every change pushed to YouTube is written to an activity log with the before/after so it can be reverted.

## Tech stack

- Electron + React + TypeScript, Vite (electron-vite), Bun for packages
- Mac-native styling: custom CSS with `vibrancy`, `titleBarStyle: hiddenInset`, SF system font
- SQLite (better-sqlite3 or Drizzle) for videos, versions, ideas, comments, logs
- Video files stay where they are. App stores paths, transcripts, thumbnails, clips in its own data folder
- whisper.cpp for transcription, ffmpeg for frames and clips (bundled or Homebrew)
- Google OAuth (installed-app flow, loopback redirect). Tokens and API keys stored in macOS Keychain via Electron `safeStorage`
- APIs: YouTube Data API v3, YouTube Analytics API
- `@anthropic-ai/sdk`:
  - `claude-opus-5-5`, adaptive thinking, streaming for long outputs
  - Structured outputs for titles, chapters, clip picks, audit scores
  - Prompt caching for the voice profile and channel context
  - Message Batches for the one-time 232-video audit (half price, runs in the background)

## Things to check during the build

- **Upload restriction:** Google restricts uploads from unverified API projects (videos may be forced to private until the project passes an audit). Need to confirm the current rule and whether a personal project can be verified, or whether "upload as private, then publish" is the workaround.
- **API quota:** uploads cost a lot of the daily quota. The app should track quota use and warn before running out.
- **Custom thumbnails** require a verified (phone-verified) channel. Yours likely is.

## Build phases

1. **Foundation:** Electron shell, Mac-native layout, SQLite, Google sign-in, import all videos and stats
2. **Metadata studio:** voice profile, titles/descriptions/tags/chapters from transcript, link library
3. **Recordings + pipeline:** folder watcher, Whisper, board, calendar, Today screen
4. **Thumbnail desk + Publisher:** prompts, image versions, upload and schedule
5. **Shorts workshop:** clip picking, ffmpeg export
6. **Secretary layer:** menu bar, notifications, comment inbox, weekly report, old video refresh

Phase 1 + 2 is already useful: you could refresh old videos and write metadata for the next upload.
