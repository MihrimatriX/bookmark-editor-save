# Bookmark Manager Pro

A Chrome extension for cleaning up a bookmark collection that has grown for years. It removes duplicates, moves dead links aside, sorts folders, and backs everything up to a file other browsers can import. It needs no account and sends your bookmarks nowhere.

**Live demo and guide (Turkish):** https://mihrimatrix.github.io/bookmark-editor-save/

The demo runs the real popup with sample bookmarks, so you can try it before installing. The interface itself is in Turkish.

![Bookmark Manager Pro popup](image.png)

## Install

The extension is not on the Chrome Web Store. Download it from the [latest release](https://github.com/MihrimatriX/bookmark-editor-save/releases/latest); which file you need depends on the browser.

**Chrome, Edge, Brave: `bookmark-manager-pro.zip`**

1. Unpack the ZIP into a folder you will keep. The browser runs the extension from there.
2. Open `chrome://extensions` and turn on Developer mode.
3. Click "Load unpacked" and pick the folder.

**Opera, Vivaldi: `bookmark-manager-pro.crx`**

1. Open `opera://extensions` or `vivaldi://extensions` and turn on Developer mode.
2. Drag the CRX file onto the page and confirm.

Chrome on Windows and macOS [refuses CRX files from outside its store](https://developer.chrome.com/docs/extensions/how-to/distribute), so use the ZIP there. If Opera or Vivaldi does not accept the CRX, the ZIP works in them too.

Neither file updates itself. For a new version, replace the folder's contents and press the reload button on the extensions page, or drag in the new CRX. Your bookmarks live in the browser, so they are not affected.

## What it does

Pick a folder from the dropdown and its bookmarks are listed. Click a subfolder to open it, use ⬆️ to go up, and click a bookmark to open it in a new tab. From there you can:

- Add the current page (⭐). It tells you if the page is already saved.
- Edit a bookmark's title, URL or folder (✏️), copy its URL, or delete it. Folders can be created, renamed, moved and deleted the same way.
- Save every tab in the window into a new dated folder ("Sekmeler"), or open a whole folder as tabs.
- Remove duplicates in the selected folder or across all bookmarks. The oldest copy is kept, and you see the titles before anything is deleted. Addresses that differ after the `#` count as different pages, because Gmail labels, Google Sheets tabs and many web apps rely on it.
- Undo a deletion with "Geri Al" in the message that follows it. Restored bookmarks get today's date, because Chrome does not let extensions set the old one.
- Check links. Six requests run at once, and a server that rejects HEAD gets a second try with GET. A site that answers but asks for a login or blocks bots is not counted as dead. Dead links can be moved to an "Ölü Linkler" (dead links) folder instead of deleted, because a site that is only down for the moment looks dead too.
- Sort a folder by title, site or date, and write that order back to Chrome permanently.
- Group bookmarks from the same site into subfolders, delete empty folders, and archive bookmarks you have not opened in N days.
- Search titles, URLs or domains, with optional regex, case sensitivity and searching across all folders. Plain search ignores accents, so "istanbul" finds "İstanbul".
- See statistics: totals, top domains, bookmarks added per month, and the bookmarks you open most.
- Download every page in a folder ("Canlı"): HTML as is, plus PDFs, images and text files with their own extension. This runs in the background service worker, so closing the popup does not stop it; the toolbar icon shows how many pages are left. A page that does not answer within 20 seconds is skipped.

The list refreshes on its own when bookmarks change elsewhere, for example in Chrome's bookmark manager or through sync. A light and a dark theme are available from the button in the corner.

### Export and import

Export formats are Netscape HTML (Chrome, Firefox, Edge and Safari can import it), JSON, a styled HTML page, CSV, TXT, XML and Markdown. You can export the selected folder, everything, or the current search results. Netscape HTML and JSON keep the folder tree and restore it on import. The other formats only write each bookmark's folder path next to it. Untick "Klasör Yapısı" for a flat list.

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
├── test-chrome.js  Runs the extension in a real, throwaway Chrome
├── scripts/
│   ├── pack.js     Builds the ZIP and the signed CRX
│   ├── crx.js      CRX3 file format
│   └── chrome.js   Finds the installed Chrome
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
node test.js          # pure helpers, instant
node test-chrome.js   # the real extension in headless Chrome, about 25 seconds
```

`test.js` covers the export and import formats, the duplicate key, Turkish search, file names, the CRX signature and the length of the store description. `test-chrome.js` loads the extension into Chrome with an empty temporary profile and tries link checks, deleting and undoing, grouping, archiving, backup and restore, and "Canlı" against a local server. It does not touch your own Chrome or bookmarks. The one thing it cannot test is Chrome's permission prompt, so it grants site access up front. Both need Node 22.2 or newer and also run on GitHub Actions for every pull request and every push to `main`.

### GitHub Pages

The site is served from the root of `main`. `index.html` is the guide, and its demo is an iframe pointing at `popup.html`. `privacy.html` is the privacy policy.

### Publishing a release

Raise the version in `manifest.json` and in the footer of `popup.html`, then merge to `main`. GitHub Actions runs the tests, builds the ZIP and the signed CRX, and publishes them as a release named after the version. If that version is already released, nothing happens. The install instructions in the release notes come from `.github/release-notes.md`; GitHub adds the list of merged pull requests.

To get both files without publishing, run the "Test ve yayın" workflow by hand from the Actions tab and download them from the run's artifacts, or build them locally:

```bash
node scripts/pack.js     # writes dist/bookmark-manager-pro.zip and .crx
```

The CRX is signed with a private key that is not in the repository. Locally it is `~/.bookmark-manager-pro/key.pem`, or the path in `CRX_KEY`; `node scripts/pack.js --new-key` creates one. GitHub Actions reads the same key from the `CRX_PRIVATE_KEY` secret. Keep a backup, because the extension's ID comes from this key and a CRX signed with another key installs as a separate extension. The workflow checks the ID and stops if it is not the expected one. Without a key the script builds only the ZIP.

The ZIP holds only what the extension runs: the manifest, popup, service worker and icon. The demo, site, tests and store images stay out, and the `demo.js` script tag is removed from the packaged `popup.html`. The script stops if the version in the popup footer does not match `manifest.json`, so bump both together.

The same ZIP can be uploaded to the Chrome Web Store. [store/listing.md](store/listing.md) has the description, permission justifications and privacy answers to paste into the developer dashboard, and `node store/render.js` re-renders the store images.

## License

[MIT](LICENSE)
