import { outputPalette, luminance, productLocks } from './palette.mjs';
import { motifs, weightLevels, originalWeights, tileSpanLimit, frameSwatches } from './flat.mjs';
import { flatRanges } from './compositions.mjs';
import { artboardSize, presets, trimPatch } from './artboard.mjs';
import { randomStream } from './geometry.mjs';
import { details, selectionPatch, selectionFor } from './products.mjs';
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
  const random = randomStream(seed),
    pick = (items) => items[Math.floor(random() * items.length)];
  const fixed = (key) => state.pins.includes(key) || productLocks(state, key);
  const patch = {
    paletteSeed:
      fixed('palette') || fixed('colorMode') ? (state.paletteSeed ?? state.flatSeed) : null,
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
  put('flatSeed', seed);
  put('columns', 3 + Math.floor(random() * 12));
  const spanRoll = random();
  put('gutter', Math.round(random() ** 1.5 * 23));
  put('solidFrame', random() < 0.52);
  if ((patch.solidFrame ?? state.solidFrame) && patch.gutter === 0) patch.gutter = 3;
  const coverage = Math.floor(random() * 88) + 8;
  if (!fixed('palette')) put('coverage', coverage);
  choices('motifs', motifs, state.motifs, 0.27 + random() * 0.55);
  choices('weights', weightLevels, state.weights ?? originalWeights, 0.3 + random() * 0.5);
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
    isFloating(state) && ['placement', 'shapeSize', 'edgeStyle', 'scatter'].some(fixed);
  if (isFloating(state) || !fixed('edgeToEdge'))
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
    put('edgeStyle', fixed('scatter') && state.edgeStyle === 'scatter' ? 'scatter' : select(edges));
    if ((patch.edgeStyle ?? state.edgeStyle) === 'scatter')
      put('scatter', 20 + Math.floor(layout() * 81));
  }
  // Draw against the new grid, including a newly selected print area.
  put('span', 1 + Math.floor(spanRoll * tileSpanLimit({ ...state, ...patch })));
  const fill = random() < 0.5;
  if (!floating) put('edgeToEdge', fill);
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
  put('frameIndex', Math.floor(random() * ((patch.count ?? state.count) + 1)));
  // Preserve pinned choices. For unlocked neutrals, prefer a legible
  // pair over a sample pair that collapses on the selected substrate.
  if (!fixed('palette') && !fixed('colorMode')) {
    const current = { ...state, ...patch };
    const { base } = outputPalette(current);
    const ground = details(current.product)?.background ?? base.paper;
    const a = luminance(base.ink) + 0.05,
      b = luminance(ground) + 0.05;
    if (Math.max(a, b) / Math.min(a, b) < 2.5) patch.colorMode = 'pure';
  }
  return patch;
}

// Roll a single control without advancing the layout seed. Group rolls share
// Generate's selection, palette and contrast rules, including individual pins.
export function shuffleSetting(state, key, seed) {
  const fixed = (k) =>
    state.pins.includes(k) || state.pins.includes(parentPin(k)) || productLocks(state, k);
  if (fixed(key)) return {};
  const random = randomStream(seed);
  const pick = (items) => items[Math.floor(random() * items.length)];
  const another = (items, current = state[key]) => pick(items.filter((v) => v !== current));
  const option = (items) => {
    const value = another(items);
    return value === undefined ? {} : { [key]: value };
  };
  if (['motifs', 'weights', 'palette'].includes(key)) {
    const pins = [...state.pins, 'shape', 'output', 'frameIndex'];
    const roll = variation({ ...state, pins }, seed);
    const fields = {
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
      ],
    };
    return Object.fromEntries(fields[key].filter((k) => k in roll).map((k) => [k, roll[k]]));
  }
  if (key.startsWith('stop:')) {
    const i = Number(key.at(-1));
    const stops = [...state.stops],
      freeHandles = [...state.freeHandles];
    stops[i] =
      '#' +
      Math.floor(random() * 0x1000000)
        .toString(16)
        .padStart(6, '0')
        .toUpperCase();
    freeHandles[i] = null;
    return { stops, freeHandles };
  }
  if (key.startsWith('motifs:') || key.startsWith('weights:')) {
    const group = parentPin(key);
    const options = group === 'motifs' ? motifs : weightLevels;
    const value = options.find((v) => group + ':' + v === key);
    const active = new Set(state[group] ?? originalWeights);
    // Exchange this choice for one unlocked alternative. At the extremes
    // there may only be room to add or remove the clicked choice.
    const enabled = active.has(value);
    const replacement = pick(
      options.filter((v) => active.has(v) !== enabled && !fixed(group + ':' + v)),
    );
    if (enabled) {
      active.delete(value);
      if (replacement !== undefined) active.add(replacement);
    } else {
      active.add(value);
      if (replacement !== undefined) active.delete(replacement);
    }
    if (!active.size) return {};
    return { [group]: options.filter((v) => active.has(v)) };
  }
  if (key === 'flatSeed')
    return { flatSeed: seed, paletteSeed: state.paletteSeed ?? state.flatSeed };
  if (key === 'solidFrame' || key === 'edgeToEdge') return { [key]: !state[key] };
  if (key === 'shape') return option(shapes);
  if (key === 'placement') return option(['center', 'left', 'right']);
  if (key === 'edgeStyle') return option(edges);
  if (key === 'space') return option(['rgb', 'hsl', 'lab']);
  if (key === 'colorMode')
    return details(state.product)?.method === 'LASER_ETCHED'
      ? {}
      : option(['pure', 'endpoints', 'luminance', 'random']);
  if (key === 'frameIndex') {
    const { base, colors } = outputPalette(state);
    const swatches = frameSwatches(base, colors);
    return option(
      swatches.flatMap((c, i) => (c && c !== (swatches[state.frameIndex] ?? base.ink) ? [i] : [])),
    );
  }
  if (Object.hasOwn(flatRanges, key)) {
    const [, min, max] = flatRanges[key];
    const from = key === 'count' ? Math.max(min, state.frameIndex) : min;
    const to = key === 'span' ? tileSpanLimit(state) : max;
    const current = Math.min(state[key], to);
    const value = another(
      Array.from({ length: to - from + 1 }, (_, i) => i + from),
      current,
    );
    return value === undefined ? {} : { [key]: value };
  }
  if (key === 'output' && !state.product) {
    const { w, h } = artboardSize(state);
    const format = pick(presets.filter((p) => p.width !== w || p.height !== h));
    return { ...trimPatch(format), customSize: false, bleedMm: 0 };
  }
  const d = details(state.product);
  if (!d) return {};
  const current = state.product;
  const options = {
    productArea: [
      'area',
      d.item.areas.filter((a) => !fixed('palette') || a.method === d.method).map((a) => a.key),
    ],
    productSize: ['size', d.color?.sizes ?? []],
    productColor: [
      'color',
      d.item.colors.filter((c) => c.sizes.includes(current.size)).map((c) => c.name),
    ],
  };
  const product = { ...current };
  for (const [pin, [field, values]] of Object.entries(options)) {
    if (fixed(pin) || (key !== 'output' && key !== pin)) continue;
    const value = another(values, current[field]);
    if (value !== undefined) product[field] = value;
  }
  return { product: selectionFor(d.item, product) };
}
