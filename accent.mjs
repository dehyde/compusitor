import { randomStream } from './geometry.mjs';
import { fromHex, hex, spaces } from './vendor/color-coordinates/model.mjs';
import { outputPalette, luminance, productAnchor } from './palette.mjs';

export const contrastModes = ['auto', 'hue', 'saturation', 'lightness', 'a', 'b'];

function point(color) {
  const rgb = fromHex(color);
  const [l, a, b] = spaces.lab.coords(rgb);
  const [h, s] = spaces.hsl.coords(rgb);
  return { l, a, b, h, s, chroma: Math.hypot(a, b) };
}

const delta = (p, q) => Math.hypot(p.l - q.l, p.a - q.a, p.b - q.b);
function separation(p, q, mode) {
  // One unit is a design target, not an accessibility or print guarantee.
  // Hue is circular and becomes meaningless near the gray axis.
  const angle = Math.abs(p.h - q.h);
  const hue = (Math.min(angle, 360 - angle) / 95) * Math.min(1, p.chroma / 20, q.chroma / 20);
  const saturation = (Math.abs(p.s - q.s) / 45) * Math.min(1, p.chroma / 35);
  const lightness = Math.abs(p.l - q.l) / 35;
  const a = Math.abs(p.a - q.a) / 43;
  const b = Math.abs(p.b - q.b) / 43;
  return mode === 'auto'
    ? Math.max(hue, saturation, lightness, a, b)
    : { hue, saturation, lightness, a, b }[mode];
}

// Look for a single outlier among the actual sampled paints. Ink and paper
// must be distinguishable from it, but cannot win simply by being black/white.
export function chooseAccent(colors, { ink, paper }, mode = 'auto') {
  if (colors.length < 2) return null;
  const samples = colors.map(point);
  const bases = [point(ink), point(paper)];
  let best = null;
  for (const [i, p] of samples.entries()) {
    const margin = Math.min(...bases.map((q) => delta(p, q)));
    if (margin < 12) continue;
    const rest = samples.filter((_, j) => j !== i);
    const mean = (fn) => rest.reduce((sum, q) => sum + fn(q), 0) / rest.length;
    const difference = mean((q) => delta(p, q));
    if (difference < 3) continue;
    const axis = mean((q) => separation(p, q, mode));
    // Favor a standout relative to a close supporting group. Repeated
    // swatches from thread/yarn fitting count toward that group's weight.
    const nearest = Math.min(...rest.map((q) => delta(p, q)));
    const score = Math.min(axis, difference / 44, margin / 27);
    const rank = Math.min(1.25, score) + Math.min(0.38, nearest / 95);
    if (!best || rank > best.rank) best = { slot: i + 1, score, rank };
  }
  return best;
}

function legible({ base }) {
  const a = luminance(base.ink) + 0.05;
  const b = luminance(base.paper) + 0.05;
  return Math.max(a, b) / Math.min(a, b) >= 2.5;
}

// A soft group and one stronger endpoint, inspired by Memphis' soft4.
// Keep the actual Bézier handles editable. Never paint a synthetic swatch
// on top of a user's curve or move the product end or a pinned control.
function candidate(settings, fixed, random) {
  const axis =
    settings.contrastMode === 'auto'
      ? ['hue', 'hue', 'saturation', 'lightness', 'a', 'b'][Math.floor(random() * 6)]
      : settings.contrastMode;
  const end = fixed('stop:3') || (!fixed('stop:0') && random() < 0.5) ? 0 : 3;
  const anchor =
    productAnchor(settings) ?? (fixed('stop:' + (3 - end)) ? settings.stops[3 - end] : null);
  let [h, s, l] = anchor
    ? spaces.hsl.coords(fromHex(anchor))
    : [random() * 360, 24 + random() * 34, 47 + random() * 34];
  if (!anchor && (axis === 'a' || axis === 'b')) {
    h = (axis === 'a' ? 132 : 222) + (random() < 0.5 ? 180 : 0) + random() * 28;
  }
  if (!anchor && axis === 'saturation') s = 6 + random() * 10;
  if (!anchor && axis === 'lightness') l = random() < 0.5 ? 25 : 80;
  const angle =
    axis === 'lightness' || axis === 'saturation' ? random() * 45 : 130 + 100 * random();
  const light = axis === 'lightness' ? (l > 51 ? 20 : 83) : 44 + random() * 22;
  const spread = axis === 'lightness' ? 7 : 16;
  return settings.stops.map((color, i) => {
    if (fixed('stop:' + i)) return color;
    const coords =
      i === end
        ? [h + angle, 79 + random() * 21, light]
        : [
            h + random() * 48 - 24,
            Math.min(75, s + random() * 20 - 6),
            Math.max(15, Math.min(89, l + (random() * 2 - 1) * spread)),
          ];
    return hex(spaces.hsl.color(coords));
  });
}

export function accentVariation(settings, seed, fixed) {
  const random = randomStream(seed ^ 0x64c01ab);
  const movable = !fixed('stops') && settings.stops.some((_, i) => !fixed('stop:' + i));
  const mode = settings.contrastMode ?? 'auto';
  let best,
    rank = -1;
  // Keep a strong natural roll. Otherwise try a bounded number of curves
  // using a separate stream so retries never affect the seed or layout.
  for (let i = 0; i < (movable ? 10 : 1); i++) {
    const stops = i ? candidate(settings, fixed, random) : settings.stops;
    let colorMode = settings.colorMode;
    let output = outputPalette({ ...settings, stops });
    let accent = chooseAccent(output.colors, output.base, mode);
    if (!fixed('colorMode') && colorMode !== 'pure' && (!legible(output) || !accent)) {
      colorMode = 'pure';
      output = outputPalette({ ...settings, stops, colorMode });
      accent = chooseAccent(output.colors, output.base, mode);
    }
    const value = accent?.rank ?? 0;
    if (value > rank) {
      best = { stops, colorMode };
      rank = value;
    }
    if (accent?.score >= 1 && value >= 1.24) break;
  }
  return best;
}
