/* Pure generation helpers for Gallery Grinder.
   No DOM access — safe to unit test in Node. */
(function (root) {
  'use strict';

  const HTML_ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  const XML_ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' };
  const escapeHtml = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => HTML_ESCAPES[c]);
  const escapeXml = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => XML_ESCAPES[c]);

  function slugify(input) {
    const s = String(input == null ? '' : input)
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/\.[a-z0-9]{2,5}$/, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60)
      .replace(/-+$/g, '');
    return s || 'photograph';
  }

  function uniqueSlug(base, taken) {
    const set = taken instanceof Set ? taken : new Set(taken || []);
    let slug = base;
    let n = 2;
    while (set.has(slug)) { slug = base + '-' + n; n += 1; }
    return slug;
  }

  function titleFromSlug(slug) {
    const t = String(slug || '').replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim();
    return t ? t.charAt(0).toUpperCase() + t.slice(1) : 'Untitled photograph';
  }

  function orientationOf(image) {
    if (image.orientation === 'landscape' || image.orientation === 'portrait') return image.orientation;
    return (image.width >= image.height) ? 'landscape' : 'portrait';
  }

  const WIDTH_TABLE = { landscape: [640, 960, 1440, 1920], portrait: [480, 720, 1080, 1440] };

  function widthsFor(orientation, sourceWidth, maxWidth) {
    const cap = Math.max(1, Math.min(sourceWidth || maxWidth, maxWidth || 1920));
    let widths = (WIDTH_TABLE[orientation] || WIDTH_TABLE.landscape).filter(w => w <= cap);
    if (!widths.length) widths = [cap];
    else if (cap - widths[widths.length - 1] > 120) widths.push(cap);
    return widths;
  }

  function sizesFor(orientation) {
    return orientation === 'landscape'
      ? '(min-width: 1200px) 31vw, 100vw'
      : '(min-width: 1200px) 31vw, (min-width: 700px) 46vw, 100vw';
  }

  function countText(n) {
    const num = String(n).padStart(2, '0');
    return num + ' photograph' + (n === 1 ? '' : 's');
  }

  function planAssets(image, options) {
    options = options || {};
    const orientation = orientationOf(image);
    const webp = options.webp !== false;
    const maxWidth = options.maxWidth || 1920;
    const ext = webp ? '.webp' : '.jpg';
    const widths = widthsFor(orientation, image.width, maxWidth);
    const ratio = (image.height || 1) / (image.width || 1);
    const variants = widths.map(w => ({
      w: w,
      h: Math.max(1, Math.round(w * ratio)),
      path: 'images/' + image.slug + '-' + w + ext
    }));
    const last = variants[variants.length - 1];
    const fallback = webp
      ? { w: last.w, h: last.h, path: 'images/' + image.slug + '-' + last.w + '.jpg' }
      : last;
    return { orientation, webp, variants, fallback };
  }

  function cardMarkup(image, asset, index, opts) {
    opts = opts || {};
    const orientation = asset.orientation || orientationOf(image);
    const title = (image.title && image.title.trim()) ? image.title.trim() : titleFromSlug(image.slug);
    const location = (image.location || '').trim();
    const alt = (image.alt || '').trim();
    const delay = index * 80;
    const sizes = sizesFor(orientation);
    const caption = '<figcaption><span>' + escapeHtml(title) + '</span>' +
      (location ? '<strong>' + escapeHtml(location) + '</strong>' : '') + '</figcaption>';

    let picture;
    if (opts.mode === 'preview') {
      // data-src keeps the live site's lazy-loader in charge so the reveal
      // animation (.is-loaded) behaves exactly as it does in production.
      const dataUri = escapeHtml(opts.src || '');
      picture = '<picture><img width="' + opts.width + '" height="' + opts.height + '" data-src="' + dataUri +
        '" data-fallback="' + dataUri + '" sizes="' + sizes + '" alt="' + escapeHtml(alt) +
        '" loading="lazy" decoding="async"></picture>';
    } else {
      const main = asset.fallback;
      const img = '<img width="' + main.w + '" height="' + main.h + '" data-src="' + main.path +
        '" data-fallback="' + main.path + '" sizes="' + sizes + '" alt="' + escapeHtml(alt) +
        '" loading="lazy" decoding="async">';
      if (asset.webp) {
        const srcset = asset.variants.map(v => v.path + ' ' + v.w + 'w').join(', ');
        picture = '<picture><source type="image/webp" data-srcset="' + srcset + '">' + img + '</picture>';
      } else {
        picture = '<picture>' + img + '</picture>';
      }
    }

    return '<article class="card ' + orientation + '" style="--stagger-delay:' + delay + 'ms">' +
      '<a href="#" aria-label="View ' + escapeHtml(title) + '"><figure>' + picture + caption + '</figure></a>' +
      '</article>';
  }

  function buildCards(images, assetsById, options) {
    return images.map((image, i) => {
      const asset = assetsById[image.id] || planAssets(image, options);
      return cardMarkup(image, asset, i, options);
    }).join('\n        ');
  }

  function buildJsonLd(ctx, entries) {
    const domain = String(ctx.domain || '').replace(/\/+$/, '');
    const creator = (ctx.creator || '').trim() || ctx.brand || '';
    const data = {
      '@context': 'https://schema.org',
      '@type': 'ImageGallery',
      name: ctx.title,
      description: ctx.description,
      url: domain + '/',
      image: entries.map(e => {
        const item = {
          '@type': 'ImageObject',
          contentUrl: domain + '/images/' + e.file,
          name: e.title,
          caption: e.caption,
          width: e.width,
          height: e.height
        };
        if (e.description) item.description = e.description;
        if (e.keywords && e.keywords.length) item.keywords = e.keywords;

        const place = {};
        if (e.location) place.name = e.location;
        if (e.gps) {
          place.geo = {
            '@type': 'GeoCoordinates',
            latitude: Math.round(e.gps.latitude * 1e6) / 1e6,
            longitude: Math.round(e.gps.longitude * 1e6) / 1e6
          };
        }
        if (Object.keys(place).length) {
          place['@type'] = 'Place';
          item.contentLocation = place;
        }

        if (ctx.licenseUrl) item.license = ctx.licenseUrl;
        if (creator) item.creditText = creator;
        if (creator) item.creator = { '@type': 'Organization', name: creator };
        if (ctx.footer) item.copyrightNotice = ctx.footer;
        return item;
      })
    };
    const json = JSON.stringify(data, null, 2).replace(/</g, '\\u003c');
    // This file is inlined into an HTML page, so the closing script tag is
    // assembled at runtime; writing it literally would end the wrapper early.
    const closeScript = '</' + 'script>';
    return '<script type="application/ld+json">\n' + json + '\n  ' + closeScript;
  }

  function buildIndexHtml(template, ctx) {
    const raw = {
      TITLE: ctx.title,
      DESCRIPTION: ctx.description,
      DOMAIN: String(ctx.domain || '').replace(/\/+$/, ''),
      BRAND: ctx.brand,
      EYEBROW: ctx.eyebrow,
      H1: ctx.h1,
      HERO_COPY: ctx.heroCopy,
      COUNT: ctx.count,
      FOOTER: ctx.footer,
      FOOTER_NOTE: ctx.footerNote,
      OG_IMAGE_URL: ctx.ogImage
    };
    const safe = {};
    Object.keys(raw).forEach(k => { safe[k] = escapeHtml(raw[k]); });
    safe.CARDS = ctx.cards;
    safe.JSONLD = ctx.jsonld;
    return String(template).replace(/__([A-Z0-9_]+)__/g, (m, key) => (key in safe ? safe[key] : m));
  }

  function buildSitemap(ctx, entries) {
    const domain = String(ctx.domain || '').replace(/\/+$/, '');
    const date = ctx.date || new Date().toISOString().slice(0, 10);
    const license = (ctx.licenseUrl || '').trim();
    const body = entries.map(e => {
      const lines = [
        '    <image:image>',
        '      <image:loc>' + escapeXml(domain + '/images/' + e.file) + '</image:loc>',
        '      <image:title>' + escapeXml(e.title) + '</image:title>',
        '      <image:caption>' + escapeXml(e.caption) + '</image:caption>'
      ];
      if (e.gps) {
        const lat = Math.round(e.gps.latitude * 1e6) / 1e6;
        const lon = Math.round(e.gps.longitude * 1e6) / 1e6;
        lines.push('      <image:geo_location>' + escapeXml(lat + ', ' + lon) + '</image:geo_location>');
      }
      if (license) lines.push('      <image:license>' + escapeXml(license) + '</image:license>');
      lines.push('    </image:image>');
      return lines.join('\n');
    }).join('\n');
    return [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">',
      '  <url>',
      '    <loc>' + escapeXml(domain + '/') + '</loc>',
      '    <lastmod>' + escapeXml(date) + '</lastmod>',
      body,
      '  </url>',
      '</urlset>',
      ''
    ].join('\n');
  }

  function buildRobots(domain) {
    const clean = String(domain || '').replace(/\/+$/, '');
    return ['User-agent: *', 'Allow: /', 'Sitemap: ' + clean + '/sitemap.xml', ''].join('\n');
  }

  function buildReadme(ctx, entries) {
    const domain = String(ctx.domain || '').replace(/\/+$/, '');
    const lines = [];
    lines.push('# ' + (ctx.brand || 'Gallery') + ' — generated site');
    lines.push('');
    lines.push('Built with Gallery Grinder from ' + entries.length + ' photograph' + (entries.length === 1 ? '' : 's') + '.');
    lines.push('');
    lines.push('## Folder structure');
    lines.push('');
    lines.push('```');
    lines.push('index.html');
    lines.push('robots.txt');
    lines.push('sitemap.xml');
    lines.push('styles/main.css');
    lines.push('scripts/app.js');
    lines.push('images/');
    lines.push('  <slug>-<width>.webp   responsive image variants');
    lines.push('  <slug>-<width>.jpg    JPEG fallback used as the <img> source');
    if (ctx.includeOriginals) lines.push('  originals/            untouched files exactly as uploaded');
    lines.push('```');
    lines.push('');
    lines.push('## Publishing');
    lines.push('');
    lines.push('1. Upload the whole folder to your host so that `index.html` sits at the site root.');
    lines.push('2. Make sure the `images/`, `styles/`, and `scripts/` folders are uploaded with it.');
    lines.push('3. Replace `' + domain + '` in `sitemap.xml`, `robots.txt`, and the canonical/Open Graph tags if your domain differs.');
    lines.push('4. Submit `sitemap.xml` in Google Search Console.');
    if (ctx.licenseUrl) {
      lines.push('5. Licence declared in the image sitemap and structured data: ' +
        (ctx.licenseName ? ctx.licenseName + ' — ' : '') + ctx.licenseUrl);
    }
    lines.push('');
    lines.push('## Photographs');
    lines.push('');
    entries.forEach((e, i) => {
      lines.push((i + 1) + '. **' + e.title + '**' + (e.location ? ' — ' + e.location : ''));
      if (e.caption) lines.push('   - Alt text: ' + e.caption);
      if (e.description) lines.push('   - Description: ' + e.description);
      if (e.keywords && e.keywords.length) lines.push('   - Keywords: ' + e.keywords.join(', '));
      if (e.gps) lines.push('   - Coordinates: ' + e.gps.latitude.toFixed(5) + ', ' + e.gps.longitude.toFixed(5));
      lines.push('   - Files: `' + e.files.join('`, `') + '`');
    });
    lines.push('');
    lines.push('No frameworks, no build step, no tracking. Files are plain HTML, CSS, and JavaScript.');
    lines.push('');
    return lines.join('\n');
  }

  const api = {
    escapeHtml, escapeXml, slugify, uniqueSlug, titleFromSlug, orientationOf,
    widthsFor, sizesFor, countText, planAssets, cardMarkup, buildCards,
    buildJsonLd, buildIndexHtml, buildSitemap, buildRobots, buildReadme
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Gen = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
