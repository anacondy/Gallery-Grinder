# Field Notes — gallery site + Gallery Grinder

Two things in one folder:

1. **A finished, deployable photo gallery site** (static HTML/CSS/JS — no build step, no dependencies).
2. **Gallery Grinder**, a single-file tool that builds that site from your own photographs:
   drop images in, fill the metadata, download a new site package.

---

## Quick start

**To try the gallery:** open `index.html` in a browser.

**To build the gallery with your own photos:** open `gallery-generator.html`, drop your images,
fill in the words, then press **Download site .zip**. Unzip → upload that folder to your host.
Step-by-step guide: `HOW-TO-USE.md`.

---

## What each file is for

### The website (deployable as-is)

| File | Purpose |
|---|---|
| `index.html` | The gallery page: hero banner, filterable photo grid, lightbox markup, SEO tags (Open Graph, canonical). |
| `styles/main.css` | All styling: light + dark themes, responsive grid, portrait cards, 16:9 landscape cards, filter and lightbox styles. |
| `scripts/app.js` | Behaviour: lazy image loading, scroll reveal, landscape/portrait filters, theme toggle, lightbox with keyboard + filmstrip. |
| `robots.txt` | Tells search engines they may crawl the site and where the sitemap lives. |
| `sitemap.xml` | Lists your pages and images for Google, with per-image title/caption entries. |

### The generator

| File | Purpose |
|---|---|
| `gallery-generator.html` | **The whole tool** — one self-contained file (~100 KB). Drag & drop, EXIF reading, image resizing, live preview, progress save/load, ZIP export. Open this. |
| `GENERATOR-README.md` | Technical notes: what the tool generates, package layout, how to rebuild it. |
| `HOW-TO-USE.md` | Plain-language walkthrough: what every field means, save/load, licensing, SEO, limits. |

### Generator source (only needed to change the tool itself)

| File | Purpose |
|---|---|
| `generator-src/build.py` | Assembles `gallery-generator.html` from the sources + the live site files. Run `python3 generator-src/build.py`. |
| `generator-src/shell.html` | The generator's page structure and all form fields. |
| `generator-src/ui.css` | Styling for the generator interface. |
| `generator-src/app.js` | Generator logic: image intake, preview, autosave, package export. |
| `generator-src/gen.js` | Pure functions: slugs, size ladders, card/sitemap/JSON-LD/README builders. |
| `generator-src/exif.js` | Dependency-free EXIF reader — camera, lens, exposure, date, GPS. |
| `generator-src/zip.js` | Dependency-free ZIP writer (store method + CRC-32). |
| `generator-src/test.js` | Tests: pure logic, escaping, archive integrity. |
| `generator-src/exif-test.js` | Tests: EXIF parsing against real fixtures. |
| `generator-src/dom-test.js` | Tests: the generator UI in a headless DOM. |
| `generator-src/export-test.js` | Tests: runs the *exported* site — filters, lightbox, theme. |
| `generator-src/fixtures/` | Sample photos used by the tests (with EXIF+GPS, minimal EXIF, no EXIF). |

### Reference

| File | Purpose |
|---|---|
| `full-project.txt` | Every source file above concatenated into one text file, for archiving or pasting elsewhere. |

---

## Running the tests

```bash
cd generator-src
node test.js && node exif-test.js && node export-test.js     # no dependencies
node dom-test.js                                             # needs jsdom installed
```

114 checks in total. `gallery-generator.html` is a build artifact — edit files in `generator-src/`
and rebuild rather than editing it directly.
