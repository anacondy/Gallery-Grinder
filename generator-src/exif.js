/* EXIF / photo metadata reader for Gallery Grinder.
   Dependency-free: parses the JPEG APP1 "Exif" segment (TIFF structure, both
   byte orders, IFD0 + Exif sub-IFD + GPS IFD) and returns friendly fields.
   No DOM access — unit testable in Node. */
(function (root) {
  'use strict';

  const TAG = {
    0x010E: 'description',
    0x010F: 'make',
    0x0110: 'model',
    0x0112: 'orientation',
    0x011A: 'xResolution',
    0x011B: 'yResolution',
    0x0131: 'software',
    0x0132: 'dateTime',
    0x013B: 'artist',
    0x8298: 'copyright',
    0x8769: 'exifIfdPointer',
    0x8825: 'gpsIfdPointer',
    0x829A: 'exposureTime',
    0x829D: 'fNumber',
    0x8827: 'iso',
    0x8830: 'sensitivityType',
    0x9201: 'shutterSpeedValue',
    0x9202: 'apertureValue',
    0x9209: 'flash',
    0x920A: 'focalLength',
    0xA405: 'focalLength35',
    0xA002: 'pixelXDimension',
    0xA003: 'pixelYDimension',
    0xA434: 'lensModel',
    0x9286: 'userComment'
  };

  const GPS_TAG = {
    0x0000: 'version',
    0x0001: 'latitudeRef',
    0x0002: 'latitude',
    0x0003: 'longitudeRef',
    0x0004: 'longitude',
    0x0005: 'altitudeRef',
    0x0006: 'altitude',
    0x001D: 'dateStamp'
  };

  const TYPE_SIZE = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 6: 1, 7: 1, 8: 2, 9: 4, 10: 8, 11: 4, 12: 8 };

  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'];

  function decodeAscii(bytes) {
    let end = bytes.length;
    while (end > 0 && bytes[end - 1] === 0) end -= 1;
    let text = '';
    for (let i = 0; i < end; i += 1) text += String.fromCharCode(bytes[i]);
    return text.replace(/\u0000/g, '').trim();
  }

  function readEntry(view, entryOffset, little, tiffStart) {
    const tag = view.getUint16(entryOffset, little);
    const type = view.getUint16(entryOffset + 2, little);
    const count = view.getUint32(entryOffset + 4, little);
    const unit = TYPE_SIZE[type];
    if (!unit) return null;
    const byteLength = unit * count;
    let valueOffset = entryOffset + 8;
    if (byteLength > 4) valueOffset = tiffStart + view.getUint32(entryOffset + 8, little);
    if (valueOffset + byteLength > view.byteLength) return null;

    if (type === 2) {
      const bytes = new Uint8Array(view.buffer, view.byteOffset + valueOffset, byteLength);
      return decodeAscii(bytes);
    }
    if (type === 7) {
      const bytes = new Uint8Array(view.buffer, view.byteOffset + valueOffset, byteLength);
      return count === 1 ? bytes[0] : Array.from(bytes);
    }
    if (type === 1) {
      const values = [];
      for (let i = 0; i < count; i += 1) values.push(view.getUint8(valueOffset + i));
      return count === 1 ? values[0] : values;
    }
    if (type === 3 || type === 8) {
      const values = [];
      for (let i = 0; i < count; i += 1) {
        const at = valueOffset + i * 2;
        values.push(type === 3 ? view.getUint16(at, little) : view.getInt16(at, little));
      }
      return count === 1 ? values[0] : values;
    }
    if (type === 4 || type === 9) {
      const values = [];
      for (let i = 0; i < count; i += 1) {
        const at = valueOffset + i * 4;
        values.push(type === 4 ? view.getUint32(at, little) : view.getInt32(at, little));
      }
      return count === 1 ? values[0] : values;
    }
    if (type === 5 || type === 10) {
      const values = [];
      for (let i = 0; i < count; i += 1) {
        const at = valueOffset + i * 8;
        const numerator = type === 5 ? view.getUint32(at, little) : view.getInt32(at, little);
        const denominator = type === 5 ? view.getUint32(at + 4, little) : view.getInt32(at + 4, little);
        values.push(denominator === 0 ? 0 : numerator / denominator);
      }
      return count === 1 ? values[0] : values;
    }
    return null;
  }

  function readIfd(view, offset, little, tiffStart) {
    const out = {};
    if (offset <= 0 || offset + 2 > view.byteLength) return out;
    const count = view.getUint16(offset, little);
    if (count > 512) return out;
    for (let i = 0; i < count; i += 1) {
      const entryOffset = offset + 2 + i * 12;
      if (entryOffset + 12 > view.byteLength) break;
      const tag = view.getUint16(entryOffset, little);
      const value = readEntry(view, entryOffset, little, tiffStart);
      if (value !== null) out[tag] = value;
    }
    return out;
  }

  /* Locate the TIFF header inside a JPEG (APP1 / Exif) or PNG (eXIf) buffer. */
  function findTiffStart(view) {
    if (view.byteLength < 12) return -1;

    // JPEG: walk the marker segments looking for APP1 "Exif\0\0".
    if (view.getUint16(0, false) === 0xFFD8) {
      let offset = 2;
      while (offset + 4 <= view.byteLength) {
        if (view.getUint8(offset) !== 0xFF) { offset += 1; continue; }
        const marker = view.getUint8(offset + 1);
        if (marker === 0xD8 || marker === 0x01 || (marker >= 0xD0 && marker <= 0xD7)) { offset += 2; continue; }
        const length = view.getUint16(offset + 2, false);
        if (marker === 0xE1 && offset + 10 <= view.byteLength) {
          const tag = String.fromCharCode(
            view.getUint8(offset + 4), view.getUint8(offset + 5),
            view.getUint8(offset + 6), view.getUint8(offset + 7)
          );
          if (tag === 'Exif') return offset + 10;
        }
        if (marker === 0xDA) break; // start of scan data
        offset += 2 + length;
      }
      return -1;
    }

    // PNG: optional eXIf chunk before IDAT.
    if (view.getUint32(0, false) === 0x89504E47) {
      let offset = 8;
      while (offset + 8 <= view.byteLength) {
        const length = view.getUint32(offset, false);
        const type = String.fromCharCode(
          view.getUint8(offset + 4), view.getUint8(offset + 5),
          view.getUint8(offset + 6), view.getUint8(offset + 7)
        );
        if (type === 'eXIf') return offset + 8;
        if (type === 'IDAT' || type === 'IEND') break;
        offset += 12 + length;
      }
    }
    return -1;
  }

  /* Some writers store a fraction as two SHORTs (type 3) instead of a RATIONAL.
     Accept numbers, [numerator, denominator] pairs, and already-divided floats. */
  function toNumber(value) {
    if (typeof value === 'number') return isFinite(value) ? value : null;
    if (Array.isArray(value)) {
      if (value.length === 2 && typeof value[0] === 'number' && typeof value[1] === 'number') {
        return value[1] === 0 ? null : value[0] / value[1];
      }
      if (value.length === 1) return toNumber(value[0]);
    }
    return null;
  }

  function dmsToDegrees(parts) {
    if (typeof parts === 'number') return parts;
    if (!Array.isArray(parts)) return null;
    let values = parts.map(Number);
    // [deg, degDen, min, minDen, sec, secDen] → [deg, min, sec]
    if (values.length > 3 && values.length % 2 === 0) {
      const pairs = [];
      for (let i = 0; i < values.length; i += 2) {
        pairs.push(values[i + 1] === 0 ? 0 : values[i] / values[i + 1]);
      }
      values = pairs;
    }
    if (!values.length || values.some(Number.isNaN)) return null;
    const [deg = 0, min = 0, sec = 0] = values;
    return deg + min / 60 + sec / 3600;
  }

  function formatShutter(seconds) {
    if (!seconds || !isFinite(seconds)) return '';
    if (seconds >= 1) return (Math.round(seconds * 10) / 10).toString().replace(/\.0$/, '') + ' s';
    const denominator = Math.round(1 / seconds);
    return '1/' + denominator + ' s';
  }

  function formatAperture(value) {
    if (!value || !isFinite(value)) return '';
    const rounded = Math.round(value * 10) / 10;
    return 'f/' + (Number.isInteger(rounded) ? rounded.toString() : rounded.toFixed(1));
  }

  function formatFocal(value) {
    if (!value || !isFinite(value)) return '';
    return Math.round(value) + ' mm';
  }

  function formatExifDate(raw) {
    if (!raw || typeof raw !== 'string') return null;
    const match = raw.match(/^(\d{4}):(\d{2}):(\d{2})[ T](\d{2}):(\d{2}):(\d{2})/);
    if (!match) return null;
    const [, year, month, day, hour, minute, second] = match;
    const monthName = MONTHS[Number(month) - 1] || '';
    return {
      iso: year + '-' + month + '-' + day,
      time: hour + ':' + minute + ':' + second,
      human: Number(day) + ' ' + monthName + ' ' + year
    };
  }

  function extract(buffer) {
    if (!buffer) return null;
    const view = buffer instanceof DataView ? buffer : new DataView(buffer);
    const tiffStart = findTiffStart(view);
    if (tiffStart < 0 || tiffStart + 8 > view.byteLength) return null;

    const order = view.getUint16(tiffStart, false);
    let little;
    if (order === 0x4949) little = true;
    else if (order === 0x4D4D) little = false;
    else return null;
    if (view.getUint16(tiffStart + 2, little) !== 42) return null;

    const ifd0Offset = tiffStart + view.getUint32(tiffStart + 4, little);
    const ifd0 = readIfd(view, ifd0Offset, little, tiffStart);

    let exifIfd = {};
    let gpsIfd = {};
    if (typeof ifd0[0x8769] === 'number') exifIfd = readIfd(view, tiffStart + ifd0[0x8769], little, tiffStart);
    if (typeof ifd0[0x8825] === 'number') gpsIfd = readIfd(view, tiffStart + ifd0[0x8825], little, tiffStart);

    const find = tag => {
      if (tag in exifIfd) return exifIfd[tag];
      if (tag in ifd0) return ifd0[tag];
      if (tag in gpsIfd) return gpsIfd[tag];
      return undefined;
    };

    const meta = {
      make: find(0x010F) || '',
      model: find(0x0110) || '',
      lens: find(0xA434) || '',
      description: find(0x010E) || '',
      artist: find(0x013B) || '',
      copyright: find(0x8298) || '',
      software: find(0x0131) || '',
      orientation: Number(find(0x0112)) || 1,
      iso: toNumber(find(0x8827)),
      exposureTime: toNumber(find(0x829A)),
      fNumber: toNumber(find(0x829D)),
      focalLength: toNumber(find(0x920A)),
      focalLength35: toNumber(find(0xA405)),
      pixelWidth: Number(find(0xA002)) || null,
      pixelHeight: Number(find(0xA003)) || null,
      dateRaw: find(0x9003) || find(0x0132) || '',
      gps: null
    };

    const lat = gpsIfd[0x0002] !== undefined ? dmsToDegrees(gpsIfd[0x0002]) : null;
    const lon = gpsIfd[0x0004] !== undefined ? dmsToDegrees(gpsIfd[0x0004]) : null;
    if (lat !== null && lon !== null && isFinite(lat) && isFinite(lon)) {
      const latRef = String(gpsIfd[0x0001] || 'N').toUpperCase().charAt(0);
      const lonRef = String(gpsIfd[0x0003] || 'E').toUpperCase().charAt(0);
      const altitude = gpsIfd[0x0006] !== undefined ? Number(gpsIfd[0x0006]) : null;
      const altitudeRef = Number(gpsIfd[0x0005]);
      meta.gps = {
        latitude: latRef === 'S' ? -lat : lat,
        longitude: lonRef === 'W' ? -lon : lon,
        altitude: altitude === null ? null : (altitudeRef === 1 ? -altitude : altitude)
      };
    }

    meta.date = formatExifDate(meta.dateRaw);

    const hasAny = ['make', 'model', 'lens', 'date', 'iso', 'exposureTime', 'fNumber',
      'focalLength', 'gps', 'description', 'artist', 'copyright']
      .some(key => meta[key] !== null && meta[key] !== '' && meta[key] !== undefined);
    return hasAny ? meta : null;
  }

  function cameraName(meta) {
    if (!meta) return '';
    const make = (meta.make || '').trim();
    const model = (meta.model || '').trim();
    if (!model) return make;
    if (!make) return model;
    if (model.toLowerCase().indexOf(make.toLowerCase()) === 0) return model;
    return make + ' ' + model;
  }

  /* One factual sentence, safe to publish, built only from real metadata. */
  function describe(meta) {
    if (!meta) return '';
    const camera = cameraName(meta);
    const lens = (meta.lens || '').trim();
    const settings = [];
    if (meta.focalLength) settings.push(formatFocal(meta.focalLength));
    if (meta.fNumber) settings.push(formatAperture(meta.fNumber));
    const shutter = formatShutter(meta.exposureTime);
    if (shutter) settings.push(shutter);
    if (meta.iso) settings.push('ISO ' + meta.iso);
    const date = meta.date ? meta.date.human : '';

    const article = /^[aeiou]/i.test(camera) ? 'an' : 'a';
    let sentence = '';
    if (camera) {
      sentence = 'Photographed on ' + article + ' ' + camera;
      if (lens) sentence += ' with a ' + lens;
      if (settings.length) sentence += (meta.focalLength ? ' at ' : ', ') + settings.join(', ');
      if (date) sentence += (settings.length ? ', on ' : ' on ') + date;
      sentence += '.';
    } else if (settings.length || date) {
      sentence = 'Captured ' + (settings.length ? settings.join(', ') : '');
      if (date) sentence += (settings.length ? ', on ' : 'on ') + date;
      sentence = sentence.charAt(0).toUpperCase() + sentence.slice(1) + '.';
    }
    if (meta.gps) {
      const coords = coordinatesLabel(meta);
      if (coords) sentence += ' Recorded at ' + coords + '.';
    }
    return sentence;
  }

  function coordinatesLabel(meta) {
    if (!meta || !meta.gps) return '';
    const lat = meta.gps.latitude;
    const lon = meta.gps.longitude;
    const latText = Math.abs(lat).toFixed(4) + '° ' + (lat >= 0 ? 'N' : 'S');
    const lonText = Math.abs(lon).toFixed(4) + '° ' + (lon >= 0 ? 'E' : 'W');
    return latText + ', ' + lonText;
  }

  /* Short chips for the UI. */
  function summary(meta, pixelWidth, pixelHeight) {
    const chips = [];
    if (pixelWidth && pixelHeight) chips.push(pixelWidth + '×' + pixelHeight);
    const camera = cameraName(meta);
    if (camera) chips.push(camera);
    if (meta && meta.lens) chips.push(meta.lens);
    if (meta && meta.focalLength) chips.push(formatFocal(meta.focalLength));
    if (meta && meta.fNumber) chips.push(formatAperture(meta.fNumber));
    if (meta && meta.exposureTime) chips.push(formatShutter(meta.exposureTime));
    if (meta && meta.iso) chips.push('ISO ' + meta.iso);
    if (meta && meta.date) chips.push(meta.date.human);
    if (meta && meta.gps) chips.push('GPS');
    return chips;
  }

  const api = {
    extract, describe, coordinatesLabel, summary, cameraName,
    formatShutter, formatAperture, formatFocal, formatExifDate
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Exif = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
