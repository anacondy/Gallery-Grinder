/* Node smoke test: builds a full site package from the pure helpers and
   verifies the archive with Python's zipfile module afterwards. */
const fs = require('fs');
const path = require('path');
const Gen = require('./gen.js');
const Zip = require('./zip.js');
const { template, css, js } = require('./test-assets.js');

const images = [
  { id: 'a', slug: 'coast-at-dusk', title: 'Coast at dusk', alt: 'Warm sunset over a calm Pacific coastline', location: 'Oregon, USA', description: 'Evening light.', width: 3000, height: 1688, orientation: 'auto' },
  { id: 'b', slug: 'pine-forest-mist', title: 'Pine forest mist', alt: 'Tall pines fading into silver morning mist', location: 'Black Forest, Germany', description: '', width: 1600, height: 2400, orientation: 'auto' },
  { id: 'c', slug: 'portrait-sq', title: 'Square & test', keywords: ['lavender', 'dusk'], gps: { latitude: 43.9298, longitude: 5.0401 }, alt: 'A square frame with an ampersand & a <tag>', location: 'Somewhere & Elsewhere', description: '', width: 900, height: 900, orientation: 'portrait' }
];

const plans = {};
images.forEach(img => { plans[img.id] = Gen.planAssets(img, { webp: true, maxWidth: 1920 }); });

const ctx = {
  brand: 'Field Notes & Co', title: 'Field Notes — Curated Nature Photography',
  description: 'A description with an ampersand & angle <brackets>.',
  domain: 'https://example.com/', eyebrow: 'An open archive', h1: 'Images with a place.',
  heroCopy: 'Copy.', footer: '© 2026 Field Notes & Co', footerNote: 'Made for curious eyes.',
  count: Gen.countText(images.length),
  licenseName: 'CC BY 4.0', licenseUrl: 'https://creativecommons.org/licenses/by/4.0/', creator: 'Field Notes'
};

const entries = images.map(img => {
  const plan = plans[img.id];
  const file = plan.fallback.path.replace(/^images\//, '');
  return {
    title: img.title, caption: img.alt, description: img.description, location: img.location,
    keywords: img.keywords || [],
    gps: img.gps || null,
    width: plan.fallback.w, height: plan.fallback.h, file,
    files: plan.variants.map(v => v.path.replace(/^images\//, '')).concat([file]), slug: img.slug
  };
});

const cards = Gen.buildCards(images, plans, { webp: true, maxWidth: 1920 });
const html = Gen.buildIndexHtml(template, Object.assign({}, ctx, {
  cards, jsonld: Gen.buildJsonLd(ctx, entries), ogImage: ctx.domain.replace(/\/+$/, '') + '/images/' + entries[0].file
}));
const sitemap = Gen.buildSitemap(ctx, entries);
const robots = Gen.buildRobots(ctx.domain);
const readme = Gen.buildReadme(Object.assign({}, ctx, { includeOriginals: true }), entries);

const checks = [];
const check = (name, condition, detail) => { checks.push({ name, ok: !!condition, detail }); };

check('no leftover placeholders in index.html', !/__[A-Z0-9_]+__/.test(html), (html.match(/__[A-Z0-9_]+__/g) || []).join(', '));
check('title substituted', html.includes('<title>Field Notes — Curated Nature Photography</title>'));
check('description escaped in meta', html.includes('ampersand &amp; angle &lt;brackets&gt;'));
check('landscape card class', /class="card landscape"/.test(html));
check('portrait card class', /class="card portrait"/.test(html));
check('16:9 webp srcset present', /source type="image\/webp" data-srcset="images\/coast-at-dusk-640\.webp 640w/.test(html));
check('jpeg fallback img', /data-src="images\/coast-at-dusk-1920\.jpg"/.test(html));
check('alt text escaped', html.includes('ampersand &amp; a &lt;tag&gt;'));
check('json-ld present', html.includes('application/ld+json') && html.includes('"@type": "ImageGallery"'));
check('json-ld cannot break out of script', !html.includes('</script>\n') || html.split('application/ld+json')[1].split('</script>')[0].indexOf('<') === -1);
check('stagger delays increment', html.includes('--stagger-delay:0ms') && html.includes('--stagger-delay:160ms'));
check('sitemap escaped', sitemap.includes('ampersand &amp; a &lt;tag&gt;') && !sitemap.includes('& a <tag>'));
check('sitemap title escaped', sitemap.includes('<image:title>Square &amp; test</image:title>'));
check('json-ld carries licence', html.includes('"license": "https://creativecommons.org/licenses/by/4.0/"'));
check('json-ld carries credit + creator', html.includes('"creditText": "Field Notes"') && html.includes('"creator"'));
check('json-ld carries keywords', html.includes('"keywords": [\n        "lavender",\n        "dusk"'));
check('json-ld carries geo coordinates', html.includes('"@type": "GeoCoordinates"') && html.includes('"latitude": 43.9298'));
check('json-ld carries place name', html.includes('"contentLocation"') && html.includes('"name": "Somewhere & Elsewhere"'));
check('sitemap carries geo_location', sitemap.includes('<image:geo_location>43.9298, 5.0401</image:geo_location>'), (sitemap.match(/<image:geo_location>[^<]*/) || [])[0]);
check('sitemap carries licence', (sitemap.match(/<image:license>https:\/\/creativecommons.org\/licenses\/by\/4.0\/<\/image:license>/g) || []).length === images.length);
check('readme lists licence', readme.includes('Licence declared in the image sitemap'));
check('sitemap has image entries', (sitemap.match(/<image:image>/g) || []).length === images.length);
check('robots uses clean domain', robots.includes('Sitemap: https://example.com/sitemap.xml'));
check('readme mentions originals', readme.includes('originals/'));
check('widths scale down for small source', plans.c.variants.every(v => v.w <= 900), JSON.stringify(plans.c.variants.map(v => v.w)));
check('landscape width ladder', JSON.stringify(plans.a.variants.map(v => v.w)) === '[640,960,1440,1920]', JSON.stringify(plans.a.variants.map(v => v.w)));
check('portrait width ladder adds native width', JSON.stringify(plans.b.variants.map(v => v.w)) === '[480,720,1080,1440,1600]', JSON.stringify(plans.b.variants.map(v => v.w)));
const previewCard = Gen.cardMarkup(images[0], plans.a, 0, { mode: 'preview', src: 'data:image/webp;base64,AAAA', width: 960, height: 540 });
check('preview keeps lazy-loader contract', previewCard.includes('data-src="data:image/webp;base64,AAAA"') && !previewCard.includes(' src='), previewCard.slice(0, 160));
check('preview card keeps orientation class', previewCard.includes('class="card landscape"'));
check('slugify strips accents and junk', Gen.slugify('Café de l’Été 2026!!.JPG') === 'cafe-de-l-ete-2026', Gen.slugify('Café de l’Été 2026!!.JPG'));
check('uniqueSlug dedupes', Gen.uniqueSlug('coast', new Set(['coast'])) === 'coast-2');

/* Build the archive: text files + fake binary image payloads. */
const encoder = new TextEncoder();
const fake = tag => new Uint8Array(2048).fill(7).map((v, i) => (v + i + tag.length) & 0xFF);
const files = [
  { path: 'index.html', data: encoder.encode(html) },
  { path: 'styles/main.css', data: encoder.encode(css) },
  { path: 'scripts/app.js', data: encoder.encode(js) },
  { path: 'robots.txt', data: encoder.encode(robots) },
  { path: 'sitemap.xml', data: encoder.encode(sitemap) },
  { path: 'README.md', data: encoder.encode(readme) }
];
const seen = new Set(files.map(f => f.path));
images.forEach((img, i) => {
  const plan = plans[img.id];
  plan.variants.forEach((variant, j) => {
    if (seen.has(variant.path)) return;
    seen.add(variant.path);
    files.push({ path: variant.path, data: fake(img.slug + j) });
  });
  files.push({ path: plan.fallback.path, data: fake('jpg' + i) });
  files.push({ path: 'images/originals/' + img.slug + '.jpg', data: fake('orig' + i) });
});

(async () => {
  const blob = Zip.zipSync(files);
  const buffer = Buffer.from(await blob.arrayBuffer());
  const scratch = path.join(__dirname, '..', 'tmp');
  fs.mkdirSync(scratch, { recursive: true });
  fs.writeFileSync(path.join(scratch, 'site-package.zip'), buffer);
  fs.writeFileSync(path.join(scratch, 'site-index.html'), html);
  fs.writeFileSync(path.join(scratch, 'site-sitemap.xml'), sitemap);

  const failed = checks.filter(c => !c.ok);
  checks.forEach(c => console.log((c.ok ? 'PASS  ' : 'FAIL  ') + c.name + (c.ok || !c.detail ? '' : '  →  ' + c.detail)));
  console.log('\nfiles in archive:', files.length, '| zip size:', (buffer.length / 1024).toFixed(1), 'KB');
  console.log(failed.length ? '\n' + failed.length + ' CHECK(S) FAILED' : '\nALL CHECKS PASSED');
  process.exit(failed.length ? 1 : 0);
})();
