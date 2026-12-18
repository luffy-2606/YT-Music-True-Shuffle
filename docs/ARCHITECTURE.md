# Architecture: YT Music Playlist Tools

## Overview

The extension is a **Manifest V3 Chrome Extension** written in TypeScript,
bundled by esbuild into two output files:

| Output | Source | Purpose |
|---|---|---|
| `dist/content.js` | `src/content/index.ts` | Injected into YTM pages |
| `dist/popup.js`   | `src/popup/popup.ts`   | Extension popup UI |

---

## Module Map

```
src/
├── api/
│   ├── types.ts          ← All TypeScript interfaces for the Innertube API
│   └── ytMusicApi.ts     ← HTTP client: auth, browse, edit_playlist
│
├── content/
│   └── index.ts          ← Entry point. Owns the operation lifecycle.
│
├── playlist/
│   ├── collector.ts      ← Orchestrates collection (DOM primary, API fallback)
│   ├── domCollector.ts   ← Scrolls the page and reads tracks from the DOM
│   ├── shuffler.ts       ← Applies a new order via batched API calls
│   └── duplicates.ts     ← Exact videoId duplicate detection + batched removal
│
├── popup/
│   └── popup.ts          ← Popup reads backups, shows restore option
│
├── storage/
│   └── backup.ts         ← chrome.storage.local CRUD for playlist backups
│
├── ui/
│   ├── styles.ts         ← All CSS as a TypeScript string (injected once)
│   ├── button.ts         ← Injects Shuffle / Find Duplicates / Restore into header
│   ├── progressModal.ts  ← Progress modal / success / error states
│   └── duplicateModal.ts ← Interactive list of duplicate groups for review
│
└── utils/
    ├── crypto.ts         ← SHA-1 / SAPISIDHASH for YTM auth
    ├── dom.ts            ← waitForElement, sleep, retry, cookie helpers
    ├── logger.ts         ← Prefixed console logger
    ├── navigation.ts     ← SPA route-change detector (patches History API)
    └── shuffle.ts        ← Cryptographically-secure Fisher-Yates shuffle

```

---

## Authentication

Content scripts run in the page's cookie context. All `fetch()` calls use
`credentials: 'include'` so cookies (session, `__Secure-3PSID`, etc.) are sent.

For endpoints that require an `Authorization` header, we compute `SAPISIDHASH`:

```
timestamp = floor(Date.now() / 1000)
hash      = SHA1("${timestamp} ${SAPISID} https://music.youtube.com")
header    = "SAPISIDHASH ${timestamp}_${hash}"
```

`SAPISID` is read from `document.cookie` (it is not HttpOnly).

The `ytcfg` config object (API key, client version, visitor data) is extracted
by injecting a tiny `<script>` element into the page's main world and receiving
the values via `window.postMessage`.

---

## Error Handling Strategy

| Layer | Mechanism |
|---|---|
| HTTP failures | `retry()` with exponential backoff (max 3 attempts, 1.5s base) |
| Empty API pages | Early exit — stops pagination if a continuation returns 0 tracks |
| Missing `setVideoId` | Track is silently skipped (logged at DEBUG level) |
| User cancellation | `AbortController` threaded through collector and shuffler |
| Auth errors | Specific error messages guide the user (sign in, ownership check) |
| Rate limiting | 600ms delay between batches; 200ms global request gap |
| DOM changes | `MutationObserver` on the header re-attaches removed buttons |
| Session timeout | Surfaces as HTTP 401 with a user-readable message |

---

## Duplicate Detection

`src/playlist/duplicates.ts` provides a pure, strict detector plus a batched
remover.

**Rule:** two entries are duplicates **if and only if** their `videoId` values
are exactly equal. `setVideoId` is used only to tell individual occurrences
apart (it is what the removal API targets). No fuzzy, title, artist, or
duration matching is ever performed; different `videoId`s are never grouped.

1. `findDuplicateGroups(tracks)` groups the collected `PlaylistTrack[]` by
   `videoId`. Groups with a single entry are dropped. The **first** occurrence
   (lowest `index`) is the `keeper`; every later occurrence is a removable
   `duplicate`. The result is pure data (no network, no mutation).
2. The user reviews the groups in `DuplicateModal`, where each duplicate is a
   checkbox (checked = remove) and the keeper is fixed.
3. `PlaylistDeduper.removeDuplicates(playlistId, entries, signal)` builds one
   `ACTION_REMOVE_VIDEO` action per selected entry and sends them in batches of
   30 through `YtMusicApiClient.editPlaylist` — the same batching/abort/progress
   pattern as `PlaylistShuffler`.

A backup of the pre-removal order is saved (via `BackupManager`) before any
removal, so **Restore original order** undoes a dedup exactly like it does for a
shuffle.

---

## Performance

| Scenario | Estimate |
|---|---|
| 50-track playlist | ~3–5 seconds |
| 200-track playlist | ~10–15 seconds |
| 1000-track playlist | ~60–90 seconds |
| 5000-track playlist | ~6–8 minutes |

The main bottleneck is the required delay between API batches to avoid
rate-limiting. The UI shows live progress so the user is never left guessing.

Async/await is used throughout — the browser's event loop is never blocked.

---

## Storage Schema

```
chrome.storage.local:
  "ytms_backup_<playlistId>": {
    playlistId:    string,          // e.g. "PLxxx"
    playlistTitle: string,
    savedAt:       string,          // ISO-8601
    tracks: [{
      videoId:    string,           // e.g. "dQw4w9WgXcQ"
      setVideoId: string,           // e.g. "CAEQARoECAIQBA=="
      title:      string,
      artist:     string,
      duration:   string,
      index:      number            // 0-based position in original order
    }]
  }
```

Backups expire after 7 days. Expired entries are pruned on each successful
shuffle completion.

---

## Build Pipeline

```
npm install       — install esbuild + @types/chrome + typescript
npm run build     — esbuild bundles src/ → dist/
npm run dev       — esbuild in watch mode (rebuilds on file save)
npm run typecheck — tsc --noEmit (type safety check without emitting)
```

Load the extension root directory as an **unpacked extension** in Chrome
(`chrome://extensions → Developer mode → Load unpacked`).
