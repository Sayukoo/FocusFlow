# FocusFlow

Desktop focus player built with **Tauri 2 + React + TypeScript**.

Play your own local music. Files are copied into a managed app folder:

`%APPDATA%/com.focusflow.app/music`

## Features

- A small window that starts in a corner of the screen, stays on top of other apps and slides to the nearest corner when dropped; three sizes, down to a pill with just the clock
- A companion that keeps you company: it reads while you work, rests during breaks, likes to be petted, and earns outfits with your focus time
- One calm scene instead of a dashboard: the sun crosses the sky once per phase, so progress is visible at a glance; a break brings the moon
- Five themes, plus colours taken from the current cover or from the time of day
- Intervals, a plain timer or an open-ended session; restart or skip a phase at any time
- Generated background sounds (rain, waves, wind, fire, brown noise, purring) mixed under the music
- "Parked thoughts": jot down a distraction, turn it into a subtask later
- Focus statistics with a daily goal and a streak
- Library: `.mp3`, `.wav`, `.ogg`, `.flac`, `.m4a`, `.aac`, plus YouTube, Spotify, SoundCloud and TikTok links; search, favourites, genres, playlists, profiles
- Optional Gemini subtasks and genre detection
- A few surprises hidden in the landscape
- Keyboard shortcuts (press `?` for the list); right-click the small window for its menu

## Develop

```bash
npm install
npm run tauri dev
```

## Test / typecheck

```bash
npm test
npm run typecheck
```

## Build Windows `.exe`

```bash
npm run release:build
```

The portable app lands in `release/FocusFlow-portable.exe`. After changing `src-tauri/icons/focusflow.svg` add `-- --force-icons`.

## Credits

Icons: [Phosphor](https://phosphoricons.com) (MIT). Fonts: Figtree and Outfit (SIL OFL 1.1).

## Project skill

UI changes should follow [`.cursor/skills/brainfm-focus-ui/SKILL.md`](.cursor/skills/brainfm-focus-ui/SKILL.md).
