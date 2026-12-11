# Bookmark Manager Pro

A Chrome extension for cleaning up a bookmark collection that has grown for years. It removes duplicates, moves dead links aside, sorts folders, and backs everything up to a file other browsers can import. It needs no account and sends your bookmarks nowhere.

**Live demo and guide (Turkish):** https://mihrimatrix.github.io/bookmark-editor-save/

The demo runs the real popup with sample bookmarks, so you can try it before installing. The interface itself is in Turkish.

![Bookmark Manager Pro popup](image.png)

## Install

The extension is not on the Chrome Web Store yet, so you load it from source:

1. `git clone https://github.com/MihrimatriX/bookmark-editor-save.git` (or download the ZIP and unpack it)
2. Open `chrome://extensions` and turn on Developer mode.
3. Click "Load unpacked" and pick the folder.

The same steps work in Edge, Brave, Opera and other Chromium browsers.

## What it does

Pick a folder from the dropdown and its bookmarks are listed. Click a subfolder to open it, use ⬆️ to go up, and click a bookmark to open it in a new tab. From there you can:

- Add the current page (⭐). It tells you if the page is already saved.
- Edit a bookmark's title, URL or folder (✏️), copy its URL, or delete it. Folders can be created, renamed, moved and deleted the same way.
- Save every tab in the window into a new dated folder ("Sekmeler"), or open a whole folder as tabs.
- Remove duplicates in the selected folder or across all bookmarks. The oldest copy is kept.
- Check links. Six requests run at once, and a server that rejects HEAD gets a second try with GET. Dead links can be moved to an "Ölü Linkler" (dead links) folder instead of deleted, because bot-protected sites sometimes look dead.
- Sort a folder by title, site or date, and write that order back to Chrome permanently.
- Group bookmarks from the same site into subfolders, delete empty folders, and archive bookmarks you have not opened in N days.
- Search titles, URLs or domains, with optional regex, case sensitivity and searching across all folders.
- See statistics: totals, top domains, bookmarks added per month, and the bookmarks you open most.
- Download the HTML of every page in a folder ("Canlı"). This runs in the background service worker, so closing the popup does not stop it.

The list refreshes on its own when bookmarks change elsewhere, for example in Chrome's bookmark manager or through sync. A light and a dark theme are available from the button in the corner.

### Export and import

Export formats are Netscape HTML (keeps folders; Chrome, Firefox, Edge and Safari can import it), JSON, a styled HTML page, CSV, TXT, XML and Markdown. You can export the selected folder, everything, or the current search results.

Import reads JSON, CSV, XML, TXT and browser HTML exports with their folder structure. Drop a file in, preview it, then choose what happens when a URL already exists: skip it, overwrite the title, or add it under a new name. `javascript:` and other unsafe URLs are never imported. If the popup closes while you pick a file, open the extension in a full tab ("Tam Sayfa") and try again.

## How it is built

Plain HTML, CSS and JavaScript with no build step and no dependencies.

```
bookmark-editor-save/
├── manifest.json   Manifest V3: name, icon, permissions
├── popup.html      The popup UI
├── popup.css       Neumorphic theme, light and dark
├── popup.js        All the logic, in the BookmarkManager class
├── background.js   Service worker that downloads pages for "Canlı"
├── demo.js         Fake chrome.* API used only by the GitHub Pages demo
├── index.html      The GitHub Pages site
├── privacy.html    Privacy policy (Turkish and English), linked from the store listing
├── test.js         Checks for helpers that don't need Chrome
├── scripts/
│   └── pack.js     Builds the Chrome Web Store ZIP
├── store/
│   ├── listing.md  Text and answers for the store's developer dashboard
│   ├── shots.html  Source of the store screenshots
│   ├── render.js   Renders the screenshots with headless Chrome
│   └── *.png       Screenshots (1280×800) and promo tile (440×280)
├── LICENSE         MIT
└── icon.png
```

`popup.js` reads and writes bookmarks through `chrome.bookmarks` directly, so there is no separate storage to get out of sync. Click counts for the usage statistics live in the popup's `localStorage`.

`demo.js` loads before `popup.js`. When `chrome.bookmarks` is missing, as on a normal web page, it installs an in-memory copy of the APIs the popup uses, filled with sample data. Inside the extension the real API exists and the file does nothing. "Canlı" does not work in the demo, and link checking there only tells whether a server answers, because a web page cannot read other sites' content.

### Permissions

| Permission | Used for |
| --- | --- |
| `bookmarks` | Reading and editing bookmarks |
| `tabs` | Saving open tabs, opening bookmarks in tabs |
| `downloads` | Saving exports and "Canlı" pages |
| `favicon` | Showing site icons in the list |
| `<all_urls>` (optional) | Link checks and "Canlı" downloads |

`<all_urls>` is an optional host permission. Chrome does not ask for it at install time; it asks the first time you run a link check or "Canlı", and you can revoke it from `chrome://extensions`. Network requests only go to your bookmarks' own URLs, and only when you run one of those two features. The full policy is in [privacy.html](https://mihrimatrix.github.io/bookmark-editor-save/privacy.html).

### Tests

```bash
node test.js
```

The script checks CSV round-trips, HTML escaping, the Netscape export, the duplicate key, the import URL filter, the file names "Canlı" saves pages under, and the length of the store description in `manifest.json`.

### GitHub Pages

The site is served from the root of `main`. `index.html` is the guide, and its demo is an iframe pointing at `popup.html`. `privacy.html` is the privacy policy.

### Publishing to the Chrome Web Store

```bash
node scripts/pack.js     # writes dist/bookmark-manager-pro-<version>.zip
node store/render.js     # optional: re-renders the store images, needs Chrome
```

The ZIP holds only what the extension runs: the manifest, popup, service worker and icon. The demo, site, tests and store images stay out, and the `demo.js` script tag is removed from the packaged `popup.html`. The script stops if the version in the popup footer does not match `manifest.json`, so bump both together.

[store/listing.md](store/listing.md) has the description, permission justifications and privacy answers to paste into the developer dashboard.

## License

[MIT](LICENSE)
