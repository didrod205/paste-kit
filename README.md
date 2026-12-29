# Paste Kit

Paste things into Obsidian and get clean Markdown back: spreadsheet rows, PDF text, links, and with Pro even photos and screenshots.

- Rows copied from **Excel, Google Sheets, Numbers or LibreOffice** become a Markdown table.
- Text copied from a **PDF** stops breaking in the middle of sentences: lines are joined into paragraphs, split words (`infor-` / `mation`) and ligatures (`ﬁ`) are fixed, bullets become a list and lone page numbers are dropped.
- **Links lose their trackers** (`utm_*`, `fbclid`, `gclid`, YouTube `si=`, and about 50 more). Paste a link over selected text and you get `[text](link)`.

All of this runs on your device, with no account and no network. Undo (Ctrl/Cmd+Z) always gives you the original paste back.

![Pasted table, fixed PDF text and a cleaned link](docs/overview.png)

## Commands

| Command | What it does |
|---|---|
| Paste as plain text | Drops bold, italics, headings and link targets |
| Paste as quote | Puts `> ` in front of every line |
| Paste as list / checklist | One item per line |
| Paste CSV or spreadsheet rows as table | Also works for CSV with commas or semicolons |
| Paste with PDF line breaks fixed | For text the automatic check did not catch |
| Paste without changes | Skips Paste Kit once |
| Fix PDF line breaks in selection | Cleans text that is already in the note |
| Remove tracking from links in selection | Cleans every link in the selection |

Each automatic change can be turned off in the settings. Web pages and Word documents are left to Obsidian's own HTML conversion; Paste Kit only touches plain-text pastes, spreadsheet rows and links.

## Pro: image to text and AI pastes

**Free to try: 3 a day, no key and no card.** Copy a photo or screenshot, then run the command "Paste image as text".

- **Paste image as text.** Copy a screenshot, a photo of a whiteboard or a handwritten page and paste it as editable Markdown. Tables come out as tables, math as LaTeX. Works in most languages, handwriting included. You can also right-click an embedded image ("Extract text from image") or an image file ("Extract text to new note").
- **Paste as tasks.** A pasted email or chat becomes a checklist of the actions in it, with owners and dates.
- **Paste as summary.** One line with the main point and a few bullets.
- **Paste as table (AI).** Messy lists become a proper table.

You always see the result in a box where you can edit it before it goes into your note. Set "When you paste an image" to "Ask every time" if you want to choose between the image and its text on every image paste.

![Handwritten notebook page turned into Markdown](docs/image-to-text.png)

## Plans

| | Free | Pro |
|---|---|---|
| Tables, PDF text, links, plain text, quotes, lists | Yes | Yes |
| Image to text, AI tasks, summary and table | 3 a day | 150 a day |
| Pro in [Vault Tidy](https://github.com/didrod205/vault-tidy), [Tapescript](https://github.com/didrod205/tapescript), [Tighten](https://github.com/didrod205/tighten) and [Mindline](https://github.com/didrod205/mindline) | | Included |
| Price | $0 | $29/year ($2.42 a month) or $4/month |

**[See Paste Kit Pro](https://vault-tidy.elab-studio.com/pro?src=paste-kit&from=readme)**. 30-day money-back guarantee, cancel anytime, and your key appears right after checkout. The checkout lists it as "Vault Tidy Pro": that is the same key.

**Free daily trial:** without a key you get **3 AI pastes a day** (image to text, tasks, summary, table). The settings and the result box show how many are left ("Free trial: 2 AI pastes left today"). The trial resets at midnight UTC. When it is used up, Paste Kit shows a dialog where you can get Pro or enter a key.

If you already have a Vault Tidy Pro key, paste it into Paste Kit's settings.

Limits: 150 AI requests per key per day (shared across E:LAB plugins), up to 8,000 characters per AI paste. Images are shrunk to 1,800 px on your device before they are sent.

## Network use and privacy

Disclosures required by Obsidian's developer policies:

- **Payment:** image to text and AI pastes need a paid E:LAB Pro key after the free daily trial. Table, PDF and link clean-up are free and offline.
- **The free features make no network requests.** Paste Kit never fetches the links you paste.
- **Image to text (Pro or free trial):** the image (shrunk to at most 1,800 px, as JPEG) is sent to our server (`vault-tidy.elab-studio.com`, Cloudflare) and read by Cloudflare Workers AI. **AI pastes:** only the text you pasted or selected is sent. We do not store images or text, and they are not used for training.
- **Free trial:** trial requests also carry a random install ID that Paste Kit creates on first start and keeps in its plugin data. It is not linked to you. To enforce the daily limit the server keeps a per-day counter for that ID and for a one-way hash of your IP address; these counters hold no content and are deleted after 2 days.
- **Licence:** when you activate a key, the key and a device name are sent to the same server.
- **Pro links** open `vault-tidy.elab-studio.com/pro?src=paste-kit&from=<place>` in your browser. The server counts clicks per day by plugin and link place only (no IP, no ID), then forwards you to the Paste Kit Pro page. That page counts visits and plan clicks the same way, as daily totals only.
- No telemetry, no ads, no background requests. Details: https://vault-tidy.elab-studio.com/privacy/

## Install

From Obsidian: Settings -> Community plugins -> Browse -> search "Paste Kit".

Manual: download `main.js`, `manifest.json` and `styles.css` from the latest release into `<vault>/.obsidian/plugins/paste-kit/`.

## License

MIT. Made by [E:LAB](https://elab-studio.com). Also by us: [Vault Tidy](https://github.com/didrod205/vault-tidy), tag and property cleanup for your vault.
