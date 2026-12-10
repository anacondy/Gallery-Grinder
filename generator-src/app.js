/* Gallery Grinder — UI + image pipeline.
   Uses Gen (pure helpers) and Zip (store-only zip writer). */
(function () {
  'use strict';

  const Gen = window.Gen;
  const Zip = window.Zip;
  const $ = (sel, scope) => (scope || document).querySelector(sel);
  const $$ = (sel, scope) => Array.from((scope || document).querySelectorAll(sel));

  const DEFAULTS = {
    brand: 'Field Notes',
    title: 'Field Notes — Curated Nature Photography',
    description: 'Discover richly described landscape, botanical, and outdoor photographs curated for visual search and curious humans.',
    domain: 'https://yourdomain.com',
    eyebrow: 'An open visual archive · 2026 edition',
    h1: 'Images with a sense of place.',
    heroCopy: 'A considered collection of landscapes, quiet details, and natural light. Each photograph is catalogued with the context it deserves.',
    footer: '© 2026 Field Notes',
    footerNote: 'Made for curious eyes.',
    licenseName: 'CC BY 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
    creator: '',
    autoDescribe: true,
    maxWidth: 1920,
    webpQuality: 0.82,
    includeOriginals: true
  };

  const state = { settings: Object.assign({}, DEFAULTS), images: [] };
  const outputs = { html: '', css: '', js: '', sitemap: '', robots: '', readme: '' };

  let webpSupport = true;
  let currentTab = 'preview';
  let lastPreviewHtml = '';
  let previewToken = 0;
  let idCounter = 0;
  const previewCache = new Map();

  const statusEl = $('#status');
  const toastEl = $('#toast');

  /* ------------------------------------------------------------------ utils */
  const tick = () => new Promise(r => setTimeout(r, 0));
  const newId = () => 'img-' + (++idCounter) + '-' + Math.random().toString(36).slice(2, 7);
  const formatBytes = n => {
    if (!n) return '0 KB';
    if (n < 1024 * 1024) return (n / 1024).toFixed(0) + ' KB';
    return (n / 1024 / 1024).toFixed(1) + ' MB';
  };
  const setStatus = text => { statusEl.textContent = text; };

  let toastTimer = null;
  function toast(message) {
    toastEl.textContent = message;
    toastEl.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { toastEl.hidden = true; }, 4200);
  }

  function saveBlob(blob, name) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }

  /* --------------------------------------------------------------- settings */
  function applySettingsToForm() {
    $$('[data-set]').forEach(el => {
      const key = el.dataset.set;
      let value = state.settings[key];
      if (key === 'includeOriginals' || key === 'autoDescribe') value = value ? 'yes' : 'no';
      el.value = value;
    });
    $('#qualityOut').textContent = Number(state.settings.webpQuality).toFixed(2);
  }

  function readSettingsFromForm() {
    $$('[data-set]').forEach(el => {
      const key = el.dataset.set;
      let value = el.value;
      if (key === 'maxWidth' || key === 'webpQuality') value = Number(value);
      else if (key === 'includeOriginals' || key === 'autoDescribe') value = value === 'yes';
      state.settings[key] = value;
      if (key === 'webpQuality') $('#qualityOut').textContent = Number(value).toFixed(2);
    });
  }

  /* ----------------------------------------------------------------- images */
  function loadBitmap(file) {
    if ('createImageBitmap' in window) {
      return createImageBitmap(file).catch(() => loadViaImage(file));
    }
    return loadViaImage(file);
  }

  function loadViaImage(file) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Could not decode ' + file.name)); };
      img.src = url;
    });
  }

  async function readPhotoMetadata(file) {
    if (!window.Exif) return null;
    try {
      const head = await file.slice(0, 512 * 1024).arrayBuffer();
      return window.Exif.extract(head);
    } catch (err) {
      return null;
    }
  }

  async function decodeDimensions(file) {
    const bitmap = await loadBitmap(file);
    const dims = { w: bitmap.width || bitmap.naturalWidth, h: bitmap.height || bitmap.naturalHeight };
    if (bitmap.close) bitmap.close();
    return dims;
  }

  async function addFiles(fileList) {
    const files = Array.from(fileList || []).filter(f => /^image\//.test(f.type));
    if (!files.length) { toast('No supported image files were found in that drop.'); return; }
    const failed = [];
    let added = 0;
    for (const file of files) {
      try {
        const dims = await decodeDimensions(file);
        if (!dims.w || !dims.h) throw new Error('empty');
        const meta = await readPhotoMetadata(file);
        const taken = new Set(state.images.map(i => i.slug));
        const slug = Gen.uniqueSlug(Gen.slugify(file.name), taken);
        state.images.push({
          id: newId(),
          fileName: file.name,
          file: file,
          objectUrl: URL.createObjectURL(file),
          width: dims.w,
          height: dims.h,
          orientation: 'auto',
          slug: slug,
          title: Gen.titleFromSlug(slug),
          alt: '',
          location: '',
          description: (state.settings.autoDescribe && meta && window.Exif) ? window.Exif.describe(meta) : '',
          tags: '',
          meta: meta
        });
        added += 1;
      } catch (err) {
        failed.push(file.name);
      }
    }
    if (added) {
      renderShots();
      scheduleRebuild(60);
      autosave();
      setStatus('Added ' + added + ' photograph' + (added === 1 ? '' : 's'));
    }
    if (failed.length) {
      toast(failed.length + ' file(s) could not be decoded (' + failed.join(', ') + '). Convert them to JPG, PNG, or WebP first.');
    }
  }

  function field(labelText, key, kind, image) {
    const wrap = document.createElement('label');
    wrap.className = 'field';
    wrap.style.margin = '0';
    const label = document.createElement('span');
    label.textContent = labelText;
    const input = kind === 'textarea' ? document.createElement('textarea') : document.createElement('input');
    if (kind !== 'textarea') input.type = 'text';
    if (kind === 'textarea') input.rows = 2;
    input.dataset.f = key;
    input.value = image[key] || '';
    wrap.append(label, input);
    return wrap;
  }

  function orientationField(image, detected) {
    const wrap = document.createElement('label');
    wrap.className = 'field';
    wrap.style.margin = '0';
    const label = document.createElement('span');
    label.textContent = 'Orientation';
    const select = document.createElement('select');
    select.dataset.f = 'orientation';
    [['auto', 'Auto — ' + detected], ['landscape', 'Landscape 16:9'], ['portrait', 'Portrait 4:3']].forEach(pair => {
      const option = document.createElement('option');
      option.value = pair[0];
      option.textContent = pair[1];
      select.append(option);
    });
    select.value = image.orientation || 'auto';
    wrap.append(label, select);
    return wrap;
  }

  function iconButton(glyph, label, action, disabled) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'icon-btn' + (action === 'remove' ? ' del' : '');
    btn.textContent = glyph;
    btn.title = label;
    btn.setAttribute('aria-label', label);
    btn.dataset.act = action;
    btn.disabled = !!disabled;
    return btn;
  }

  function renderShots() {
    const list = $('#shot-list');
    list.textContent = '';

    if (!state.images.length) {
      const empty = document.createElement('p');
      empty.className = 'empty';
      empty.textContent = 'No photographs yet — drop images above to start grinding.';
      list.append(empty);
      $('#image-count').textContent = '0 photographs';
      renderIssues();
      return;
    }

    state.images.forEach((image, index) => {
      const detected = (image.width >= image.height) ? 'landscape' : 'portrait';
      const shot = document.createElement('article');
      shot.className = 'shot' + ((!image.alt.trim() || !image.title.trim()) ? ' needs-work' : '');
      shot.dataset.id = image.id;

      const thumb = document.createElement('div');
      thumb.className = 'shot-thumb';
      const thumbImg = document.createElement('img');
      thumbImg.src = image.objectUrl;
      thumbImg.alt = '';
      const badge = document.createElement('span');
      badge.className = 'badge';
      badge.textContent = image.width + '×' + image.height + ' · ' + Gen.orientationOf(image);
      thumb.append(thumbImg, badge);

      const fields = document.createElement('div');
      fields.className = 'shot-fields';
      fields.append(
        field('Title', 'title', 'text', image),
        field('Alt text', 'alt', 'text', image),
        field('Location / caption', 'location', 'text', image),
        field('Description (optional — feeds structured data)', 'description', 'textarea', image),
        field('Keywords (comma separated, optional)', 'tags', 'text', image)
      );

      const row = document.createElement('div');
      row.className = 'row';
      row.append(field('File name (slug)', 'slug', 'text', image), orientationField(image, detected));
      fields.append(row);

      // Facts read out of the file itself: camera, lens, exposure, date, GPS.
      const metaRow = document.createElement('div');
      metaRow.className = 'shot-meta';
      const chips = (window.Exif && image.meta)
        ? window.Exif.summary(image.meta, image.width, image.height)
        : [image.width + '×' + image.height + ' · ' + Gen.orientationOf(image)];
      chips.forEach(text => {
        const chip = document.createElement('span');
        chip.className = 'meta-chip' + (text === 'GPS' ? ' gps' : '');
        chip.textContent = text;
        chip.title = text;
        metaRow.append(chip);
      });
      const describeSentence = (window.Exif && image.meta) ? window.Exif.describe(image.meta) : '';
      if (describeSentence) {
        const useBtn = document.createElement('button');
        useBtn.type = 'button';
        useBtn.className = 'meta-btn';
        useBtn.dataset.act = 'describe';
        useBtn.textContent = '↧ Use photo data';
        useBtn.title = describeSentence;
        metaRow.append(useBtn);
      }
      fields.append(metaRow);

      const actions = document.createElement('div');
      actions.className = 'shot-actions';
      actions.append(
        iconButton('↑', 'Move up', 'up', index === 0),
        iconButton('↓', 'Move down', 'down', index === state.images.length - 1),
        iconButton('✕', 'Remove photograph', 'remove', false)
      );

      shot.append(thumb, fields, actions);
      list.append(shot);
    });

    $('#image-count').textContent = state.images.length + ' photograph' + (state.images.length === 1 ? '' : 's');
    renderIssues();
  }

  function markShot(shotEl, image) {
    if (!shotEl) return;
    shotEl.classList.toggle('needs-work', !image.alt.trim() || !image.title.trim());
  }

  function imageById(id) { return state.images.find(item => item.id === id); }

  /* ------------------------------------------------------- shot list events */
  $('#shot-list').addEventListener('input', event => {
    const input = event.target.closest('[data-f]');
    if (!input) return;
    const shot = input.closest('.shot');
    const image = imageById(shot.dataset.id);
    if (!image) return;
    image[input.dataset.f] = input.value;
    markShot(shot, image);
    renderIssues();
    scheduleRebuild(520);
    autosave();
  });

  $('#shot-list').addEventListener('change', event => {
    const input = event.target.closest('[data-f]');
    if (!input) return;
    const shot = input.closest('.shot');
    const image = imageById(shot.dataset.id);
    if (!image) return;

    if (input.dataset.f === 'orientation') {
      image.orientation = input.value;
      renderShots();
      scheduleRebuild(40);
      autosave();
      return;
    }
    if (input.dataset.f === 'slug') {
      const taken = new Set(state.images.filter(item => item !== image).map(item => item.slug));
      image.slug = Gen.uniqueSlug(Gen.slugify(input.value), taken);
      input.value = image.slug;
      scheduleRebuild(40);
      autosave();
    }
  });

  $('#shot-list').addEventListener('click', event => {
    const button = event.target.closest('[data-act]');
    if (!button) return;
    const shot = button.closest('.shot');
    const index = state.images.findIndex(item => item.id === shot.dataset.id);
    if (index < 0) return;
    const action = button.dataset.act;
    const image = state.images[index];

    if (action === 'describe') {
      const sentence = (window.Exif && image.meta) ? window.Exif.describe(image.meta) : '';
      if (!sentence) { toast('This file has no camera data to read.'); return; }
      if (image.description.trim() && image.description.trim() !== sentence &&
          !window.confirm('Replace the current description with the photo-data sentence?')) return;
      image.description = sentence;
      renderShots();
      scheduleRebuild(60);
      autosave();
      return;
    }

    if (action === 'up' && index > 0) {
      const [moved] = state.images.splice(index, 1);
      state.images.splice(index - 1, 0, moved);
    } else if (action === 'down' && index < state.images.length - 1) {
      const [moved] = state.images.splice(index, 1);
      state.images.splice(index + 1, 0, moved);
    } else if (action === 'remove') {
      const [removed] = state.images.splice(index, 1);
      URL.revokeObjectURL(removed.objectUrl);
    }
    renderShots();
    scheduleRebuild(40);
    autosave();
  });

  /* --------------------------------------------------------------- dropzone */
  const dropzone = $('#dropzone');
  const imageInput = $('#input-images');

  dropzone.addEventListener('click', event => {
    if (event.target === imageInput) return;   // the input's own click bubbles back here
    imageInput.click();
  });
  dropzone.addEventListener('keydown', event => {
    if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); imageInput.click(); }
  });
  imageInput.addEventListener('change', event => {
    addFiles(event.target.files);
    event.target.value = '';
  });

  ['dragenter', 'dragover'].forEach(name => {
    dropzone.addEventListener(name, event => {
      event.preventDefault();
      dropzone.classList.add('is-over');
    });
  });
  ['dragleave', 'dragend'].forEach(name => {
    dropzone.addEventListener(name, () => dropzone.classList.remove('is-over'));
  });
  dropzone.addEventListener('drop', event => {
    event.preventDefault();
    dropzone.classList.remove('is-over');
    addFiles(event.dataTransfer.files);
  });
  // Dropping anywhere in the images pane works too.
  $('.images-pane').addEventListener('dragover', event => event.preventDefault());
  $('.images-pane').addEventListener('drop', event => {
    event.preventDefault();
    if (event.target.closest('#dropzone')) return;
    addFiles(event.dataTransfer.files);
  });

  /* ------------------------------------------------------------ bulk actions */
  $$('[data-bulk]').forEach(button => {
    button.addEventListener('click', () => {
      const action = button.dataset.bulk;
      if (action === 'describe') {
        let filled = 0;
        state.images.forEach(image => {
          const sentence = (window.Exif && image.meta) ? window.Exif.describe(image.meta) : '';
          if (!sentence || image.description.trim()) return;
          image.description = sentence;
          filled += 1;
        });
        toast(filled
          ? 'Filled ' + filled + ' description' + (filled === 1 ? '' : 's') + ' from camera data.'
          : 'No empty descriptions with camera data to fill.');
      } else if (action === 'alt') {
        state.images.forEach(image => {
          if (image.alt.trim()) return;
          const title = image.title.trim() || Gen.titleFromSlug(image.slug);
          const location = image.location.trim();
          image.alt = location ? title + ' in ' + location : title;
        });
        toast('Filled empty alt text from titles.');
      } else if (action === 'orientation') {
        state.images.forEach(image => { image.orientation = 'auto'; });
      } else if (action === 'sort') {
        state.images.sort((a, b) => {
          const rank = item => (Gen.orientationOf(item) === 'landscape' ? 0 : 1);
          return rank(a) - rank(b);
        });
      } else if (action === 'clear') {
        if (!state.images.length) return;
        if (!window.confirm('Remove all ' + state.images.length + ' photographs from this session?')) return;
        state.images.forEach(image => URL.revokeObjectURL(image.objectUrl));
        state.images = [];
      }
      renderShots();
      scheduleRebuild(40);
      autosave();
    });
  });

  /* --------------------------------------------------------------- validation */
  function collectIssues() {
    const issues = [];
    if (!state.images.length) issues.push('Add at least one photograph.');
    state.images.forEach((image, index) => {
      const label = '#' + (index + 1) + ' (' + image.fileName + ')';
      if (!image.title.trim()) issues.push(label + ' has no title.');
      if (!image.alt.trim()) issues.push(label + ' has no alt text.');
      else if (image.alt.trim().length < 15) issues.push(label + ' alt text is very short — describe what is visible.');
      if (!image.location.trim()) issues.push(label + ' has no location/caption.');
    });
    const seen = new Set();
    state.images.forEach((image, index) => {
      if (seen.has(image.slug)) issues.push('#' + (index + 1) + ' reuses the file slug "' + image.slug + '".');
      seen.add(image.slug);
    });
    return issues;
  }

  function renderIssues() {
    const box = $('#issues');
    const issues = collectIssues();
    box.textContent = '';
    if (!issues.length) {
      const ok = document.createElement('p');
      ok.className = 'ok';
      ok.textContent = '✓ Everything looks ready to export.';
      box.append(ok);
      return;
    }
    const heading = document.createElement('h3');
    heading.textContent = 'Before export (' + issues.length + ')';
    const list = document.createElement('ul');
    issues.slice(0, 10).forEach(text => {
      const item = document.createElement('li');
      item.textContent = text;
      list.append(item);
    });
    if (issues.length > 10) {
      const item = document.createElement('li');
      item.textContent = '…and ' + (issues.length - 10) + ' more';
      list.append(item);
    }
    box.append(heading, list);
  }

  /* ------------------------------------------------------------ html building */
  function siteContext() {
    const settings = state.settings;
    const brand = (settings.brand || '').trim() || 'Gallery';
    return {
      brand: brand,
      title: (settings.title || '').trim() || brand + ' — Curated Photography',
      description: settings.description || '',
      domain: (settings.domain || '').trim().replace(/\/+$/, '') || 'https://yourdomain.com',
      eyebrow: settings.eyebrow || '',
      h1: settings.h1 || '',
      heroCopy: settings.heroCopy || '',
      footer: settings.footer || '',
      footerNote: settings.footerNote || '',
      count: Gen.countText(state.images.length),
      licenseName: settings.licenseName || '',
      licenseUrl: settings.licenseUrl || '',
      creator: (settings.creator || '').trim() || brand
    };
  }

  function assetPlans() {
    const byId = {};
    const options = { webp: webpSupport, maxWidth: Number(state.settings.maxWidth) || 1920 };
    state.images.forEach(image => { byId[image.id] = Gen.planAssets(image, options); });
    return byId;
  }

  function buildEntries(plans) {
    return state.images.map(image => {
      const plan = plans[image.id];
      const fallbackFile = plan.fallback.path.replace(/^images\//, '');
      const files = plan.variants.map(variant => variant.path.replace(/^images\//, '')).concat([fallbackFile]);
      return {
        slug: image.slug,
        title: (image.title || Gen.titleFromSlug(image.slug)).trim(),
        caption: (image.alt || '').trim(),
        description: (image.description || '').trim(),
        keywords: String(image.tags || '').split(',').map(part => part.trim()).filter(Boolean),
        location: (image.location || '').trim(),
        gps: (image.meta && image.meta.gps) ? image.meta.gps : null,
        width: plan.fallback.w,
        height: plan.fallback.h,
        file: fallbackFile,
        files: Array.from(new Set(files))
      };
    });
  }

  function buildOutputs() {
    const ctx = siteContext();
    const plans = assetPlans();
    const entries = buildEntries(plans);
    const imageOptions = { webp: webpSupport, maxWidth: Number(state.settings.maxWidth) || 1920 };

    const cards = state.images.length
      ? Gen.buildCards(state.images, plans, imageOptions)
      : '<!-- Add photographs in Gallery Grinder to fill this grid. -->';

    const jsonld = entries.length ? Gen.buildJsonLd(ctx, entries) : '';
    const ogImage = entries.length ? ctx.domain + '/images/' + entries[0].file : '';

    outputs.html = Gen.buildIndexHtml(window.SITE_TEMPLATE, Object.assign({}, ctx, {
      cards: cards,
      jsonld: jsonld,
      ogImage: ogImage
    }));
    outputs.css = window.SITE_CSS;
    outputs.js = window.SITE_JS;
    outputs.sitemap = Gen.buildSitemap(ctx, entries);
    outputs.robots = Gen.buildRobots(ctx.domain);
    outputs.readme = Gen.buildReadme(Object.assign({}, ctx, {
      includeOriginals: !!state.settings.includeOriginals
    }), entries);

    return { ctx: ctx, plans: plans, entries: entries };
  }

  /* ---------------------------------------------------------------- preview */
  const withTimeout = (promise, ms, fallback) => Promise.race([
    promise,
    new Promise(resolve => setTimeout(() => resolve(fallback), ms))
  ]);

  async function supportsWebp() {
    try {
      const canvas = document.createElement('canvas');
      canvas.width = 1;
      canvas.height = 1;
      const blob = await withTimeout(
        new Promise(resolve => canvas.toBlob(resolve, 'image/webp', 0.8)),
        600,
        null
      );
      return !!blob && blob.type === 'image/webp';
    } catch (err) {
      return false;
    }
  }

  function drawToCanvas(bitmap, width, height) {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = 'high';
    context.drawImage(bitmap, 0, 0, width, height);
    return canvas;
  }

  async function encodeBlob(bitmap, width, height, type, quality) {
    const canvas = drawToCanvas(bitmap, width, height);
    const blob = await withTimeout(new Promise((resolve, reject) => {
      canvas.toBlob(result => resolve(result), type, quality);
    }), 30000, undefined);
    if (!blob) throw new Error('This browser could not encode the image (' + type + ').');
    return blob;
  }

  async function previewAsset(image, plan) {
    const quality = Number(state.settings.webpQuality) || 0.82;
    const signature = [image.id, image.file.size, image.file.lastModified, plan.orientation, state.settings.maxWidth, quality].join('|');
    const cached = previewCache.get(image.id);
    if (cached && cached.signature === signature) return cached;

    const largest = plan.variants[plan.variants.length - 1];
    const width = Math.min(960, largest.w);
    const height = Math.max(1, Math.round(width * largest.h / largest.w));

    const bitmap = await loadBitmap(image.file);
    let dataUrl = '';
    try {
      const blob = await encodeBlob(bitmap, width, height, webpSupport ? 'image/webp' : 'image/jpeg', quality);
      dataUrl = await blobToDataUrl(blob);
    } finally {
      if (bitmap.close) bitmap.close();
    }
    const record = { signature: signature, dataUrl: dataUrl, width: width, height: height };
    previewCache.set(image.id, record);
    return record;
  }

  function blobToDataUrl(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    });
  }

  async function buildPreviewHtml() {
    buildOutputs();
    const plans = assetPlans();
    const cards = [];
    for (let index = 0; index < state.images.length; index += 1) {
      const image = state.images[index];
      const plan = plans[image.id];
      const asset = await previewAsset(image, plan);
      cards.push(Gen.cardMarkup(image, plan, index, {
        mode: 'preview',
        src: asset.dataUrl,
        width: asset.width,
        height: asset.height
      }));
      await tick();
    }
    const ctx = siteContext();
    return Gen.buildIndexHtml(window.SITE_TEMPLATE, Object.assign({}, ctx, {
      cards: cards.join('\n        '),
      jsonld: '',
      ogImage: ''
    }));
  }

  async function renderPreview() {
    const token = ++previewToken;
    buildOutputs();
    if (!state.images.length) {
      lastPreviewHtml = outputs.html;
      $('#preview').srcdoc = outputs.html;
      $('#output-meta').textContent = 'empty gallery';
      return;
    }
    $('#output-meta').textContent = 'building preview…';
    try {
      const html = await buildPreviewHtml();
      if (token !== previewToken) return;
      lastPreviewHtml = html;
      $('#preview').srcdoc = html;
      $('#output-meta').textContent = state.images.length + ' photographs · scaled preview';
    } catch (err) {
      console.error(err);
      toast('Preview failed: ' + err.message);
      $('#output-meta').textContent = 'preview failed';
    }
  }

  /* ------------------------------------------------------------------- tabs */
  const codeEl = $('#code');
  const previewWrap = $('#preview-wrap');

  function renderCode() {
    const map = {
      html: outputs.html,
      css: outputs.css,
      js: outputs.js,
      sitemap: outputs.sitemap,
      robots: outputs.robots,
      readme: outputs.readme
    };
    const text = map[currentTab] || '';
    codeEl.textContent = text || 'Nothing generated yet.';
    const bytes = new Blob([text]).size;
    $('#output-meta').textContent = text.split('\n').length + ' lines · ' + formatBytes(bytes);
  }

  function setTab(tab) {
    currentTab = tab;
    $$('#tabs .tab').forEach(button => button.classList.toggle('is-active', button.dataset.tab === tab));
    const isPreview = tab === 'preview';
    previewWrap.hidden = !isPreview;
    codeEl.hidden = isPreview;
    $('#btn-copy').disabled = isPreview;
    if (isPreview) renderPreview();
    else renderCode();
  }

  $$('#tabs .tab').forEach(button => {
    button.addEventListener('click', () => setTab(button.dataset.tab));
  });

  let rebuildTimer = null;
  function scheduleRebuild(delay) {
    clearTimeout(rebuildTimer);
    rebuildTimer = setTimeout(() => {
      buildOutputs();
      if (currentTab === 'preview') renderPreview();
      else renderCode();
    }, delay == null ? 400 : delay);
  }

  $('#btn-rebuild').addEventListener('click', () => {
    previewCache.clear();
    scheduleRebuild(0);
    toast('Rebuilt from current settings.');
  });

  $('#btn-copy').addEventListener('click', async () => {
    const map = {
      html: outputs.html,
      css: outputs.css,
      js: outputs.js,
      sitemap: outputs.sitemap,
      robots: outputs.robots,
      readme: outputs.readme
    };
    const text = map[currentTab] || '';
    try {
      await navigator.clipboard.writeText(text);
      toast('Copied ' + currentTab + ' to the clipboard.');
    } catch (err) {
      const area = document.createElement('textarea');
      area.value = text;
      document.body.append(area);
      area.select();
      document.execCommand('copy');
      area.remove();
      toast('Copied to the clipboard.');
    }
  });

  $('#btn-open').addEventListener('click', async () => {
    if (!state.images.length) {
      toast('Add photographs before opening the preview.');
      return;
    }
    if (!lastPreviewHtml) lastPreviewHtml = await buildPreviewHtml();
    const blob = new Blob([lastPreviewHtml], { type: 'text/html' });
    const url = URL.createObjectURL(blob);
    window.open(url, '_blank', 'noopener');
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  });

  /* ------------------------------------------------------------------ export */
  async function downloadZip() {
    if (!state.images.length) {
      toast('Add at least one photograph before exporting.');
      return;
    }
    const button = $('#btn-zip');
    button.disabled = true;
    try {
      const built = buildOutputs();
      const encoder = new TextEncoder();
      const files = [];
      const pushText = (path, text) => files.push({ path: path, data: encoder.encode(text) });

      pushText('index.html', outputs.html);
      pushText('styles/main.css', outputs.css);
      pushText('scripts/app.js', outputs.js);
      pushText('robots.txt', outputs.robots);
      pushText('sitemap.xml', outputs.sitemap);
      pushText('README.md', outputs.readme);

      const seen = new Set(files.map(file => file.path));
      const quality = Number(state.settings.webpQuality) || 0.82;

      for (let index = 0; index < state.images.length; index += 1) {
        const image = state.images[index];
        const plan = built.plans[image.id];
        setStatus('Processing ' + (index + 1) + '/' + state.images.length + ' — ' + image.fileName);

        const bitmap = await loadBitmap(image.file);
        try {
          for (const variant of plan.variants) {
            const blob = await encodeBlob(bitmap, variant.w, variant.h, plan.webp ? 'image/webp' : 'image/jpeg', quality);
            if (seen.has(variant.path)) continue;
            seen.add(variant.path);
            files.push({ path: variant.path, data: new Uint8Array(await blob.arrayBuffer()) });
          }
          if (plan.webp) {
            const fallbackBlob = await encodeBlob(bitmap, plan.fallback.w, plan.fallback.h, 'image/jpeg', 0.85);
            if (!seen.has(plan.fallback.path)) {
              seen.add(plan.fallback.path);
              files.push({ path: plan.fallback.path, data: new Uint8Array(await fallbackBlob.arrayBuffer()) });
            }
          }
        } finally {
          if (bitmap.close) bitmap.close();
        }

        if (state.settings.includeOriginals) {
          const extension = (image.fileName.split('.').pop() || 'jpg').toLowerCase();
          const originalPath = 'images/originals/' + image.slug + '.' + extension;
          if (!seen.has(originalPath)) {
            seen.add(originalPath);
            files.push({ path: originalPath, data: new Uint8Array(await image.file.arrayBuffer()) });
          }
        }
        await tick();
      }

      setStatus('Packaging ' + files.length + ' files…');
      const blob = Zip.zipSync(files);
      const stamp = new Date().toISOString().slice(0, 10);
      saveBlob(blob, 'gallery-site-' + stamp + '.zip');
      const imageCount = files.filter(file => file.path.indexOf('images/') === 0).length;
      toast('Site package downloaded — ' + files.length + ' files (' + imageCount + ' images), ' + formatBytes(blob.size));
      setStatus('Package ready · ' + files.length + ' files · ' + formatBytes(blob.size));
    } catch (err) {
      console.error(err);
      toast('Export failed: ' + err.message);
      setStatus('Export failed');
    } finally {
      button.disabled = false;
    }
  }
  $('#btn-zip').addEventListener('click', downloadZip);

  /* --------------------------------------------------------- save / restore */
  async function saveProgress() {
    if (!state.images.length) { toast('Nothing to save yet.'); return; }
    const button = $('#btn-save');
    button.disabled = true;
    try {
      setStatus('Packaging progress file…');
      const images = [];
      for (const image of state.images) {
        images.push({
          fileName: image.fileName,
          type: image.file.type || 'image/jpeg',
          width: image.width,
          height: image.height,
          orientation: image.orientation,
          slug: image.slug,
          title: image.title,
          alt: image.alt,
          location: image.location,
          description: image.description,
          tags: image.tags || '',
          meta: image.meta || null,
          dataUrl: await blobToDataUrl(image.file)
        });
        await tick();
      }
      const payload = {
        app: 'gallery-grinder',
        version: 1,
        savedAt: new Date().toISOString(),
        settings: state.settings,
        images: images
      };
      const blob = new Blob([JSON.stringify(payload)], { type: 'application/json' });
      saveBlob(blob, 'gallery-progress-' + new Date().toISOString().slice(0, 10) + '.json');
      toast('Progress saved — ' + images.length + ' photographs, ' + formatBytes(blob.size));
      setStatus('Progress saved');
    } catch (err) {
      console.error(err);
      toast('Could not save progress: ' + err.message);
    } finally {
      button.disabled = false;
    }
  }
  $('#btn-save').addEventListener('click', saveProgress);

  function dataUrlToBlob(dataUrl) {
    const parts = String(dataUrl).split(',');
    const mime = (parts[0].match(/:(.*?);/) || [])[1] || 'image/jpeg';
    const binary = atob(parts[1]);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    return new Blob([bytes], { type: mime });
  }

  async function loadProgress(file) {
    try {
      const data = JSON.parse(await file.text());
      if (!data || !Array.isArray(data.images)) throw new Error('Unrecognised progress file');
      state.images.forEach(image => URL.revokeObjectURL(image.objectUrl));
      state.images = [];
      state.settings = Object.assign({}, DEFAULTS, data.settings || {});
      for (const item of data.images) {
        const blob = dataUrlToBlob(item.dataUrl);
        const restored = new File([blob], item.fileName || 'photograph.jpg', { type: item.type || blob.type });
        state.images.push({
          id: newId(),
          fileName: item.fileName || restored.name,
          file: restored,
          objectUrl: URL.createObjectURL(restored),
          width: item.width,
          height: item.height,
          orientation: item.orientation || 'auto',
          slug: item.slug || Gen.slugify(item.fileName || restored.name),
          title: item.title || '',
          alt: item.alt || '',
          location: item.location || '',
          description: item.description || '',
          tags: item.tags || '',
          meta: item.meta || null
        });
      }
      applySettingsToForm();
      renderShots();
      previewCache.clear();
      scheduleRebuild(0);
      autosave();
      toast('Loaded ' + state.images.length + ' photograph' + (state.images.length === 1 ? '' : 's') + ' from the progress file.');
    } catch (err) {
      console.error(err);
      toast('Could not load that progress file: ' + err.message);
    }
  }

  $('#input-load').addEventListener('change', event => {
    const file = event.target.files && event.target.files[0];
    event.target.value = '';
    if (file) loadProgress(file);
  });

  /* ------------------------------------------------ session autosave (IndexedDB) */
  function idbOpen() {
    return new Promise((resolve, reject) => {
      if (!('indexedDB' in window)) { reject(new Error('IndexedDB unavailable')); return; }
      const request = indexedDB.open('gallery-grinder', 1);
      request.onupgradeneeded = () => {
        if (!request.result.objectStoreNames.contains('kv')) request.result.createObjectStore('kv');
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  function idbWrite(key, value) {
    return idbOpen().then(db => new Promise((resolve, reject) => {
      const tx = db.transaction('kv', 'readwrite');
      tx.objectStore('kv').put(value, key);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => reject(tx.error);
    }));
  }

  function idbRead(key) {
    return idbOpen().then(db => new Promise((resolve, reject) => {
      const tx = db.transaction('kv', 'readonly');
      const request = tx.objectStore('kv').get(key);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    }));
  }

  function idbDelete(key) {
    return idbOpen().then(db => new Promise((resolve, reject) => {
      const tx = db.transaction('kv', 'readwrite');
      tx.objectStore('kv').delete(key);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => reject(tx.error);
    }));
  }

  let autosaveTimer = null;
  function autosave() {
    clearTimeout(autosaveTimer);
    autosaveTimer = setTimeout(async () => {
      try {
        await idbWrite('session', {
          settings: state.settings,
          images: state.images.map(image => ({
            meta: {
              fileName: image.fileName, width: image.width, height: image.height,
              orientation: image.orientation, slug: image.slug, title: image.title,
              alt: image.alt, location: image.location, description: image.description,
              tags: image.tags || '', meta: image.meta || null
            },
            file: image.file
          }))
        });
      } catch (err) { /* autosave is best-effort */ }
    }, 900);
  }

  async function restoreSession() {
    try {
      const saved = await idbRead('session');
      if (!saved || !Array.isArray(saved.images) || !saved.images.length) return false;
      state.settings = Object.assign({}, DEFAULTS, saved.settings || {});
      state.images = saved.images.map(entry => {
        const meta = entry.meta || {};
        const file = entry.file;
        return {
          id: newId(),
          fileName: meta.fileName || (file && file.name) || 'photograph.jpg',
          file: file,
          objectUrl: URL.createObjectURL(file),
          width: meta.width || 1,
          height: meta.height || 1,
          orientation: meta.orientation || 'auto',
          slug: meta.slug || Gen.slugify(meta.fileName || 'photograph'),
          title: meta.title || '',
          alt: meta.alt || '',
          location: meta.location || '',
          description: meta.description || '',
          tags: meta.tags || '',
          meta: meta.meta || null
        };
      });
      return true;
    } catch (err) {
      return false;
    }
  }

  $('#btn-reset').addEventListener('click', async () => {
    if (state.images.length && !window.confirm('Discard this session and start over?')) return;
    state.images.forEach(image => URL.revokeObjectURL(image.objectUrl));
    state.images = [];
    state.settings = Object.assign({}, DEFAULTS);
    previewCache.clear();
    lastPreviewHtml = '';
    try { await idbDelete('session'); } catch (err) { /* ignore */ }
    applySettingsToForm();
    renderShots();
    scheduleRebuild(0);
    toast('Session cleared.');
    setStatus('Drop images in the middle column to begin');
  });

  document.addEventListener('keydown', event => {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') {
      event.preventDefault();
      saveProgress();
    }
  });

  /* ------------------------------------------------------------------- boot */
  async function init() {
    webpSupport = await supportsWebp();
    applySettingsToForm();
    const restored = await restoreSession();
    renderShots();
    buildOutputs();
    setTab('preview');
    if (restored) {
      setStatus('Restored your last session · ' + state.images.length + ' photographs');
      toast('Restored your last session.');
    } else {
      setStatus('Drop images in the middle column to begin');
    }
  }

  init().catch(err => {
    console.error(err);
    setStatus('Something went wrong — open the console for details');
  });

  $$('[data-set]').forEach(el => {
    el.addEventListener('input', () => {
      readSettingsFromForm();
      scheduleRebuild(420);
      autosave();
    });
    el.addEventListener('change', () => {
      readSettingsFromForm();
      scheduleRebuild(120);
      autosave();
    });
  });
})();
