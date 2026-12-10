#!/usr/bin/env python3
"""Build /home/user/gallery-generator.html from generator-src/ + the live site files.

The site's structure is intentionally fixed: the generator embeds the current
index.html (as a template with __TOKEN__ placeholders), styles/main.css, and
scripts/app.js so every export matches the shipped design exactly.
"""
import json
import re
from html.parser import HTMLParser
import pathlib
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent          # /home/user
SRC = ROOT / "generator-src"
OUT = ROOT / "gallery-generator.html"


def fail(message):
    print("BUILD FAILED: " + message, file=sys.stderr)
    sys.exit(1)


def replace_once(text, old, new, label):
    if text.count(old) != 1:
        fail("expected exactly one occurrence of %s (%r ... found %d times)" % (label, old[:70], text.count(old)))
    return text.replace(old, new)


def build_site_template():
    html = (ROOT / "index.html").read_text(encoding="utf-8")

    html = replace_once(
        html,
        "<title>Field Notes — Curated Nature Photography</title>",
        "<title>__TITLE__</title>",
        "title tag",
    )
    html = replace_once(
        html,
        '<meta name="description" content="Discover richly described landscape, botanical, and outdoor photographs curated for visual search and curious humans.">',
        '<meta name="description" content="__DESCRIPTION__">',
        "meta description",
    )
    html = replace_once(
        html,
        '<meta property="og:description" content="A searchable collection of atmospheric nature photography with useful context for every image.">',
        '<meta property="og:description" content="__DESCRIPTION__">',
        "og description",
    )
    for tag in (
        '<meta property="og:title" content="Field Notes — Curated Nature Photography">',
        '<meta name="twitter:title" content="Field Notes — Curated Nature Photography">',
    ):
        html = replace_once(html, tag, tag.replace("Field Notes — Curated Nature Photography", "__TITLE__"), "social title")
    for tag in (
        '<meta property="og:image" content="https://images.unsplash.com/photo-1500534623283-312aade485b7?w=1600&q=85">',
        '<meta name="twitter:image" content="https://images.unsplash.com/photo-1500534623283-312aade485b7?w=1600&q=85">',
    ):
        html = replace_once(html, tag, re.sub(r'content="[^"]*"', 'content="__OG_IMAGE_URL__"', tag), "social image")
    html = replace_once(html, '<link rel="canonical" href="https://yourdomain.com/">', '<link rel="canonical" href="__DOMAIN__/">', "canonical")
    html = replace_once(html, '<meta property="og:url" content="https://yourdomain.com/">', '<meta property="og:url" content="__DOMAIN__/">', "og url")
    html = replace_once(html, '<link rel="preconnect" href="https://images.unsplash.com">\n  ', "", "unsplash preconnect")
    html = replace_once(
        html,
        '<a class="brand" href="./" aria-label="Field Notes home">',
        '<a class="brand" href="./" aria-label="__BRAND__ home">',
        "brand aria-label",
    )
    html = replace_once(html, '<span class="brand-mark" aria-hidden="true">✳</span><span>Field Notes</span>',
                        '<span class="brand-mark" aria-hidden="true">✳</span><span>__BRAND__</span>', "brand text")
    html = replace_once(
        html,
        '<p class="eyebrow">An open visual archive · 2026 edition</p>',
        '<p class="eyebrow">__EYEBROW__</p>',
        "hero eyebrow",
    )
    html = replace_once(
        html,
        '<h1 id="page-title">Images with a sense of place.</h1>',
        '<h1 id="page-title">__H1__</h1>',
        "hero heading",
    )
    html = replace_once(
        html,
        '<p class="hero-copy">A considered collection of landscapes, quiet details, and natural light. Each photograph is catalogued with the context it deserves.</p>',
        '<p class="hero-copy">__HERO_COPY__</p>',
        "hero copy",
    )
    html = replace_once(html, '<p class="result-count">09 photographs</p>', '<p class="result-count">__COUNT__</p>', "result count")
    html = replace_once(
        html,
        '<span>© 2026 Field Notes</span><span>Made for curious eyes.</span>',
        '<span>__FOOTER__</span><span>__FOOTER_NOTE__</span>',
        "footer text",
    )

    # Empty the grid; the generator fills it.
    grid_pattern = re.compile(r'(<div class="gallery-grid">).*?(\n      </div>)', re.S)
    if len(grid_pattern.findall(html)) != 1:
        fail("could not find exactly one .gallery-grid block")
    html = grid_pattern.sub(lambda m: m.group(1) + "\n        __CARDS__" + m.group(2), html)

    html = replace_once(html, "</head>", "  __JSONLD__\n</head>", "json-ld slot")

    remaining = set(re.findall(r"__[A-Z0-9_]+__", html))
    expected = {"__TITLE__", "__DESCRIPTION__", "__DOMAIN__", "__BRAND__", "__EYEBROW__", "__H1__",
                "__HERO_COPY__", "__COUNT__", "__CARDS__", "__JSONLD__", "__FOOTER__", "__FOOTER_NOTE__",
                "__OG_IMAGE_URL__"}
    unexpected = remaining - expected
    if unexpected:
        fail("template has unknown placeholders: %s" % sorted(unexpected))
    missing = expected - remaining
    if missing:
        fail("template is missing placeholders: %s" % sorted(missing))
    if "unsplash.com" in html and "images.unsplash.com/photo-" in html:
        fail("home-page template still references hard-coded Unsplash photo URLs")
    return html


class ScriptCollector(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=False)
        self.blocks = []
        self._buffer = None

    def handle_starttag(self, tag, attrs):
        if tag == "script":
            self._buffer = []

    def handle_endtag(self, tag):
        if tag == "script" and self._buffer is not None:
            self.blocks.append("".join(self._buffer))
            self._buffer = None

    def handle_data(self, data):
        if self._buffer is not None:
            self._buffer.append(data)


def verify_script_blocks(page, expected):
    """Parse the assembled page and prove the inlined blocks survived intact."""
    collector = ScriptCollector()
    collector.feed(page)
    blocks = collector.blocks
    if len(blocks) != len(expected) + 1:
        fail("expected %d script blocks in the page, parsed %d (an inlined block was cut short)"
             % (len(expected) + 1, len(blocks)))
    if "window.SITE_TEMPLATE" not in blocks[0]:
        fail("the site-asset payload block was not parsed correctly")
    for index, (name, source) in enumerate(expected.items(), start=1):
        if blocks[index] != source:
            fail("inlined %s was not preserved verbatim (%d chars parsed, %d expected)"
                 % (name, len(blocks[index]), len(source)))


def js_string(value):
    """JSON-encode a string and make it safe inside an inline <script> block."""
    return json.dumps(value, ensure_ascii=False).replace("</", "<\\/")


def main():
    site_template = build_site_template()
    site_css = (ROOT / "styles" / "main.css").read_text(encoding="utf-8")
    site_js = (ROOT / "scripts" / "app.js").read_text(encoding="utf-8")

    shell = (SRC / "shell.html").read_text(encoding="utf-8")
    ui_css = (SRC / "ui.css").read_text(encoding="utf-8")
    exif_js = (SRC / "exif.js").read_text(encoding="utf-8")
    gen_js = (SRC / "gen.js").read_text(encoding="utf-8")
    zip_js = (SRC / "zip.js").read_text(encoding="utf-8")
    app_js = (SRC / "app.js").read_text(encoding="utf-8")

    # Guard: any literal "</script" inside an inlined block would terminate the
    # wrapping <script> element and break the produced page.
    for name, block in (("ui.css", ui_css), ("exif.js", exif_js), ("gen.js", gen_js), ("zip.js", zip_js), ("app.js", app_js)):
        if "</script" in block.lower():
            fail("inlined %s contains a literal </script sequence" % name)

    for token, value in (
        ("__UI_CSS__", ui_css),
        ("__SITE_CSS_JSON__", js_string(site_css)),
        ("__SITE_JS_JSON__", js_string(site_js)),
        ("__SITE_TEMPLATE_JSON__", js_string(site_template)),
        ("__EXIF_JS__", exif_js),
        ("__GEN_JS__", gen_js),
        ("__ZIP_JS__", zip_js),
        ("__APP_JS__", app_js),
    ):
        if shell.count(token) != 1:
            fail("shell.html should contain %s exactly once (found %d)" % (token, shell.count(token)))
        shell = shell.replace(token, value)

    verify_script_blocks(shell, {"exif.js": exif_js, "gen.js": gen_js, "zip.js": zip_js, "app.js": app_js})

    OUT.write_text(shell, encoding="utf-8")
    print("Built %s (%.1f KB)" % (OUT, OUT.stat().st_size / 1024))


if __name__ == "__main__":
    main()
