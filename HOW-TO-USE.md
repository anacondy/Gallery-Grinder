# How to use Gallery Grinder

Everything happens inside one file: **`gallery-generator.html`**. Open it in your browser
(double-click it, or drag it into a tab). Nothing is uploaded, nothing needs installing.

---

## 1. The five-minute version

1. **Open `gallery-generator.html`.**
2. **Drop your photographs** into the middle column (or click the box and pick several at once).
   The tool immediately reads each file: real pixel size, landscape/portrait, camera, lens,
   exposure settings, date, and GPS if the file has it.
3. **Fill in the words** for each photo — Title, Alt text, Location, Description, Keywords.
   (Description is pre-written from the real camera data; you can edit or delete it.)
4. **Check the right column.** The `preview` tab shows the actual finished gallery. The other tabs
   show the exact code that will be written.
5. **Click "Download site .zip".** Unzip it, upload the folder to your host, done.

Your work is remembered in the browser as you type, so you can close the tab and continue tomorrow.

---

## 2. What each field means

### Site settings (left column)

| Field | Plain meaning | Where it shows up |
|---|---|---|
| **Site name** | The name of your website | Header, footer, structured data credits |
| **Browser tab title** | The text in the browser tab | The big blue line in Google results — aim for 50–60 characters |
| **Search result snippet** | The sentence Google shows under the title | Google results — aim for 140–160 characters |
| **Your domain** | Your real website address, e.g. `https://fieldnotes.com` | Canonical links, sitemap URLs, social previews, JSON-LD |
| **Eyebrow label** | The small capitalised line above the big headline ("An open visual archive") | Top banner, tiny text |
| **Headline** | The biggest text on the page, the `<h1>` | Top banner |
| **Intro paragraph** | The one or two sentences under the headline | Top banner |
| **Footer left / right** | Small print at the bottom | Footer |
| **Licence name / URL** | How others may re-use your photos, e.g. CC BY 4.0 | Image sitemap + structured data (not visible on the page) |
| **Photographer / credit** | Who to credit | Structured data; empty = use site name |

"Hero" just means the big intro banner at the top of the page. The labels now say what they do
instead of using that jargon.

### Per photograph (middle column)

| Field | Plain meaning | Where it shows up |
|---|---|---|
| **Title** | Short name for the photo ("Last light") | The caption line on the card, and the click label for screen readers |
| **Alt text** | One sentence describing what is visible | Screen readers, Google Images, sitemap caption. **The most important field for image search.** |
| **Location / caption** | Where it was taken, in words ("Oregon, USA") | The bold half of the caption |
| **Description** | Longer note about the photo. Auto-written from camera data; edit freely | Structured data only — never shown on the page |
| **Keywords** | Comma separated, e.g. `mountains, sunrise, japan` | Structured data |
| **File name (slug)** | The image file name inside the package (`coast-at-dusk-1440.webp`) | File names — Google reads these, so keep them descriptive |
| **Orientation** | Landscape (wide, 16:9) or Portrait (tall, 4:3) | Detected automatically; override only if needed |

Under each photo you'll see grey chips: `1600×1067 · Canon EOS R5 · f/8 · 1/250 s · ISO 100 · 12 March 2024 · GPS`.
Those are facts read from the file itself. **↧ Use photo data** rewrites the description from them.

---

## 3. Adding lots of photographs

- **Multiple at once:** the file picker allows multi-select — hold **Shift** for a range or
  **⌘ / Ctrl** for individual files. Dragging several files from Finder/Explorer works too.
- **Adding more later never destroys anything.** New photographs are appended to the end of the
  list; everything you already typed stays exactly as it was. The counter at the top right of the
  list shows the running total.
- **Order** matters: cards appear on the site in list order. Use the ↑ / ↓ buttons to move a photo,
  or the **Landscape first** chip to group wide photographs first.
- **Remove** with ✕ (this only removes it from the session, never from your disk).

---

## 4. What is read automatically

| Read from the file | Used for |
|---|---|
| Pixel width & height | Layout stability (`width`/`height`), landscape vs portrait, megapixel line |
| Orientation flag | Shown in the chips if a photo was shot rotated |
| Camera make & model | Description sentence, chips |
| Lens model | Description sentence |
| Focal length, aperture, shutter, ISO | Description sentence |
| Capture date | Description sentence, chips |
| GPS coordinates | `<image:geo_location>` in the sitemap + `contentLocation` in structured data. **Never printed in the caption** — a coordinate is not a nice caption, so the Location field stays a human place name |
| Artist / copyright strings | Displayed in the chips when present |

Some apps (WhatsApp especially) strip this data when they re-send a photo — then you simply get
fewer chips and the description stays empty until you write one.

---

## 5. Save progress vs. Load progress vs. autosave

Three different safety nets, all local:

| | What it is | When to use it |
|---|---|---|
| **Autosave** | Your session is stored in the browser (IndexedDB) as you type | Nothing to do — close the tab and reopen the file, it comes back |
| **Save progress** (or ⌘/Ctrl + S) | Downloads `gallery-progress-YYYY-MM-DD.json`, a complete snapshot **including the images** | Before clearing the browser, switching computers, or as a manual backup |
| **Load progress** | Picks that `.json` (or any earlier one) and restores every photo, word and setting | On the new machine, or to roll back to yesterday's state |

So the workflow for a big gallery is: *add photos → type → Save progress → Download .zip → upload →
tomorrow: Load progress, add ten more photos, download again.* Only the new photographs are new work;
the old ones are already inside the restored session.

**Reset** wipes the session (asks first) and clears the autosave.

---

## 6. Download .zip — what you get and what to do with it

```
index.html              your gallery page (same design as the live site)
styles/main.css         the stylesheet
scripts/app.js          the gallery script (filters, viewer, theme)
robots.txt              tells crawlers they are welcome
sitemap.xml             one <image:image> block per photograph
README.md               per-photo manifest: alt text, description, keywords, coordinates, file names
images/<slug>-640.webp  responsive variants (landscape: 640/960/1440/1920)
images/<slug>-960.webp            (portrait: 480/720/1080/1440 + native width)
images/<slug>-1440.webp
images/<slug>-1920.jpg  JPEG fallback for the <img> element
images/originals/…      your untouched files (optional)
```

Upload the **whole folder** so `index.html` ends up at the site root, keeping `images/`,
`styles/` and `scripts/` beside it. Then:

1. Open the site once and check the photos appear.
2. Add `https://yourdomain.com/sitemap.xml` in **Google Search Console → Sitemaps**.
3. Use **URL Inspection → Request indexing** on the homepage to speed up first discovery.
4. Re-download and re-upload whenever you add photographs — the structure never changes, so
   previously indexed images keep their URLs (only new files are added).

### About "so others could use them free"

That is what the **Licensing & credit** block is for. Set the licence name and URL (CC BY 4.0,
CC0, etc.). The generator writes them where search engines look:

- `sitemap.xml` → `<image:license>https://creativecommons.org/licenses/by/4.0/</image:license>`
- `index.html` → JSON-LD `ImageObject` with `license`, `creditText`, `creator`,
  `copyrightNotice`, `keywords`, `contentLocation` (place name **and** GPS when available)

Those are the machine-readable equivalents of "free to use, please credit me", and Google Images
displays licence information from them.

Other things that decide whether your photos rank in Google Images: descriptive **file names**
(the slug), **alt text** on every image, real captions/locations, a working **sitemap**, and images
served at their true size (all handled automatically).

---

## 7. Limits worth knowing

- **HEIC/HEIF** (default iPhone format) cannot be decoded by browsers — export to JPG/WebP first;
  the tool names the files it could not read.
- Metadata reading is EXIF (JPEG) and `eXIf` (PNG). WebP/AVIF usually carry none.
- Download and autosave need a real browser window; the in-app preview iframe is sandboxed and may
  block downloads.
- Nothing is ever uploaded and the exported site makes no network requests.

---

## 8. Where AI fits next

The extraction layer is deliberately isolated: `exif.js` produces a `meta` object per photograph and
the UI only reads `meta`. Adding an AI pass means filling the **same** fields — title, alt,
description, keywords — either locally (a small vision model in the browser) or through a cloud
vision API with your own key. The rules to keep it trustworthy:

- AI may only describe what is **visible**; camera/GPS stay from EXIF, never invented.
- Every AI field stays editable, and the existing validation panel keeps flagging missing alt text.
- Nothing is sent anywhere unless you click an explicit per-image "analyse" action.

That is the next step whenever you want it.
