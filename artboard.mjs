import { formats } from './geometry.mjs';

// Trim is always an integral number of output pixels. The bleed is a physical
// length on each side, so changing resolution preserves the requested bleed.
export function artboardSize(settings) {
  const flat = settings.mode !== 'cube';
  const trim = flat && settings.trim;
  const [w, h] = trim ? [trim.width, trim.height] : formats[settings.format];
  const ppi = trim ? trim.ppi : 300;
  // Round the whole sheet once so 1/8 inch at 300 ppi adds exactly 75 px.
  const extra = flat ? Math.round(((settings.bleedMm ?? 0) * 2 * ppi) / 25.4) : 0;
  return { w, h, ppi, inset: extra / 2, width: w + extra, height: h + extra };
}

export function validArtboard(s) {
  if (typeof s.edgeToEdge !== 'boolean' || !Number.isFinite(s.bleedMm) || s.bleedMm < 0)
    return false;
  if (s.trim !== null) {
    const { width, height, ppi } = s.trim;
    if (
      ![width, height, ppi].every(Number.isInteger) ||
      ppi < 1 ||
      ppi > 1200 ||
      Math.min(width, height) < 1 ||
      Math.max(width, height) > 4 * Math.min(width, height)
    )
      return false;
  }
  const { w, h, width, height, inset } = artboardSize(s);
  return Math.max(width, height) <= 16384 && inset <= Math.min(w, h) / 2;
}

function ratio(w, h) {
  const gcd = (a, b) => (b ? gcd(b, a % b) : a);
  const unit = gcd(w, h);
  return w / unit + '∶' + h / unit;
}

// Fourthwall Enhanced Matte Paper Poster, plus standard front and default
// mug print areas. Each variant's designer overlay determines its own bleed.
export const posterSizes = [
  [5, 7],
  [8, 10],
  [10, 10],
  [11, 14],
  [12, 12],
  [12, 16],
  [12, 18],
  [14, 14],
  [16, 16],
  [16, 20],
  [18, 18],
  [18, 24],
  [20, 30],
  [24, 36],
];
export const presets = [];
function add(group, name, width, height, ppi = 300, id) {
  presets.push({ group, name, width, height, ppi, id: id ?? width + 'x' + height + '@' + ppi });
}
for (const [key, [w, h]] of Object.entries(formats))
  add('Aspect ratios', ratio(w, h) + ' · ' + key, w, h, 300, key);
for (const [w, h] of [
  [1200, 1500],
  [1200, 1800],
  [1200, 1680],
  [1100, 1400],
  [1080, 1920],
  [900, 1800],
]) {
  add('Aspect ratios', ratio(w, h), w, h);
  add('Aspect ratios', ratio(h, w), h, w);
}
for (const [w, h] of posterSizes)
  add('Fourthwall · Matte posters', 'Poster ' + w + ' × ' + h + ' in', w * 300, h * 300);
add('Fourthwall · Print areas', 'Shirt 12 × 16 in', 1800, 2400, 150);
add('Fourthwall · Print areas', 'Shirt 15 × 18 in', 2250, 2700, 150);
add('Fourthwall · Print areas', 'Mug 9 × 3.5 in', 2700, 1050);
add('Fourthwall · Print areas', 'Cap 5.9 × 2 in', 1770, 600);
add('Fourthwall · Print areas', 'Cap 4 × 2 in', 1200, 600);

export function matchingPreset({ w, h, ppi }) {
  return presets.find((p) => p.width === w && p.height === h && p.ppi === ppi);
}

export function trimPatch({ width, height, ppi }) {
  const key = matchingPreset({ w: width, h: height, ppi })?.id;
  if (key && Object.hasOwn(formats, key)) return { format: key, trim: null };
  return { trim: { width, height, ppi } };
}

// Extend the actual cut edges, including corners, using reflections of a
// single clipped drawing. All duplicates stay outside the finished print.
export function svgSheet(size, body, paper, mirror, label) {
  const { w, h, width, height, inset: b } = size;
  const sheet = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="${-b} ${-b} ${width} ${height}" role="img" aria-label="${label}">`;
  if (!b) return sheet + body + '</svg>';
  const base = `<rect x="${-b}" y="${-b}" width="${width}" height="${height}" fill="${paper}"/>`;
  // Nested viewport fixes percentage-based rectangles to the trim size.
  const artwork = `<svg id="trim-art" width="${w}" height="${h}" overflow="hidden">${body}</svg>`;
  let border = '';
  if (mirror) {
    for (const x of [-1, 0, 1])
      for (const y of [-1, 0, 1]) {
        if (!x && !y) continue;
        border += `<use href="#trim-art" transform="translate(${x > 0 ? 2 * w : 0} ${y > 0 ? 2 * h : 0}) scale(${x ? -1 : 1} ${y ? -1 : 1})"/>`;
      }
  }
  return sheet + base + artwork + border + '</svg>';
}
