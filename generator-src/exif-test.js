/* EXIF reader tests against real JPEG/PNG fixtures. */
const fs = require('fs');
const path = require('path');
const Exif = require('./exif.js');

const read = name => {
  const buf = fs.readFileSync(path.join(__dirname, 'fixtures', name));
  return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
};

const checks = [];
const check = (name, ok, detail) => checks.push({ name, ok: !!ok, detail });

const landscape = Exif.extract(read('exif-landscape.jpg'));
const portrait = Exif.extract(read('exif-portrait.jpg'));
const plain = Exif.extract(read('plain-square.png'));

check('landscape metadata found', !!landscape);
check('make + model', landscape.make === 'Canon' && landscape.model === 'Canon EOS R5', landscape.make + ' / ' + landscape.model);
check('lens read', landscape.lens === 'RF24-70mm F2.8 L IS USM', landscape.lens);
check('iso read', landscape.iso === 100, landscape.iso);
check('shutter read', Math.abs(landscape.exposureTime - 0.004) < 1e-9, landscape.exposureTime);
check('aperture read', landscape.fNumber === 8, landscape.fNumber);
check('focal length read', landscape.focalLength === 35, landscape.focalLength);
check('date parsed', landscape.date && landscape.date.iso === '2024-03-12' && landscape.date.human === '12 March 2024', JSON.stringify(landscape.date));
check('gps parsed', landscape.gps && Math.abs(landscape.gps.latitude - 35.360666) < 0.001 && Math.abs(landscape.gps.longitude - 138.7265) < 0.001, JSON.stringify(landscape.gps));
check('artist + copyright', landscape.artist === 'A. Photographer' && /CC BY/.test(landscape.copyright));
check('pixel size from exif', landscape.pixelWidth === 1600 && landscape.pixelHeight === 1067);
check('orientation default 1', landscape.orientation === 1);

check('portrait metadata found', !!portrait);
check('portrait camera', Exif.cameraName(portrait) === 'Apple iPhone 15 Pro', Exif.cameraName(portrait));
check('portrait has no gps', portrait.gps === null);

check('png without exif returns null', plain === null);

check('shutter formatting', Exif.formatShutter(0.004) === '1/250 s' && Exif.formatShutter(2) === '2 s', Exif.formatShutter(0.004) + ' / ' + Exif.formatShutter(2));
check('aperture formatting', Exif.formatAperture(8) === 'f/8' && Exif.formatAperture(1.4) === 'f/1.4', Exif.formatAperture(8) + ' / ' + Exif.formatAperture(1.4));
check('focal formatting', Exif.formatFocal(35) === '35 mm');
check('invalid date rejected', Exif.formatExifDate('0000:00:00 00:00:00') === null || Exif.formatExifDate('nonsense') === null);

const sentence = Exif.describe(landscape);
check('describe is factual sentence', sentence ===
  'Photographed on a Canon EOS R5 with a RF24-70mm F2.8 L IS USM at 35 mm, f/8, 1/250 s, ISO 100, on 12 March 2024. Recorded at 35.3607° N, 138.7265° E.',
  sentence);
const portraitSentence = Exif.describe(portrait);
check('describe without settings reads cleanly', portraitSentence === 'Photographed on an Apple iPhone 15 Pro, ISO 64, on 2 November 2025.', portraitSentence);
check('describe handles null', Exif.describe(null) === '');
check('coordinates label', Exif.coordinatesLabel(landscape) === '35.3607° N, 138.7265° E', Exif.coordinatesLabel(landscape));
check('summary chips', Exif.summary(landscape, 1600, 1067).join('|') ===
  '1600×1067|Canon EOS R5|RF24-70mm F2.8 L IS USM|35 mm|f/8|1/250 s|ISO 100|12 March 2024|GPS',
  Exif.summary(landscape, 1600, 1067).join('|'));
check('garbage input does not throw', Exif.extract(new ArrayBuffer(8)) === null && Exif.extract(null) === null);

const failed = checks.filter(c => !c.ok);
checks.forEach(c => console.log((c.ok ? 'PASS  ' : 'FAIL  ') + c.name + (c.ok || !c.detail ? '' : '  →  ' + c.detail)));
console.log(failed.length ? '\n' + failed.length + ' CHECK(S) FAILED' : '\nALL EXIF CHECKS PASSED');
process.exit(failed.length ? 1 : 0);
