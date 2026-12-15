import catalog from './catalog.mjs';

export const products = new Map(
  catalog.map(({ colors, areas, ...item }) => [
    item.id,
    {
      ...item,
      colors: colors.map(([name, hex, sizes]) => ({ name, hex, sizes })),
      areas: areas.map(([key, name, method, dimensions, region]) => ({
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
  const main = ['front', 'embroidery_front', 'default', 'front_large'].indexOf(area.key);
  // Prefer the face of the item over an inside label, even when its
  // dimensions are only visible in the designer.
  const rank = main >= 0 ? main : /front/.test(area.key) ? 4 : /label/.test(area.key) ? 25 : 6;
  return (area.method === product.method ? 0 : 10) + rank + (area.dimensions ? 0 : 5);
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
  const target = method === 'EMBROIDERY' ? 'thread' : method === 'KNITTING' ? 'knit' : 'screen';
  const dimensions = areaSize(area, color?.sizes ?? [], product.size);
  // Knitted and all-over artwork defines its own base. Some listed colors
  // describe trim, frames or mug interiors, not the printable surface.
  const trimOnly =
    /color inside|framed|all-over print/i.test(item.name) || item.method === 'ALL_OVER_PRINT';
  const background =
    color &&
    !trimOnly &&
    !/^(printed|knitted|all-over print|clear.*|matte|glossy|semi glossy|satin)$/i.test(color.name)
      ? color.hex
      : null;
  return { item, color, area, method, target, dimensions, background, trimOnly };
}

export function productPatch(product) {
  const { target, dimensions, method } = details(product);
  const patch = { product, colorTarget: target, bleedMm: 0, customSize: false };
  if (dimensions) {
    const { width, height, ppi, bleedMm } = dimensions;
    Object.assign(patch, { trim: { width, height, ppi }, bleedMm });
  }
  if (method === 'LASER_ETCHED') patch.colorMode = 'pure';
  return patch;
}

export function sizeNote(detail) {
  if (!detail.dimensions)
    return 'Fourthwall gives no usable size for this selection. Check the template in its designer and set the dimensions here.';
  if (detail.dimensions.estimated)
    return 'Estimated bleed from the difference between the print area and finished size. Verify the trim in Fourthwall.';
  return 'Using the Fourthwall print area. No separate bleed is specified. Check the safe zone in its designer.';
}
