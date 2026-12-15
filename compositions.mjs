import { products, selectionFor, details } from './products.mjs';
import { validArtboard } from './artboard.mjs';
import { targets } from './print-colors.mjs';
import { formats } from './geometry.mjs';
import { motifs, weightLevels } from './flat.mjs';

export const flatRanges = {
  columns: ['Grid columns', 3, 14, ''],
  span: ['Maximum tile span', 1, 5, ''],
  gutter: ['Gutter', 0, 30, '%'],
  count: ['Curve samples', 2, 12, ''],
  shift: ['Sample shift', -100, 100, '%'],
  coverage: ['Accent coverage', 0, 100, '%'],
};
export const metadataId = 'compusitor-flat-v1';
const libraryKey = 'compusitor-gallery-v1';
const fields = [
  'flatSeed',
  'format',
  'product',
  'pins',
  'paletteSeed',
  'customSize',
  'trim',
  'bleedMm',
  'edgeToEdge',
  'motifs',
  'weights',
  'roundWaveStyle',
  'solidFrame',
  'frameIndex',
  'stops',
  'freeHandles',
  'space',
  'colorMode',
  'colorTarget',
  'paper',
  'ink',
  ...Object.keys(flatRanges),
];
const inRange = (n, min, max) => Number.isInteger(n) && n >= min && n <= max;
const isColor = (value) => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);
const isSpace = (value) => ['rgb', 'hsl', 'lab'].includes(value);
export const isColorMode = (value) =>
  ['pure', 'endpoints', 'random', 'luminance', 'custom'].includes(value);
export function isFreeHandle(point, i) {
  return (
    (i === 1 || i === 2) &&
    isSpace(point?.space) &&
    Array.isArray(point.position) &&
    point.position.length === 3 &&
    point.position.every((v) => Number.isFinite(v) && Math.abs(v) < 1e6)
  );
}

// Only flat print settings travel with the artwork. Imported SVG markup
// never enters the page. We render fresh geometry from validated values.
export function snapshot(state) {
  const values = Object.fromEntries(fields.map((key) => [key, state[key]]));
  if (values.colorTarget === undefined) values.colorTarget = 'screen';
  if (values.paletteSeed === undefined) values.paletteSeed = null;
  if (values.customSize === undefined) values.customSize = false;
  if (values.product === undefined) values.product = null;
  if (values.pins === undefined) values.pins = ['output'];
  if (values.trim === undefined) values.trim = null;
  if (values.bleedMm === undefined) values.bleedMm = 0;
  if (values.edgeToEdge === undefined) values.edgeToEdge = false;
  return structuredClone(values);
}

export function readSnapshot(data) {
  const s = snapshot(data);
  // Preserve each previous wave construction in gallery entries and SVGs.
  if (s.roundWaveStyle === undefined) s.roundWaveStyle = 'semicircles';
  if (s.roundWaveStyle === 'bands') s.roundWaveStyle = 'concentric';
  // Unversioned weights preserve the three original levels and fixed marks.
  if (s.weights === undefined) s.weights = null;
  if (s.product !== null) {
    const item = products.get(s.product.id);
    if (!item) throw Error('Unknown product');
    const clean = selectionFor(item, s.product);
    if (
      Object.keys(clean).some((k) => clean[k] !== s.product[k]) ||
      details(clean).target !== s.colorTarget
    )
      throw Error('Invalid product option');
    s.product = clean;
  }
  const valid =
    typeof s.customSize === 'boolean' &&
    (s.paletteSeed === null || inRange(s.paletteSeed, 0, 4294967295)) &&
    Array.isArray(s.pins) &&
    s.pins.length <= 100 &&
    s.pins.every((key) => typeof key === 'string' && /^[a-z0-9 :_-]{1,45}$/i.test(key)) &&
    inRange(s.flatSeed, 0, 4294967295) &&
    typeof s.format === 'string' &&
    Object.hasOwn(formats, s.format) &&
    validArtboard(s) &&
    Array.isArray(s.motifs) &&
    s.motifs.length > 0 &&
    s.motifs.length <= motifs.length &&
    new Set(s.motifs).size === s.motifs.length &&
    s.motifs.every((name) => motifs.includes(name)) &&
    (s.weights === null ||
      (Array.isArray(s.weights) &&
        s.weights.length > 0 &&
        s.weights.length <= weightLevels.length &&
        s.weights.every(
          (level, i) => weightLevels.includes(level) && (!i || level > s.weights[i - 1]),
        ))) &&
    ['symmetric', 'concentric', 'semicircles'].includes(s.roundWaveStyle) &&
    typeof s.solidFrame === 'boolean' &&
    inRange(s.frameIndex, 0, s.count) &&
    Object.entries(flatRanges).every(([key, [, min, max]]) => inRange(s[key], min, max)) &&
    isColorMode(s.colorMode) &&
    typeof s.colorTarget === 'string' &&
    Object.hasOwn(targets, s.colorTarget) &&
    isColor(s.paper) &&
    isColor(s.ink) &&
    isSpace(s.space) &&
    Array.isArray(s.stops) &&
    s.stops.length === 4 &&
    s.stops.every(isColor) &&
    Array.isArray(s.freeHandles) &&
    s.freeHandles.length === 4 &&
    s.freeHandles.every((point, i) => point === null || isFreeHandle(point, i));
  if (!valid) throw new Error('Invalid composition');
  if (s.trim) {
    const { width, height, ppi } = s.trim;
    s.trim = { width, height, ppi };
  }
  s.freeHandles = s.freeHandles.map(
    (point) => point && { space: point.space, position: point.position },
  );
  return s;
}

export function savedCompositions(storage) {
  const entries = JSON.parse(storage.getItem(libraryKey) ?? '[]');
  return entries.map((entry) => {
    if (typeof entry.id !== 'string' || typeof entry.name !== 'string')
      throw new Error('Invalid entry');
    return { id: entry.id, name: entry.name, settings: readSnapshot(entry.settings) };
  });
}

export function saveComposition(storage, name, state) {
  const entries = savedCompositions(storage);
  const entry = {
    id: crypto.getRandomValues(new Uint32Array(4)).join('-'),
    name: name.trim() || 'Memphis ' + state.flatSeed,
    settings: readSnapshot(state),
  };
  storage.setItem(libraryKey, JSON.stringify([entry, ...entries]));
  return entry;
}

export function removeComposition(storage, id) {
  const next = savedCompositions(storage).filter((entry) => entry.id !== id);
  storage.setItem(libraryKey, JSON.stringify(next));
}
