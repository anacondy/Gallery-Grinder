/* Integration test: the *exported* index.html must behave like the live site.
   Templates + generated cards, with CSS/JS inlined so jsdom can run it. */
const fs = require('fs');
const Gen = require('./gen.js');
const { template, css, js } = require('./test-assets.js');

let JSDOM;
try {
  ({ JSDOM } = require('jsdom'));
} catch (error) {
  if (error.code !== 'MODULE_NOT_FOUND' || !error.message.includes('jsdom')) throw error;
  console.log('SKIP export checks: jsdom is not installed');
  process.exit(0);
}

const images = [
  { id: 'a', slug: 'coast-at-dusk', title: 'Coast at dusk', alt: 'Warm sunset over a calm Pacific coastline', location: 'Oregon, USA', description: '', width: 3000, height: 1688, orientation: 'auto' },
  { id: 'b', slug: 'pine-mist', title: 'Pine mist', alt: 'Tall pines fading into silver morning mist', location: 'Black Forest, Germany', description: '', width: 1600, height: 2400, orientation: 'auto' },
  { id: 'c', slug: 'square', title: 'Square frame', alt: 'A square portrait frame of a fern', location: 'Olympic Peninsula, USA', description: '', width: 1200, height: 1200, orientation: 'portrait' }
];
const plans = {};
images.forEach(img => { plans[img.id] = Gen.planAssets(img, { webp: true, maxWidth: 1920 }); });

const ctx = {
  brand: 'Field Notes', title: 'Field Notes — Curated Nature Photography', description: 'Test.',
  domain: 'https://example.com', eyebrow: 'An open archive', h1: 'Images with a place.',
  heroCopy: 'Copy.', footer: '© 2026 Field Notes', footerNote: 'Made for curious eyes.',
  count: Gen.countText(images.length)
};

let html = Gen.buildIndexHtml(template, Object.assign({}, ctx, {
  cards: Gen.buildCards(images, plans, { webp: true, maxWidth: 1920 }),
  jsonld: Gen.buildJsonLd(ctx, images.map(img => ({
    title: img.title, caption: img.alt, description: '', location: img.location,
    width: plans[img.id].fallback.w, height: plans[img.id].fallback.h,
    file: plans[img.id].fallback.path.replace(/^images\//, '')
  }))),
  ogImage: 'https://example.com/images/coast-at-dusk-1920.jpg'
}));

html = html
  .replace('<link rel="stylesheet" href="styles/main.css">', '<style>' + css + '</style>')
  .replace('<script src="scripts/app.js" defer></script>', '')
  .replace('</body>', '<script>' + js + '<' + '/script>\n</body>');

const errors = [];
const dom = new JSDOM(html, {
  url: 'https://example.com/',
  runScripts: 'dangerously',
  pretendToBeVisual: true,
  beforeParse(window) {
    window.console.error = (...a) => errors.push(a.join(' '));
    window.IntersectionObserver = class {
      constructor(cb) { this.cb = cb; }
      observe(el) { this.cb([{ target: el, isIntersecting: true }], this); }
      unobserve() {}
      disconnect() {}
    };
    try { window.localStorage.clear(); } catch (e) {}
    // jsdom has no innerText; the site's lightbox caption uses it.
    Object.defineProperty(window.HTMLElement.prototype, 'innerText', {
      configurable: true,
      get() { return this.textContent; },
      set(value) { this.textContent = value; }
    });
  }
});

const { window } = dom;
const doc = window.document;
const checks = [];
const check = (name, ok, detail) => checks.push({ name, ok: !!ok, detail });

(async () => {
  await new Promise(r => setTimeout(r, 120));

  check('all cards rendered', doc.querySelectorAll('.card').length === 3, doc.querySelectorAll('.card').length);
  check('landscape card is 16:9 classed', doc.querySelectorAll('.card.landscape').length === 1, doc.querySelectorAll('.card.landscape').length);
  check('portrait card classed', doc.querySelectorAll('.card.portrait').length === 2, doc.querySelectorAll('.card.portrait').length);
  check('lazy loader replaced data-src', [...doc.querySelectorAll('.card img')].every(img => !img.hasAttribute('data-src') && img.src.includes('/images/')));
  check('webp sources resolved', [...doc.querySelectorAll('picture source')].every(s => (s.getAttribute('srcset') || '').includes('.webp')), [...doc.querySelectorAll('picture source')].map(s => s.getAttribute('srcset')).slice(0, 1));
  check('cards revealed', [...doc.querySelectorAll('.card')].every(card => card.classList.contains('is-visible')));
  check('hero + brand substituted', doc.querySelector('.brand span:last-child').textContent === 'Field Notes' && doc.querySelector('#page-title').textContent === 'Images with a place.');
  check('count reflects images', doc.querySelector('.result-count').textContent.trim() === '03 photographs', doc.querySelector('.result-count').textContent);

  // filters
  const portraitBtn = [...doc.querySelectorAll('.filter-btn')].find(b => b.dataset.filter === 'portrait');
  portraitBtn.dispatchEvent(new window.Event('click', { bubbles: true }));
  const filtered = [...doc.querySelectorAll('.card')].filter(c => c.classList.contains('is-filtered'));
  check('portrait filter hides landscape cards', filtered.length === 1, filtered.length);
  check('filter keeps portrait cards visible', [...doc.querySelectorAll('.card.portrait')].every(c => !c.classList.contains('is-filtered')));

  // lightbox
  doc.querySelector('.filter-btn[data-filter="all"]').dispatchEvent(new window.Event('click', { bubbles: true }));
  doc.querySelectorAll('.card a')[1].dispatchEvent(new window.Event('click', { bubbles: true }));
  const box = doc.querySelector('.lightbox');
  check('lightbox opens on card click', box.hidden === false);
  check('lightbox caption filled', /Pine mist/.test(doc.querySelector('.lightbox-caption').textContent), doc.querySelector('.lightbox-caption').textContent);
  check('filmstrip built', doc.querySelectorAll('.filmstrip button').length === 3, doc.querySelectorAll('.filmstrip button').length);

  doc.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'f', bubbles: true }));
  check('F toggles filmstrip', box.classList.contains('show-filmstrip'));
  doc.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
  check('arrow navigation moves', doc.querySelector('.lightbox-caption').textContent.includes('Square frame'), doc.querySelector('.lightbox-caption').textContent);
  doc.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  check('escape closes', box.hidden === true);

  // theme
  const toggle = doc.querySelector('.theme-toggle');
  toggle.dispatchEvent(new window.Event('click', { bubbles: true }));
  check('theme toggles to dark', doc.documentElement.dataset.theme === 'dark', doc.documentElement.dataset.theme);
  check('theme click is not broken by script order', doc.documentElement.style.colorScheme === 'dark');

  const failed = checks.filter(c => !c.ok);
  checks.forEach(c => console.log((c.ok ? 'PASS  ' : 'FAIL  ') + c.name + (c.ok || !c.detail ? '' : '  →  ' + c.detail)));
  console.log('\nconsole errors:', errors.length ? errors.slice(0, 5) : 'none');
  console.log(failed.length ? '\n' + failed.length + ' CHECK(S) FAILED' : '\nALL EXPORT CHECKS PASSED');
  process.exit(failed.length ? 1 : 0);
})().catch(err => { console.error('TEST CRASH:', err); process.exit(2); });
