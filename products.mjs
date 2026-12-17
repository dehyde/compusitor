import { artboardSize, ratio } from './artboard.mjs';
import catalog from './catalog.mjs';
import { knitGuides } from './knit-guides.mjs';

export const products = new Map(
  catalog.map(({ colors, areas, ...item }) => [
    item.id,
    {
      ...item,
      colors: colors.map(([name, hex, sizes]) => ({ name, hex, sizes })),
      areas: areas.map(([key, name, method, dimensions, region]) => ({
        slug: item.slug,
        key,
        name,
        method,
        dimensions,
        region,
      })),
    },
  ]),
);

export const methodName = (method) =>
  ({
    EMBROIDERY: 'Embroidery',
    KNITTING: 'Knitwear',
    ALL_OVER_PRINT: 'All-over print',
    LASER_ETCHED: 'Laser etching',
    SUBLIMATION: 'Sublimation',
    PRINTED: 'Print',
    STICKER: 'Sticker',
    DTFX: 'DTFx',
    DRINKWARE: 'Drinkware',
    PUZZLE: 'Puzzle',
    HOLO_STICKER: 'Holographic sticker',
    DIE_CUT_MAGNET: 'Magnet',
  })[method] ?? method;

const dimensionsInches = (value) => {
  const m = /^(\d+(?:\.\d+)?)(["']?) x (\d+(?:\.\d+)?)\2$/.exec(value);
  if (!m) return null;
  const scale = m[2] === "'" ? 12 : 1;
  return [Number(m[1]) * scale, Number(m[3]) * scale];
};

// The API describes a base print region. Only scale it to other physical
// sizes if its axes agree with the listed trim and share an equal allowance.
// A garment size or a yarn grid does not specify the printed dimensions.
export function areaSize(area, sizes, size) {
  if (!area?.dimensions) return null;
  const [w, h, ppi] = area.dimensions;
  const current = dimensionsInches(size);
  const first = dimensionsInches(sizes[0]);
  const raw = { width: w, height: h, ppi, bleedMm: 0, estimated: false };
  // Manufacturer working grids vary by garment size. Both wall calendar
  // templates instead use the same file dimensions, with different guides.
  const knit = knitGuides[area.slug]?.[size];
  if (knit && area.key === 'default') return { ...raw, width: knit[0], height: knit[1] };
  if (area.slug === 'wall-calendar-2027-printed' && ['8.26" x 11.69"', '11" x 17"'].includes(size))
    return raw;
  if (!first || !current || area.method === 'KNITTING') return raw;
  for (const rotated of [false, true]) {
    const [x, y] = rotated ? [...first].reverse() : first;
    const dx = w - Math.round(x * ppi),
      dy = h - Math.round(y * ppi);
    if (dx !== dy || dx < 0 || dx > ppi) continue;
    const [a, b] = rotated ? [...current].reverse() : current;
    const width = Math.round(a * ppi),
      height = Math.round(b * ppi);
    if (
      Math.max(width, height) + dx > 16384 ||
      Math.max(width, height) > 9 * Math.min(width, height)
    )
      return null;
    return { width, height, ppi, bleedMm: (dx * 12.7) / ppi, estimated: dx > 0 };
  }
  return size === sizes[0] ? raw : null;
}

function priority(area, product) {
  const main = ['front', 'embroidery_front', 'default', 'front_large', 'cover'].indexOf(area.key);
  // A label called “Outside Front” isn't the front of the garment.
  // Prefer an area with known dimensions over one with no template.
  const rank = main >= 0 ? main : /front/.test(area.key) ? 4 : 6;
  return (
    (/label/.test(area.key) ? 100 : 0) +
    (area.dimensions ? 0 : 30) +
    (area.method === product.method ? 0 : 10) +
    rank
  );
}

export function selectionFor(item, opts = {}) {
  const color = item.colors.find((c) => c.name === opts.color) ?? item.colors[0];
  const size = color?.sizes.includes(opts.size) ? opts.size : (color?.sizes[0] ?? '');
  const area =
    item.areas.find((a) => a.key === opts.area) ??
    [...item.areas].sort((a, b) => priority(a, item) - priority(b, item))[0];
  return { id: item.id, area: area?.key ?? '', color: color?.name ?? '', size };
}

export function details(product) {
  if (!product) return null;
  const item = products.get(product.id);
  if (!item) return null;
  const area = item.areas.find((a) => a.key === product.area);
  const color = item.colors.find((c) => c.name === product.color);
  const method = area?.method ?? item.method;
  // A single blank can mix ink and embroidery. The area takes precedence.
  // Full-color methods share a conservative print guide, not a device ICC.
  const target =
    { EMBROIDERY: 'thread', KNITTING: 'knit', LASER_ETCHED: 'etch' }[method] ?? 'print';
  const dimensions = areaSize(area, color?.sizes ?? [], product.size);
  // Knitted and all-over artwork defines its own base. Some listed colors
  // describe trim, frames or mug interiors, not the printable surface.
  const interior = /mug with color inside/i.test(item.name) ? (color?.hex ?? null) : null;
  const trimOnly =
    !!interior || /framed|all-over print/i.test(item.name) || item.method === 'ALL_OVER_PRINT';
  const background =
    color &&
    !trimOnly &&
    !/^(printed|knitted|all-over print|clear.*|matte|glossy|semi glossy|satin)$/i.test(color.name)
      ? color.hex
      : null;
  return { item, color, area, method, target, dimensions, background, interior, trimOnly };
}

// A blank print region must never inherit another product's pixels. Use the
// listed physical ratio for provisional work, or a neutral square if there
// isn't one. This is a preview size, never a verified printable region.
export function previewTrim(size) {
  const inches = dimensionsInches(size);
  if (inches) {
    const [w, h] = inches;
    // Keep the physical size intact at a practical preview resolution.
    if (w > 0 && h > 0 && Math.max(w, h) <= 9 * Math.min(w, h)) {
      const ppi = Math.min(150, Math.floor(16384 / Math.max(w, h)));
      if (ppi > 0) return { width: Math.round(w * ppi), height: Math.round(h * ppi), ppi };
    }
  }
  return { width: 1400, height: 1400, ppi: 300 };
}

export function productPatch(product) {
  const { target, dimensions, method } = details(product);
  const { width, height, ppi, bleedMm = 0 } = dimensions ?? previewTrim(product.size);
  const patch = {
    product,
    colorTarget: target,
    bleedMm,
    trim: { width, height, ppi },
    customSize: false,
  };
  if (method === 'LASER_ETCHED') patch.colorMode = 'pure';
  return patch;
}

// Changes of product, placement or size always load all template values as
// one undoable edit. A fabric-only change leaves custom bleed untouched.
export function selectionPatch(previous, product) {
  const sameArea =
    previous?.id === product.id && previous.area === product.area && previous.size === product.size;
  return sameArea ? { product } : productPatch(product);
}

export function sizeNote(detail, state) {
  if (!detail.dimensions) {
    if (state.customSize)
      return 'Using your custom dimensions. Check size and bleed in the Fourthwall designer.';
    return (
      (dimensionsInches(state.product.size)
        ? 'Preview based on the listed product size. '
        : 'Square preview only. ') +
      'Fourthwall doesn’t list the print area. Confirm size and bleed in its designer.'
    );
  }
  if (detail.dimensions.estimated)
    return 'Estimated bleed from the difference between the print area and finished size. Verify the trim in Fourthwall.';
  return 'Using the Fourthwall print area. No separate bleed is specified.';
}

// List only actual size variants for this blank. A physical size with no
// print specification can inform a preview, never a verified print ratio.
export function areaFormats(area, sizes) {
  return sizes.map((size) => {
    const d = areaSize(area, sizes, size);
    const physical = dimensionsInches(size);
    const trim = d ?? (physical ? previewTrim(size) : null);
    return {
      size,
      ratio: trim ? ratio(trim.width, trim.height) : null,
      preview: !d,
      physical: !!physical,
    };
  });
}

export function templateURL(item) {
  // Fourthwall's own method-switcher disables automatic method recommendations.
  return (
    'https://products.fourthwall.com/' +
    encodeURIComponent(item.slug) +
    '?recommendProductionMethod=false'
  );
}

// Catalog support is independent of the current composition's custom bleed.
// Check the same size calculation as the artboard. A base print rectangle
// may cover only the first size, and dimensions alone don't imply placement.
const support = new WeakMap();
export function productSupport(item) {
  if (support.has(item)) return support.get(item);
  let total = 0,
    sized = 0,
    automatic = 0,
    automaticAreas = 0;
  for (const area of item.areas) {
    const before = automatic;
    for (const { sizes } of item.colors) {
      for (const size of sizes) {
        total++;
        if (!areaSize(area, sizes, size)) continue;
        sized++;
        if (area.region) automatic++;
      }
    }
    if (automatic > before) automaticAreas++;
  }
  let tier;
  if (!item.colors.length) tier = 'unavailable';
  else if (!item.areas.length) tier = 'limited';
  else if (!automatic) tier = sized === total ? 'sized' : 'manual';
  else tier = automatic === total ? 'full' : 'partial';
  const sizing = !sized ? 'none' : sized === total ? 'all' : 'some';
  const info = { tier, sizing, automaticAreas };
  support.set(item, info);
  return info;
}

export const hasAutomaticPlacement = (item) => productSupport(item).automaticAreas > 0;

export const isPostcard = (product) => products.get(product?.id)?.slug === 'standard-postcard-printed';

// Unsized previews are for layout only. Export their vector artwork at a
// useful resolution for manual fitting, without inventing a factory template.
export function productArtwork(design) {
  const { area, dimensions } = details(design.product);
  const { width, height, ppi } = artboardSize(design);
  const provisional = !dimensions && !design.customSize;
  const scale = provisional ? Math.max(1, 4000 / Math.max(width, height)) : 1;
  const extra = dimensions && Math.round((dimensions.bleedMm * 2 * dimensions.ppi) / 25.4);
  const templateSized =
    !!dimensions && width === dimensions.width + extra && height === dimensions.height + extra;
  let reason = '';
  if (!area?.region || !dimensions) reason = 'Manual placement';
  else if (!templateSized) reason = 'Restore template bleed';
  return {
    key: design.product.area,
    label: area?.name ?? 'Artwork',
    reason,
    templateSized,
    provisional,
    width: Math.round(width * scale),
    height: Math.round(height * scale),
    ppi,
  };
}
