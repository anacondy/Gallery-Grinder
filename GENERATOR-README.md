# Gallery Grinder

A single-file "grinder" for the Field Notes gallery. Drop photographs in, fill in the
metadata, and download a finished, deployable site — same design, same structure, your images.

**Open `gallery-generator.html`** (double-click it, or visit the live preview).
Everything runs locally in the browser: no server, no build step, no upload, no dependencies.

---

## What it does

1. **Drag & drop (or select) multiple photographs** — any number at once.
2. It reads each file's **real pixel dimensions** and auto-detects orientation
   (wide → `landscape`, tall → `portrait`). You can override per image.
3. It reads the file's own metadata with `exif.js` (no library): camera make/model, lens,
   focal length, aperture, shutter, ISO, capture date, orientation, artist/copyright and GPS.
   Real facts only — nothing is guessed.
4. You fill in, per photograph:
   - **Title** → the figcaption line and `aria-label`
   - **Alt text** → `alt`, sitemap `<image:caption>`, JSON-LD `caption`
   - **Location / caption** → the bold second half of the figcaption
   - **Description** → JSON-LD `description` (pre-written from the EXIF facts, editable)
   - **Keywords** → JSON-LD `keywords`
   - **File name (slug)** → the image file names inside the package
   - **Orientation** → `landscape` / `portrait` card class (auto-detected, overridable)
5. Site settings: site name, browser tab title, search snippet, domain, eyebrow/headline/intro
   paragraph, footer text, licence name + URL, photographer credit, max image width, WebP quality,
   keep-originals toggle, and whether descriptions are auto-written from photo data.
6. **Download site .zip** builds the whole package, including resized images.

## What's inside the downloaded package

```
index.html              generated from your metadata (same design as the live site)
robots.txt
sitemap.xml             one <image:image> block per photograph (title, caption,
                        geo_location, license), XML-escaped
styles/main.css         the live stylesheet, untouched
scripts/app.js          the live gallery script, untouched
README.md               per-image manifest (alt, description, keywords, coordinates) + steps
images/<slug>-640.webp  responsive WebP ladder
images/<slug>-960.webp     landscape: 640 / 960 / 1440 / 1920
images/<slug>-1440.webp    portrait:  480 / 720 / 1080 / 1440 (+ native width)
images/<slug>-1920.webp
images/<slug>-1920.jpg  JPEG fallback used as the <img> src
images/originals/...    untouched uploads (optional)
```

Every card in `index.html` is generated in the exact shape the existing site uses:

```html
<article class="card landscape" style="--stagger-delay:0ms">
  <a href="#" aria-label="View Coast at dusk"><figure>
    <picture>
      <source type="image/webp" data-srcset="images/coast-at-dusk-640.webp 640w, …">
      <img width="1920" height="1080" data-src="images/coast-at-dusk-1920.jpg" …
           alt="Warm sunset over a calm Pacific coastline" loading="lazy" decoding="async">
    </picture>
    <figcaption><span>Coast at dusk</span><strong>Oregon, USA</strong></figcaption>
  </figure></a>
</article>
```

`index.html` also carries JSON-LD `ImageGallery` / `ImageObject` entries with `license`,
`creditText`, `creator`, `copyrightNotice`, `keywords` and `contentLocation` (place name plus GPS
coordinates when the file has them) — the machine-readable side of "free to use, credit me".

Landscape cards keep the `landscape` class, so they render at 16:9; portrait cards stay 4:3.
Filters, lightbox, keyboard shortcuts (Esc / ← → / F), filmstrip and theme toggle all work in
the exported site because the CSS and JS are the live ones.

## Saving your progress

- Adding photographs **appends**; nothing already typed is replaced. Multi-select (Shift / ⌘ / Ctrl)
  and multi-file drag & drop both work.
- **Autosave** — your session (images + metadata + EXIF) is kept in the browser's IndexedDB, so
  closing the tab and coming back picks up where you left off.
- **Save progress** (or ⌘/Ctrl + S) downloads `gallery-progress-YYYY-MM-DD.json` with the images
  embedded, so it is a complete restorable snapshot. **Load progress** restores it, on any machine.
- **Reset** clears the session.

Typical loop: *add photographs → fill metadata → Save progress → download .zip → upload the folder
→ come back later, Load progress, tweak, download again.*

## Notes & limits

- Download and autosave need the file opened in a real browser (the in-app preview iframe is
  sandboxed, so downloads may be blocked there). The live preview URL works fully.
- The browser must be able to decode the format. HEIC/HEIF from iPhones usually can't be decoded —
  export to JPG/WebP first (the tool tells you which files it couldn't read).
- WebP is used when the browser can encode it (all current browsers); otherwise it falls back to
  JPEG-only output automatically.
- Nothing is uploaded anywhere. There is no network request in the generator or the exported site.

## Rebuilding the generator after a design change

The design is fixed by construction: the generator embeds the live `index.html` (as a template
with `__TOKEN__` placeholders), `styles/main.css` and `scripts/app.js` at build time.

```bash
python3 generator-src/build.py     # → gallery-generator.html
```

Source layout:

```
generator-src/
  shell.html   generator page markup (tokens for the inlined pieces)
  ui.css       generator UI styling
  exif.js      dependency-free EXIF reader (JPEG APP1 + PNG eXIf, IFD0/Exif/GPS)
  gen.js       pure helpers: slugs, width ladders, card/sitemap/JSON-LD/README builders
  zip.js       dependency-free ZIP writer (store method, CRC-32)
  app.js       UI, image pipeline, autosave, export
  build.py     assembles gallery-generator.html from the above + the live site files
  test.js      pure-logic + archive tests (Node)
  exif-test.js EXIF parsing tests against real JPEG/PNG fixtures
  fixtures/    sample photographs with and without metadata
  dom-test.js  UI smoke test in jsdom (needs jsdom)
  export-test.js  runs the exported index.html in jsdom: filters, lightbox, theme
```

Run the checks:

```bash
cd generator-src && node test.js && node exif-test.js && node dom-test.js && node export-test.js
```

`HOW-TO-USE.md` is the plain-language walkthrough (field glossary, save/load, licensing, SEO).

(The jsdom tests expect `jsdom` installed somewhere importable — they currently point at
`/tmp/node_modules/jsdom`.)
