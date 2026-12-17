import { gridSettings } from './ornament-grid.mjs';
import { outputPalette, luminance, productLocks } from './palette.mjs';
import { accentVariation } from './accent.mjs';
import {
  fillModes,
  motifs,
  weightLevels,
  originalWeights,
  tileSpanLimit,
  frameSwatches,
} from './flat.mjs';
import { artboardSize, presets, trimPatch } from './artboard.mjs';
import { randomStream, textures } from './geometry.mjs';
import { ornamentChoices, ornamentSpanLimit } from './ornament.mjs';
import { borderVariation } from './ornament-borders.mjs';
import { layoutSeed } from './compositions.mjs';
import { details, selectionPatch, selectionFor, isPostcard } from './products.mjs';
import { shapes, edges, isFloating } from './silhouette.mjs';

export const pinGroups = {
  motifs: motifs.map((m) => 'motifs:' + m),
  weights: weightLevels.map((w) => 'weights:' + w),
  palette: [
    'stop:0',
    'stop:1',
    'stop:2',
    'stop:3',
    'space',
    'shift',
    'count',
    'coverage',
    'colorMode',
  ],
  output: ['productSize', 'productColor', 'productArea'],
};
export const parentPin = (key) => Object.keys(pinGroups).find((k) => pinGroups[k].includes(key));

export function variation(state, seed) {
  const cube = state.mode === 'cube';
  const ornament = state.mode === 'ornament';
  const classic = cube && state.cubeStyle === 'classic';
  const random = randomStream(seed),
    pick = (items) => items[Math.floor(random() * items.length)];
  const fixed = (key) => state.pins.includes(key) || productLocks(state, key);
  const patch = {
    paletteSeed:
      fixed('palette') || fixed('colorMode') ? (state.paletteSeed ?? layoutSeed(state)) : null,
  };
  const put = (key, val) => {
    if (!fixed(key)) patch[key] = val;
  };
  function choices(key, options, enabled, density) {
    if (fixed(key)) return;
    const unlocked = options.filter((v) => !fixed(key + ':' + v));
    if (!unlocked.length) return;
    const on = options.filter((v) =>
      unlocked.includes(v) ? random() < density : enabled.includes(v),
    );
    if (!on.length) on.push(pick(unlocked));
    if (on.length === enabled.length && on.every((v) => enabled.includes(v))) {
      const other = unlocked.filter((v) => !on.includes(v) || on.length > 1);
      if (other.length) {
        const v = pick(other);
        if (on.includes(v)) on.splice(on.indexOf(v), 1);
        else on.push(v);
      }
    }
    patch[key] = options.filter((v) => on.includes(v));
  }
  if (!fixed('flatSeed')) patch[cube ? 'seed' : 'flatSeed'] = seed;
  if (cube) {
    put('cubes', 4 + Math.floor(random() * 61));
    put('spacing', Math.round(random() ** 2 * 75));
    put('angle', Math.floor(random() * 360));
    if (!classic) {
      put('faceGrid', pick([1, 1, 1, 2, 2, 3]));
      put('faceSpan', 1 + Math.floor(random() * (patch.faceGrid ?? state.faceGrid)));
    }
  } else if (ornament) {
    const layout = pick(ornamentChoices.ornamentLayout);
    if (!fixed('shape')) patch.ornamentLayout = layout;
    put('symmetry', pick(ornamentChoices.symmetry));
    put('inlay', pick(['rosette', 'tiles', 'open']));
    if(state.gridBorders){
      put('columns', 6 + Math.floor(random()*9));
      put('rosetteCount',pick([1,1,1,2,2,3]));
      put('layers',pick([1,1,2,2,3]));
    } else {
      put('layers', 1 + Math.floor(random() * 5));
      put('borderWidth', 20 + Math.floor(random() * 41));
      put('rhythm', 4 + Math.floor(random() * 15));
      put('curvature', Math.round(random() * 100));
    }
    const borders = borderVariation(patch.layers ?? state.layers, random, state.gridBorders?6:5);
    if(state.gridBorders) borders.divisions=borders.bands.map(()=>pick([3,5,5,7]));
    if (!fixed('bands')) Object.assign(patch, borders);
  }
  const tiled = !ornament || (patch.inlay ?? state.inlay) === 'tiles';
  if (!cube && tiled && !(ornament && state.gridBorders)) put('columns', 3 + Math.floor(random() * (ornament ? 6 : 12)));
  const spanRoll = random();
  put('gutter', Math.round(random() ** 1.5 * 23));
  put('fillMode', pick(fillModes));
  if ((patch.fillMode ?? state.fillMode) === 'frame' && patch.gutter === 0) patch.gutter = 3;
  const coverage = Math.floor(random() * 88) + 8;
  if (!fixed('palette')) put('coverage', coverage);
  if (classic) choices('textures', textures, state.textures, 0.7);
  else {
    if (tiled) choices('motifs', motifs, state.motifs, 0.27 + random() * 0.55);
    choices('weights', weightLevels, state.weights ?? originalWeights, 0.3 + random() * 0.5);
  }
  if (patch.motifs && !fixed('motifs:Round waves')) patch.roundWaveStyle = 'symmetric';
  if (!fixed('output')) {
    const item = details(state.product)?.item;
    if (item) {
      const current = state.product;
      const color = pick(
        item.colors.filter(
          (c) =>
            (!fixed('productColor') || current.color === c.name) &&
            (!fixed('productSize') || c.sizes.includes(current.size)),
        ),
      );
      const areas = item.areas.filter(
        (a) => !fixed('palette') || a.method === details(current).method,
      );
      const options = selectionFor(item, {
        area: fixed('productArea') ? current.area : pick(areas)?.key,
        color: color?.name,
        size: fixed('productSize') ? current.size : pick(color?.sizes ?? []),
      });
      Object.assign(patch, selectionPatch(current, options));
    } else Object.assign(patch, trimPatch(pick(presets)), { bleedMm: 0, customSize: false });
  }
  // A pinned floating control must stay visible. Use its own random stream
  // so a shape pin doesn't change the palette or the pattern choices.
  const layout = randomStream(seed ^ 0x4310abcd);
  const select = (values) => values[Math.floor(layout() * values.length)];
  const floatingPin =
    isFloating(state) && (cube ? ['placement', 'shapeSize'] :
      ['placement', 'shapeSize', 'edgeStyle', 'scatter']).some(fixed);
  if (!ornament && (isFloating(state) || !fixed('edgeToEdge')))
    put('shape', select(floatingPin ? ['square', 'circle'] : shapes));
  const floating = isFloating({ ...state, ...patch });
  if (floating) {
    put('placement', select(['center', 'center', 'center', 'center', 'left', 'right']));
    const position = patch.placement ?? state.placement;
    let size =
      position === 'center' ? 52 + Math.floor(layout() * 40) : 22 + Math.floor(layout() * 17);
    if (Array.isArray(position)) {
      // Preserve a pinned manual center by limiting the new footprint.
      const [x, y] = position;
      const { w, h } = artboardSize({ ...state, ...patch });
      const room = Math.min(w * x, w * (1 - x), h * y, h * (1 - y));
      const max = Math.min(94, Math.floor((200 * room) / Math.min(w, h) - 2));
      size = Math.max(12, Math.floor(max * (0.56 + layout() * 0.44)));
    }
    put('shapeSize', size);
    if (!cube) put('edgeStyle', fixed('scatter') && state.edgeStyle === 'scatter' ? 'scatter' : select(edges));
    if (!cube && (patch.edgeStyle ?? state.edgeStyle) === 'scatter')
      put('scatter', 20 + Math.floor(layout() * 81));
  }
  if(ornament&&state.gridBorders&&patch.layers!==undefined)
    patch.layers=Math.min(patch.layers,gridSettings({...state,...patch}).maxRows);
  // Draw against the new grid, including a newly selected print area.
  if (!cube && tiled) {
    const limit = ornament ? ornamentSpanLimit : tileSpanLimit;
    put('span', 1 + Math.floor(spanRoll * limit({ ...state, ...patch })));
  }
  const fill = random() < 0.5;
  if (!floating && !isPostcard(patch.product ?? state.product)) put('edgeToEdge', fill);
  if (!fixed('palette')) {
    put('space', pick(['rgb', 'hsl', 'lab']));
    put('shift', Math.round((random() - 0.5) * 145));
    put(
      'count',
      Math.max(fixed('frameIndex') ? state.frameIndex : 2, 2 + Math.floor(random() * 9)),
    );
    if (details(patch.product ?? state.product)?.method !== 'LASER_ETCHED')
      put('colorMode', pick(['pure', 'endpoints', 'luminance', 'random']));
    if (!fixed('stops')) {
      patch.stops = state.stops.map((color, i) =>
        fixed('stop:' + i)
          ? color
          : '#' +
            Math.floor(random() * 16777216)
              .toString(16)
              .padStart(6, '0')
              .toUpperCase(),
      );
      patch.freeHandles = state.freeHandles.map((v, i) => (fixed('stop:' + i) ? v : null));
    }
  }
  // Preserve pinned choices. For unlocked neutrals, prefer a legible
  // pair over a sample pair that collapses on the selected substrate.
  if (
    !fixed('palette') &&
    state.accentContrast !== false &&
    details(patch.product ?? state.product)?.target !== 'etch'
  ) {
    const selected = accentVariation({ ...state, ...patch }, seed, fixed);
    if (patch.stops) patch.stops = selected.stops;
    put('colorMode', selected.colorMode);
    patch.accentContrast = true;
  } else if (!fixed('palette') && !fixed('colorMode')) {
    const current = { ...state, ...patch };
    const { base } = outputPalette(current);
    const ground = details(current.product)?.background ?? base.paper;
    const a = luminance(base.ink) + 0.05,
      b = luminance(ground) + 0.05;
    if (Math.max(a, b) / Math.min(a, b) < 2.5) patch.colorMode = 'pure';
  }
  if (!fixed('frameIndex')) {
    const { base, colors, surface } = outputPalette({ ...state, ...patch });
    patch.frameIndex = pick([...frameSwatches(base, colors, surface).keys()]);
  }
  return patch;
}

// Reuse Generate's selection and contrast rules, keeping the rest of the
// composition and the print area intact. Individual pins still apply.
const groupFields = {
  motifs: ['motifs', 'roundWaveStyle'],
  weights: ['weights'],
  palette: [
    'space',
    'shift',
    'coverage',
    'count',
    'colorMode',
    'stops',
    'freeHandles',
    'paletteSeed',
    'accentContrast',
  ],
};
export function shuffleGroup(state, key, seed) {
  if (!Object.hasOwn(groupFields, key) || state.pins.includes(key)) return {};
  const pins = [...state.pins, 'shape', 'inlay', 'output', 'frameIndex'];
  // Random ink/paper must be evaluated with the seed the print will keep.
  if (key === 'palette' && state.accentContrast !== false) pins.push('flatSeed');
  if (key !== 'palette') pins.push('palette');
  const roll = variation({ ...state, pins }, seed);
  return Object.fromEntries(groupFields[key].filter((k) => k in roll).map((k) => [k, roll[k]]));
}
