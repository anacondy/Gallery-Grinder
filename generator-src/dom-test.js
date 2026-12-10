/* DOM smoke test for gallery-generator.html using jsdom.
   Canvas is unavailable in jsdom, so raster export is expected to fail;
   everything else (state, UI, code generation) is exercised. */
const fs = require('fs');
const path = require('path');

let JSDOM;
try {
  ({ JSDOM } = require('jsdom'));
} catch (error) {
  if (error.code !== 'MODULE_NOT_FOUND' || !error.message.includes('jsdom')) throw error;
  console.log('SKIP DOM checks: jsdom is not installed');
  process.exit(0);
}

const html = fs.readFileSync(path.join(__dirname, '..', 'gallery-generator.html'), 'utf8');
const errors = [];

const dom = new JSDOM(html, {
  runScripts: 'dangerously',
  pretendToBeVisual: true,
  beforeParse(window) {
    window.console.error = (...args) => errors.push('console.error: ' + args.join(' '));
    window.console.warn = () => {};
    // Never-resolving/dropped dialogs
    window.confirm = () => true;
    window.alert = () => {};
    window.URL.createObjectURL = () => 'blob:stub';
    window.URL.revokeObjectURL = () => {};
    // Deterministic image decoding
    window.createImageBitmap = async file => {
      const name = (file && file.name) || '';
      return /portrait|tall/i.test(name)
        ? { width: 1200, height: 1600, close() {} }
        : { width: 3000, height: 2000, close() {} };
    };
    window.navigator.clipboard = { writeText: async () => {} };
  }
});

const { window } = dom;
const doc = window.document;
const $ = sel => doc.querySelector(sel);
const wait = ms => new Promise(r => setTimeout(r, ms));

function addFile(name, type, bytes) {
  const input = $('#input-images');
  const file = new window.File([bytes || new Uint8Array([1, 2, 3, 4])], name, { type: type || 'image/jpeg' });
  Object.defineProperty(input, 'files', { value: [file], configurable: true });
  input.dispatchEvent(new window.Event('change', { bubbles: true }));
}

function addFilesSync(list) {
  const input = $('#input-images');
  const files = list.map(item => new window.File([item.bytes], item.name, { type: item.type }));
  Object.defineProperty(input, 'files', { value: files, configurable: true });
  input.dispatchEvent(new window.Event('change', { bubbles: true }));
}

const fixture = name => new Uint8Array(fs.readFileSync(path.join(__dirname, 'fixtures', name)));

function setField(shotIndex, field, value) {
  const shot = doc.querySelectorAll('.shot')[shotIndex];
  const input = shot.querySelector('[data-f="' + field + '"]');
  input.value = value;
  input.dispatchEvent(new window.Event('input', { bubbles: true }));
}

const checks = [];
const check = (name, ok, detail) => checks.push({ name, ok: !!ok, detail });

(async () => {
  await wait(900); // boot() waits up to 600ms on the WebP probe

  check('booted with empty state', $('#image-count').textContent.trim() === '0 photographs', $('#image-count').textContent);
  check('empty-gallery issues shown', /Add at least one photograph/.test($('#issues').textContent));
  check('preview srcdoc rendered', ($('#preview').srcdoc || '').includes('gallery-grid'));
  check('empty preview has no leftover tokens', !/__[A-Z0-9_]+__/.test($('#preview').srcdoc || ''));

  addFile('Coast At Dusk.jpg');
  addFile('portrait-tall-forest.png', 'image/png');
  await wait(400);

  const shots = doc.querySelectorAll('.shot');
  check('two shots rendered', shots.length === 2, shots.length);
  check('landscape badge detected', /3000×2000 · landscape/.test(shots[0].textContent), shots[0].textContent.slice(0, 80));
  check('portrait badge detected', /1200×1600 · portrait/.test(shots[1].textContent), shots[1].textContent.slice(0, 80));
  check('slug generated', shots[0].querySelector('[data-f="slug"]').value === 'coast-at-dusk', shots[0].querySelector('[data-f="slug"]').value);
  check('title auto-filled', shots[0].querySelector('[data-f="title"]').value === 'Coast at dusk');

  setField(0, 'title', 'Last light & Salt');
  setField(0, 'alt', 'Warm sunset over a calm stretch of Pacific coastline');
  setField(0, 'location', 'Oregon, USA');
  setField(1, 'title', 'Forest in fog');
  setField(1, 'alt', 'Tall pines fading into silver morning mist');
  setField(1, 'location', 'Black Forest, Germany');
  await wait(800);

  $('#tabs .tab[data-tab="html"]').dispatchEvent(new window.Event('click', { bubbles: true }));
  await wait(200);
  const generated = $('#code').textContent;
  check('html tab generated', generated.length > 500, generated.length);
  check('no leftover tokens', !/__[A-Z0-9_]+__/.test(generated));
  check('landscape card in html', /class="card landscape"/.test(generated));
  check('portrait card in html', /class="card portrait"/.test(generated));
  check('ampersand escaped', generated.includes('Last light &amp; Salt'));
  check('variants wired to generated image paths', /data-src="images\/coast-at-dusk-\d+\.(jpg|webp)"/.test(generated), (generated.match(/data-src="images\/[^"]{0,60}/) || [])[0]);
  check('jpeg fallback present', /data-src="images\/coast-at-dusk-\d+\.jpg"/.test(generated));
  check('figcaption uses title + location', /<figcaption><span>Forest in fog<\/span><strong>Black Forest, Germany<\/strong>/.test(generated));
  check('count text updated', generated.includes('02 photographs'), (generated.match(/\d\d photographs/) || [])[0]);
  check('json-ld gallery present', generated.includes('"@type": "ImageGallery"'));

  $('#tabs .tab[data-tab="sitemap"]').dispatchEvent(new window.Event('click', { bubbles: true }));
  await wait(150);
  const sitemap = $('#code').textContent;
  check('sitemap entries', (sitemap.match(/<image:image>/g) || []).length === 2, (sitemap.match(/<image:image>/g) || []).length);
  check('sitemap escapes ampersand', sitemap.includes('Last light &amp; Salt'));

  $('#tabs .tab[data-tab="robots"]').dispatchEvent(new window.Event('click', { bubbles: true }));
  await wait(120);
  check('robots generated', /Sitemap: https:\/\/yourdomain\.com\/sitemap\.xml/.test($('#code').textContent));

  $('#tabs .tab[data-tab="readme"]').dispatchEvent(new window.Event('click', { bubbles: true }));
  await wait(120);
  check('readme generated', $('#code').textContent.includes('# Field Notes — generated site'));

  // settings change propagates
  const brand = $('[data-set="brand"]');
  brand.value = 'Salt & Stone';
  brand.dispatchEvent(new window.Event('input', { bubbles: true }));
  await wait(800);
  $('#tabs .tab[data-tab="html"]').dispatchEvent(new window.Event('click', { bubbles: true }));
  await wait(200);
  check('brand setting applied', $('#code').textContent.includes('Salt &amp; Stone'), ($('#code').textContent.match(/<span>Salt[^<]*<\/span>/) || [])[0]);

  // bulk alt fill on a fresh empty-alt image
  addFile('Another Wide Shot.jpg');
  await wait(350);
  doc.querySelector('[data-bulk="alt"]').dispatchEvent(new window.Event('click', { bubbles: true }));
  await wait(300);
  const altValue = doc.querySelectorAll('.shot')[2].querySelector('[data-f="alt"]').value;
  check('bulk alt fill works', altValue === 'Another wide shot', altValue);

  // ---- multi-select + automatic EXIF extraction ----
  const before = doc.querySelectorAll('.shot').length;
  addFilesSync([
    { name: 'exif-landscape.jpg', type: 'image/jpeg', bytes: fixture('exif-landscape.jpg') },
    { name: 'exif-portrait.jpg', type: 'image/jpeg', bytes: fixture('exif-portrait.jpg') }
  ]);
  await wait(700);
  const afterShots = doc.querySelectorAll('.shot');
  check('multiple files added in one selection', afterShots.length === before + 2, afterShots.length);
  check('earlier photographs preserved', before >= 2);

  const landscapeShot = afterShots[afterShots.length - 2];
  const portraitShot = afterShots[afterShots.length - 1];
  const chipsText = landscapeShot.querySelector('.shot-meta').textContent;
  check('camera data chips rendered', /Canon EOS R5/.test(chipsText) && /f\/8/.test(chipsText) && /1\/250 s/.test(chipsText), chipsText.slice(0, 120));
  check('gps chip flagged', !!landscapeShot.querySelector('.meta-chip.gps'), chipsText.slice(0, 160));
  const autoDescription = landscapeShot.querySelector('[data-f="description"]').value;
  check('description auto-written from EXIF', autoDescription ===
    'Photographed on a Canon EOS R5 with a RF24-70mm F2.8 L IS USM at 35 mm, f/8, 1/250 s, ISO 100, on 12 March 2024. Recorded at 35.3607° N, 138.7265° E.',
    autoDescription);
  check('second file auto-described too', /Apple iPhone 15 Pro/.test(portraitShot.querySelector('[data-f="description"]').value));
  check('tags field available', !!landscapeShot.querySelector('[data-f="tags"]'));
  check('use-photo-data button present', !!landscapeShot.querySelector('[data-act="describe"]'));

  // keywords flow into the generated structured data
  const tagsInput = landscapeShot.querySelector('[data-f="tags"]');
  tagsInput.value = 'mountains, sunrise, japan';
  tagsInput.dispatchEvent(new window.Event('input', { bubbles: true }));
  await wait(700);
  $('#tabs .tab[data-tab="html"]').dispatchEvent(new window.Event('click', { bubbles: true }));
  await wait(250);
  const withTags = $('#code').textContent;
  check('keywords written into JSON-LD', withTags.includes('"mountains"') && withTags.includes('"sunrise"'));
  check('exif coordinates written into JSON-LD', withTags.includes('"latitude": 35.360667'), (withTags.match(/"latitude": [\d.]+/) || [])[0]);
  check('licence written into JSON-LD', withTags.includes('"license": "https://creativecommons.org/licenses/by/4.0/"'));

  $('#tabs .tab[data-tab="sitemap"]').dispatchEvent(new window.Event('click', { bubbles: true }));
  await wait(250);
  check('sitemap has geo_location + licence', /<image:geo_location>35\.360667, 138\.7265</.test($('#code').textContent) && $('#code').textContent.includes('<image:license>'));

  // reorder + remove
  doc.querySelectorAll('.shot')[2].querySelector('[data-act="up"]').dispatchEvent(new window.Event('click', { bubbles: true }));
  await wait(250);
  check('reorder works', doc.querySelectorAll('.shot')[1].querySelector('[data-f="slug"]').value === 'another-wide-shot');
  const countBeforeRemove = doc.querySelectorAll('.shot').length;
  doc.querySelectorAll('.shot')[1].querySelector('[data-act="remove"]').dispatchEvent(new window.Event('click', { bubbles: true }));
  await wait(250);
  check('remove works', doc.querySelectorAll('.shot').length === countBeforeRemove - 1, doc.querySelectorAll('.shot').length);

  const failed = checks.filter(c => !c.ok);
  checks.forEach(c => console.log((c.ok ? 'PASS  ' : 'FAIL  ') + c.name + (c.ok || !c.detail ? '' : '  →  ' + c.detail)));
  console.log('\nunexpected console.error calls:', errors.length);
  errors.slice(0, 6).forEach(e => console.log('  ' + e));
  console.log(failed.length ? '\n' + failed.length + ' CHECK(S) FAILED' : '\nALL DOM CHECKS PASSED');
  process.exit(failed.length ? 1 : 0);
})().catch(err => { console.error('TEST CRASH:', err); process.exit(2); });
