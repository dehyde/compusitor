import { divisions } from './grid-rim.mjs';
import { borderMotifs } from './ornament-borders.mjs';
import { products, selectionFor, details, selectionPatch, isPostcard } from './products.mjs';
import { validArtboard, maxAspectRatio } from './artboard.mjs';
import { targets } from './print-colors.mjs';
import { formats, cubeRanges, textures } from './geometry.mjs';
import { fillModes, motifs, weightLevels, originalWeights } from './flat.mjs';
import { shapeDefaults, shapes, validPlacement, edges } from './silhouette.mjs';
import { contrastModes } from './accent.mjs';
import { maxPanelAspect, ornamentKeys, validOrnament } from './ornament.mjs';

export const defaultPins = ['output', 'shape'];
const maxColumns = 14;
export const flatRanges = {
  columns: ['Grid columns', 3, maxColumns, ''],
  // Serialization bounds include pinned spans saved on taller artboards.
  span: ['Maximum tile span', 1, maxColumns * maxAspectRatio, ''],
  gutter: ['Gutter', 0, 30, '%'],
  count: ['Curve samples', 2, 12, ''],
  shift: ['Sample shift', -100, 100, '%'],
  coverage: ['Accent coverage', 0, 100, '%'],
  shapeSize: ['Shape size', 12, 94, '%'],
  scatter: ['Fragmentation', 0, 100, '%'],
};
export const layoutSeed = (s) => s.mode === 'cube' ? s.seed : s.flatSeed;
export const printName = (s) => (s.mode === 'cube' ? 'Box Matrix ' : s.mode === 'ornament' ? 'Ornament ' : 'Memphis ') + layoutSeed(s);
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
  'shape',
  'placement',
  'edgeStyle',
  'motifs',
  'motifBalance',
  'singleCellShapes',
  'requireSquareShapes',
  'tileEdits',
  'weights',
  'roundWaveStyle',
  'fillMode',
  'frameIndex',
  'stops',
  'freeHandles',
  'space',
  'colorMode',
  'accentContrast',
  'contrastMode',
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

// Only print settings travel with the artwork. Imported SVG markup
// never enters the page. We render fresh geometry from validated values.
export function snapshot(state) {
  const values = Object.fromEntries(fields.map((key) => [key, state[key]]));
  // Absence of a mode identifies legacy flat prints.
  if (state.mode === 'cube') {
    values.mode = 'cube';
    for (const key of ['seed', ...Object.keys(cubeRanges), 'textures', 'cubeStyle'])
      values[key] = state[key];
  }
  if (state.mode === 'ornament') {
    values.mode = 'ornament';
    for (const key of ornamentKeys) values[key] = state[key];
    if (state.gridBorders === undefined) values.gridBorders = false;
  }
  if (values.colorTarget === undefined) values.colorTarget = 'screen';
  if (values.paletteSeed === undefined) values.paletteSeed = null;
  if (values.customSize === undefined) values.customSize = false;
  if (values.product === undefined) values.product = null;
  if (values.tileEdits === undefined) values.tileEdits = {};
  if (values.motifBalance === undefined) values.motifBalance = null;
  // Legacy artwork keeps its exact tile colors until its first palette roll.
  if (values.accentContrast === undefined) values.accentContrast = null;
  if (values.contrastMode === undefined) values.contrastMode = 'auto';
  if (values.singleCellShapes === undefined) values.singleCellShapes = false;
  if (values.requireSquareShapes === undefined) values.requireSquareShapes = false;
  if (values.pins === undefined) values.pins = defaultPins;
  // Legacy gallery entries and editable SVGs used a single frame checkbox.
  if (values.fillMode === undefined) {
    if (state.solidFrame !== undefined && typeof state.solidFrame !== 'boolean')
      throw Error('Invalid frame setting');
    values.fillMode = state.solidFrame ? 'frame' : 'none';
  }
  if (Array.isArray(values.pins))
    values.pins = values.pins.map((key) => (key === 'solidFrame' ? 'fillMode' : key));
  if (values.trim === undefined) values.trim = null;
  if (values.bleedMm === undefined) values.bleedMm = 0;
  if (values.edgeToEdge === undefined) values.edgeToEdge = false;
  for (const [key, value] of Object.entries(shapeDefaults)) {
    if (values[key] === undefined) values[key] = value;
  }
  return structuredClone(values);
}

// The active area stays at the top level for old files and single-image SVG
// export. Account saves also include the other areas, never nested workspaces.
export function readSnapshot(data) {
  const current = readArea(data);
  if (data.otherAreas === undefined) return current;
  const others = data.otherAreas;
  const product = current.product;
  const expected = product ? products.get(product.id).areas.length : 0;
  if (!Array.isArray(others) || others.length > Math.max(0, expected - 1))
    throw Error('Invalid print areas');
  if (!others.length) return current;
  const seen = new Set([product.area]);
  current.otherAreas = others.map((entry) => {
    if (!entry || entry.otherAreas !== undefined) throw Error('Nested print areas');
    const area = readArea(entry);
    const next = area.product;
    if (
      !next ||
      next.id !== product.id ||
      next.color !== product.color ||
      next.size !== product.size ||
      seen.has(next.area)
    )
      throw Error('Inconsistent product areas');
    seen.add(next.area);
    return area;
  });
  return current;
}

// Only user-pinnable design controls travel across print areas. Output pins
// control variation, never the physical dimensions or method of another side.
const sharedFields = [
  ...Object.keys(flatRanges),
  'flatSeed',
  'edgeToEdge',
  'shape',
  'placement',
  'edgeStyle',
  'fillMode',
  'frameIndex',
  'space',
  'colorMode',
];
export function syncAreaPins(source, areas = source.otherAreas) {
  if (!areas?.length) return;
  const pins = new Set(source.pins);
  const shared = { pins: source.pins };
  for (const key of sharedFields) if (pins.has(key)) shared[key] = source[key];
  if (pins.has('palette')) {
    for (const key of [
      'space',
      'shift',
      'count',
      'coverage',
      'colorMode',
      'accentContrast',
      'contrastMode',
    ])
      shared[key] = source[key];
  }
  if (pins.has('palette') || pins.has('colorMode')) {
    shared.ink = source.ink;
    shared.paper = source.paper;
    // Random ink and paper must be independent of each area's layout seed.
    shared.paletteSeed =
      source.paletteSeed ?? (source.colorMode === 'random' ? layoutSeed(source) : null);
  }
  if (pins.has('motifs') || pins.has('motifs:Round waves'))
    shared.roundWaveStyle = source.roundWaveStyle;
  if (pins.has('motifs')) {
    shared.motifBalance = source.motifBalance;
    shared.singleCellShapes = source.singleCellShapes;
    shared.requireSquareShapes = source.requireSquareShapes;
  }
  for (const key of ['motifs', 'weights']) {
    if (pins.has(key)) shared[key] = source[key];
  }
  const choices = [
    ['motifs', motifs],
    ['weights', weightLevels],
  ].filter(([key]) => !pins.has(key) && source.pins.some((pin) => pin.startsWith(key + ':')));
  for (const area of areas) {
    Object.assign(area, structuredClone(shared));
    if (source.mode === 'ornament' && area.mode === 'ornament') {
      for (const key of ornamentKeys)
        if ((source.gridBorders === area.gridBorders || !['layers','bands','bandTrim','divisions'].includes(key)) &&
          pins.has(key === 'ornamentLayout' ? 'shape' : ['bandTrim','divisions'].includes(key) ? 'bands' : key))
          area[key] = structuredClone(source[key]);
    }
    if (source.mode === 'cube' && area.mode === 'cube') {
      for (const key of [...Object.keys(cubeRanges), 'cubeStyle', 'textures'])
        if (pins.has(key)) area[key] = structuredClone(source[key]);
      if (pins.has('flatSeed')) area.seed = source.seed;
    }
    for (let i = 0; i < 4; i++) {
      if (pins.has('palette') || pins.has('stops') || pins.has('stop:' + i)) {
        area.stops[i] = source.stops[i];
        area.freeHandles[i] = structuredClone(source.freeHandles[i]);
      }
    }
    for (const [key, values] of choices) {
      const active = source[key] ?? originalWeights;
      const local = area[key] ?? originalWeights;
      // Motif order is part of the seeded print. Leave the local order intact
      // and append any newly enabled choices. Weights are always ascending.
      const changed = values.filter(
        (value) => pins.has(key + ':' + value) && active.includes(value) !== local.includes(value),
      );
      if (!changed.length) continue;
      const next = local.filter((value) => !changed.includes(value));
      next.push(...changed.filter((value) => active.includes(value)));
      if (!next.length) next.push(active[0]);
      area[key] = key === 'weights' ? next.sort((a, b) => a - b) : next;
    }
    if (pins.has('frameIndex')) area.count = Math.max(area.count, area.frameIndex);
    else area.frameIndex = Math.min(area.frameIndex, area.count);
  }
}

export function selectProduct(state, product) {
  if (!product)
    return { product: null, otherAreas: [], ...(state.product ? { colorTarget: 'screen' } : {}) };
  const item = products.get(product.id);
  const current = snapshot(state);
  const previous = new Map();
  if (state.product?.id === product.id) {
    for (const design of [current, ...(state.otherAreas ?? [])])
      previous.set(design.product.area, design);
  }
  const designFor = (area) => {
    const from = previous.get(area) ?? current;
    return { ...structuredClone(from), ...selectionPatch(from.product, { ...product, area }) };
  };
  const otherAreas = item.areas.filter((a) => a.key !== product.area).map((a) => designFor(a.key));
  const selected = designFor(product.area);
  if (!previous.size && isPostcard(product) && !current.pins.includes('edgeToEdge'))
    selected.edgeToEdge = true;
  if (previous.size) syncAreaPins(current, [selected, ...otherAreas]);
  return { ...selected, otherAreas };
}

// An edit can refer only to palette slots and supported single choices.
// Keep a temporarily missing sample index when the color count is reduced.
function validTileEdits(edits) {
  if (!edits || typeof edits !== 'object' || Array.isArray(edits)) return false;
  const entries = Object.entries(edits);
  return (
    entries.length <= maxColumns * maxColumns * (maxAspectRatio + 3 * maxPanelAspect) + 64 * 5 * 9 &&
    entries.every(
      ([key, edit]) =>
        (/^(?:o:)?\d{1,10}(?::\d{1,4}){6}(?:\/[3579]\.\d{1,5}){0,3}$/.test(key) ||
          /^m:\d{1,10}:\d{1,2}:[0-5]:[1-3]:[0-2]:[0-2]:[1-3]:[1-3]$/.test(key)) &&
        edit &&
        typeof edit === 'object' &&
        !Array.isArray(edit) &&
        Object.entries(edit).every(([field, value]) => {
          if (field === 'solid') return typeof value === 'boolean';
          if (field === 'motif') return motifs.includes(value);
          if (field === 'border') return !key.startsWith('m:') && (value === 'None' || borderMotifs.includes(value));
          if (field === 'division') return !key.startsWith('m:') && divisions.includes(value);
          if (field === 'level') return weightLevels.includes(value);
          if (field === 'foreground' || field === 'background')
            return inRange(value, -1, flatRanges.count[2]);
          return false;
        }),
    )
  );
}

function readArea(data) {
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
    const { target } = details(clean);
    // Earlier files stored Screen for ink and laser areas. Upgrade only that
    // old default, preserving the requested colors and every curve handle.
    if (s.colorTarget === 'screen' && (target === 'print' || target === 'etch'))
      s.colorTarget = target;
    if (Object.keys(clean).some((k) => clean[k] !== s.product[k]) || target !== s.colorTarget)
      throw Error('Invalid product option');
    s.product = clean;
  }
  if (s.mode === 'ornament' && !validOrnament(s)) throw Error('Invalid ornament settings');
  if (s.mode === 'cube' && !(
    inRange(s.seed, 0, 4294967295) &&
    Object.entries(cubeRanges).every(([key, [, min, max]]) => inRange(s[key], min, max)) &&
    ['motifs', 'classic'].includes(s.cubeStyle) &&
    Array.isArray(s.textures) && s.textures.length > 0 && s.textures.length <= textures.length &&
    s.textures.every((name) => textures.includes(name)) && new Set(s.textures).size === s.textures.length
  )) throw Error('Invalid Box Matrix settings');
  const valid =
    typeof s.customSize === 'boolean' &&
    shapes.includes(s.shape) &&
    validPlacement(s.placement) &&
    edges.includes(s.edgeStyle) &&
    (s.paletteSeed === null || inRange(s.paletteSeed, 0, 4294967295)) &&
    Array.isArray(s.pins) &&
    s.pins.length <= 100 &&
    s.pins.every((key) => typeof key === 'string' && /^[a-z0-9 :_-]{1,45}$/i.test(key)) &&
    inRange(s.flatSeed, 0, 4294967295) &&
    typeof s.format === 'string' &&
    Object.hasOwn(formats, s.format) &&
    validArtboard(s) &&
    validTileEdits(s.tileEdits) &&
    (s.motifBalance === null ||
      (Array.isArray(s.motifBalance) &&
        [3, 4].includes(s.motifBalance.length) &&
        s.motifBalance.every((n) => inRange(n, 0, 100)) &&
        s.motifBalance.reduce((sum, n) => sum + n, 0) === 100)) &&
    (s.accentContrast === null || typeof s.accentContrast === 'boolean') &&
    contrastModes.includes(s.contrastMode) &&
    typeof s.singleCellShapes === 'boolean' &&
    typeof s.requireSquareShapes === 'boolean' &&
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
    fillModes.includes(s.fillMode) &&
    inRange(s.frameIndex, -1, s.count) &&
    Object.entries(flatRanges).every(([key, [, min, max]]) => inRange(s[key], min, max)) &&
    isColorMode(s.colorMode) &&
    typeof s.colorTarget === 'string' &&
    (Object.hasOwn(targets, s.colorTarget) || (s.product && s.colorTarget === 'etch')) &&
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

export function readEntry(entry) {
  if (typeof entry?.id !== 'string' || typeof entry.name !== 'string')
    throw new Error('Invalid entry');
  return { id: entry.id, name: entry.name, settings: readSnapshot(entry.settings) };
}

// Listing is tolerant of individual old or damaged projects. Writes and imports
// remain strict so a partial read can never overwrite a collection.
export function readGallery(records) {
  const entries = [];
  for (const record of records) {
    try {
      entries.push(readEntry(record));
    } catch {
      /* Leave the stored original intact. */
    }
  }
  return { entries, unavailable: records.length - entries.length };
}
export function previousGallery(storage) {
  return readGallery(JSON.parse(storage.getItem(libraryKey) ?? '[]'));
}
export function savedCompositions(storage) {
  const entries = JSON.parse(storage.getItem(libraryKey) ?? '[]');
  return entries.map(readEntry);
}

export function saveComposition(storage, name, state) {
  const entries = savedCompositions(storage);
  const entry = {
    id: crypto.getRandomValues(new Uint32Array(4)).join('-'),
    name: name.trim() || printName(state),
    settings: readSnapshot(state),
  };
  storage.setItem(libraryKey, JSON.stringify([entry, ...entries]));
  return entry;
}

export function removeComposition(storage, id) {
  const next = savedCompositions(storage).filter((entry) => entry.id !== id);
  storage.setItem(libraryKey, JSON.stringify(next));
}
