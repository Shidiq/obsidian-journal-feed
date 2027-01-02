# Journal Feed

A Roam Research / Logseq-style continuous journal for [Obsidian](https://obsidian.md).

One scrollable feed: today's daily note at the top, previous days below, each one **editable inline** — no switching files, no separate "open today's note" ritual. Under the hood every day is still a plain markdown file, one per day, so the rest of your vault (search, graph, links, sync) works exactly as it always has.

![screenshot placeholder](docs/screenshot.png)

## Features

- **Continuous scroll feed** — today at the top, older days load in batches as you scroll down.
- **Inline editing** — each day section is a real embedded editor (live preview, checkboxes, wikilinks, commands), not a read-only render.
- **One file per day** — stored as `Journal/YYYY-MM-DD.md` (folder and filename format configurable).
- **Auto-creates today's note** the moment the feed is opened, optionally seeded from a template file.
- **Today / Yesterday** relative headers, falling back to a configurable date format for older days.
- **Click a day header** to open that file in its own tab.
- **Hides the CalGet agenda** — the block [CalGet](https://github.com/Shidiq/obsidian-calget-plugin) writes into a daily note, with its headings, is left out of the feed and protected from edits there. The note itself keeps it.
- **Gallery** — the pictures in your notes in one grid, newest first and grouped by month. Choose between **Photos** (taken with the Harian app, from any note) and **All journal images**. Click one to see it on the whole screen, swipe or use the arrow keys for the others, and open its note or share it from there.
- **Stays in sync** with the vault — external creates/renames/deletes of journal files are picked up automatically.

## Installation

### Manual

1. Download `main.js`, `manifest.json`, and `styles.css` from the [latest release](../../releases).
2. Copy them into `<your vault>/.obsidian/plugins/journal-feed/`.
3. Reload Obsidian and enable **Journal Feed** in Settings → Community plugins.

### From source

```bash
git clone https://github.com/Shidiq/obsidian-journal-feed.git
cd obsidian-journal-feed
npm install
npm run build
```

Copy the resulting `main.js`, `manifest.json`, and `styles.css` into `<your vault>/.obsidian/plugins/journal-feed/`, or symlink the whole folder there for development.

## Usage

- Click the calendar-days ribbon icon, or run the **Open journal feed** command, to open the feed.
- Click the images icon at the top of the feed, or run the **Open journal gallery** command, to open the gallery. The **…** button under a picture has Obsidian's file menu, with **Share** on phones.
- Run **Open today's daily note** to jump straight to today's file in a normal tab (works even with the feed closed).
- Start typing in any day's section — it saves like any other Obsidian note.

## Settings

| Setting | Default | Description |
|---|---|---|
| Journal folder | `Journal` | Vault-relative folder where daily notes live. Created automatically if missing. |
| Date format | `YYYY-MM-DD` | [Moment.js](https://momentjs.com/docs/#/displaying/format/) format used for filenames. |
| Header format | `dddd, MMMM Do, YYYY` | Format used for day headers (days other than today/yesterday). |
| Template file | *(none)* | Vault-relative path to a markdown file whose content seeds new daily notes, copied verbatim. |
| Days per batch | `7` | How many day sections load at a time while scrolling. |

### Using Templater instead of the built-in template

The plugin copies the template file's content as-is — no Templater syntax processing. If you want Templater's dynamic commands (`<% tp.date.now() %>` etc.) in your daily notes, leave **Template file** blank and instead configure a Templater folder template for your journal folder. Using both at once will duplicate content.

## How it works

Each day section embeds a real Obsidian `MarkdownView` in a detached workspace leaf, so editing behaves exactly like a normal file tab — but it's never added to your workspace layout or opened as a tab of its own. If that technique ever breaks on a future Obsidian release, a day section falls back to a read-only render instead of crashing the view.

## Development

```bash
npm install
npm run dev    # esbuild watch mode
npm run build  # typecheck + production bundle
npm test       # needs Node 22.18 or newer
```

This plugin's build setup (esbuild + TypeScript) mirrors the standard Obsidian sample plugin.

## License

MIT
