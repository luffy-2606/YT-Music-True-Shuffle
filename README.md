# YT Music Playlist Tools

A Chrome extension for YouTube Music playlist maintenance: a true, permanent shuffle and a duplicate-track cleaner.

YouTube Music's default shuffle often repeats tracks or only shuffles a small portion of your list. This extension bypasses that by physically reordering the tracks in your playlist via the YouTube Music API, guaranteeing a truly random and complete mix every single time. It can also find and remove tracks that were added more than once.

## Key Features

- **True Randomization:** Permanently reorders the actual tracks in your playlist.
- **Find & Remove Duplicates:** Detects tracks added more than once (strictly by exact video ID) and removes the extras. Always keeps the first occurrence; you can opt to keep any later copy.
- **Automatic Backups:** Automatically saves the original order of your playlist locally before applying any changes.
- **One-Click Restore:** Instantly revert your playlist back to its original state using the saved backup.
- **Native Integration:** Injects seamless, native-looking controls directly into the YouTube Music web player, plus a convenient extension popup.
- **Safe Execution:** Includes state-locking and connection-polling to prevent overlapping actions or crashes during heavy operations.

## Installation
1. Clone the repository
```bash
   git clone https://github.com/luffy-2606/YT-Music-True-Shuffle.git
   cd YT-Music-True-Shuffle
```

3. Install dependencies:

```bash
   npm install
```

3. Build the project:

```Bash
   node build.mjs
```

4. Load the Unpacked Extension:
   * Open your Chromium-based browser (Chrome, Edge, Brave).
   * Navigate to `chrome://extensions/` (or equivalent).
   * Toggle **Developer mode** on in the top right corner.
   * Click **Load unpacked** and select the directory containing the compiled extension files (often `dist/` or the root folder, depending on the current build structure).

## Usage

1. Navigate to [YouTube Music](https://music.youtube.com).
2. Open any playlist that you own.
3. You can trigger either tool in two ways:
  - **Injected UI:** Click a button injected directly into the playlist header ("Permanently Shuffle" or "Find Duplicates").
  - **Extension Popup:** Click the extension icon in your Chrome toolbar to open the control panel.
4. Wait for the operation to complete. The extension will automatically handle pagination for large playlists.
5. To revert, simply open the extension popup or click the injected UI button and select "Restore original order".

### Finding & removing duplicates

1. On a playlist page, click **Find Duplicates** (injected header button or popup).
2. The extension scrolls the playlist to load every track, then checks for entries that share the same video ID.
3. A modal lists each duplicated video: the first occurrence is kept, and every later copy is selectable for removal (selected by default).
4. Click **Remove N** to delete the selected copies. A backup of the previous order is saved first, so you can use **Restore original order** to undo.

> Duplicates are matched **only** by exact video ID. Different video IDs are never treated as duplicates, and no fuzzy title/artist/duration matching is used.

## Contributing

Contributions are welcome. If you find a bug or have a feature request, please open an issue first to discuss what you would like to change.

See [CONTRIBUTING.md](CONTRIBUTING.md) for details.

## License

GPL-3.0 -- see [LICENSE](LICENSE)
