import { fromHex, hex, spaces } from './vendor/color-coordinates/model.mjs';
import { reference } from './print-gamut.mjs';

// Fourthwall embroidery guide. Transcribed *labels*, not RGB sampled from JPEG/WebP.
export const threads = {
  White: '#FFFFFF',
  Black: '#000000',
  Grey: '#96A1A8',
  'Old Gold': '#A67843',
  Gold: '#FFCC00',
  Orange: '#E25C27',
  Flamingo: '#CC3366',
  Red: '#CC3333',
  Maroon: '#660000',
  Navy: '#333366',
  Royal: '#005397',
  'Aqua / Teal': '#3399FF',
  Purple: '#6B5294',
  'Kelly Green': '#01784E',
  'Kiwi Green': '#7BA35A',
};

// Approximate display values only. Median of each swatch in Fourthwall's
// knitwear guide after converting its embedded Display P3 profile to sRGB.
// Order is left-to-right, top-to-bottom. These are not yarn measurements.
export const yarns = [
  '#6E5443',
  '#563C32',
  '#DDD3CC',
  '#DDA132',
  '#797979',
  '#090909',
  '#FCFAFA',
  '#EDD9D7',
  '#C0C1BC',
  '#CC5E39',
  '#D1773D',
  '#E1E0DC',
  '#999997',
  '#B47649',
  '#F76274',
  '#EDDDA6',
  '#343D56',
  '#D0C6AD',
  '#C6B4A9',
  '#ECA7B3',
  '#D6C5B4',
  '#6E8C4B',
  '#4D59BD',
  '#D52413',
  '#DDAAC8',
  '#257D98',
  '#155488',
  '#C6D1D0',
  '#566E9B',
  '#243F32',
  '#D68886',
  '#4D1C2A',
  '#404040',
  '#7F6A52',
  '#514273',
  '#48542C',
];

const lab = (hex) => spaces.lab.coords(fromHex(hex));
const distance = ([l, a, b], [x, y, z]) => Math.hypot(l - x, a - y, b - z);

// Find the subset minimizing the sum of nearest CIE76 distances. Count each
// distinct paint once, so that small accents matter as much as the paper.
// At most C(36,4) = 58,905 sets, pruned if the nearest possible choices fit.
export function fitSwatches(colors, swatches, limit, substrate = null) {
  const targets = swatches.map(lab);
  const costs = colors.map((hex) => {
    const point = lab(hex);
    return targets.map((target) => distance(point, target));
  });
  const closest = costs.map((row) => row.indexOf(Math.min(...row)));
  let indices = [...new Set(closest)];
  // A match to the fabric exposes it through the mask, using no thread.
  const ground = swatches.indexOf(substrate);
  if (indices.filter((i) => i !== ground).length > limit) {
    // A swatch that loses to the same alternative for every input can
    // never improve the solution. Prune before enumerating combinations
    // to keep the live curve responsive on touch devices.
    const useful = targets
      .map((_, i) => i)
      .filter(
        (i) =>
          i !== ground &&
          !targets.some(
            (_, j) =>
              i !== j &&
              costs.every((row) => row[j] <= row[i]) &&
              (j < i || costs.some((row) => row[j] < row[i])),
          ),
      );
    const chosen = ground < 0 ? [] : [ground];
    const slots = limit + chosen.length;
    let best = Infinity;
    function search(start) {
      if (chosen.length === slots) {
        let total = 0;
        for (const row of costs) {
          let nearest = Infinity;
          for (const i of chosen) nearest = Math.min(nearest, row[i]);
          total += nearest;
          if (total >= best) return;
        }
        best = total;
        indices = [...chosen];
        return;
      }
      for (let i = start; i <= useful.length - slots + chosen.length; i++) {
        chosen.push(useful[i]);
        search(i + 1);
        chosen.pop();
      }
    }
    search(0);
  }
  return new Map(
    colors.map((c, j) => {
      const k = indices.reduce((a, b) => (costs[j][b] < costs[j][a] ? b : a));
      return [c, swatches[k]];
    }),
  );
}

export const targets = {
  screen: 'Screen',
  print: 'CMYK guide',
  thread: 'Embroidery',
  knit: 'Knitwear',
};

function allowed(index) {
  return !!(reference.charCodeAt(index >> 3) & (1 << (index & 7)));
}

export function inReference(color) {
  const rgb = parseInt(color.slice(1), 16);
  return allowed(((rgb >> 19) << 10) | (((rgb >> 11) & 31) << 5) | ((rgb >> 3) & 31));
}

const cell = (i) => [i >> 10, (i >> 5) & 31, i & 31].map((c) => c * 8);
const center = (i) => cell(i).map((c) => (c + 3.5) / 255);
let candidates;
export function fitReference(color) {
  if (inReference(color)) return color;
  // Keep achromatic artwork neutral, even at the edge of the black point.
  if (/^#(..)\1\1$/i.test(color)) {
    const value = parseInt(color.slice(1, 3), 16);
    for (let step = 1; step < 256; step++) {
      for (const n of [value + step, value - step]) {
        if (n < 0 || n > 255) continue;
        const neutral = hex([n / 255, n / 255, n / 255]);
        if (inReference(neutral)) return neutral;
      }
    }
  }
  // Only build the search table when the print limit is first requested.
  if (!candidates) {
    candidates = [];
    for (let i = 0; i < 32768; i++) {
      if (allowed(i)) candidates.push([i, ...spaces.lab.coords(center(i))]);
    }
  }
  const [l, a, b] = lab(color);
  let best = Infinity,
    index;
  for (let j = 0; j < candidates.length; j++) {
    const c = candidates[j];
    const d = (c[1] - l) ** 2 + (c[2] - a) ** 2 + (c[3] - b) ** 2;
    if (d < best) {
      best = d;
      index = c[0];
    }
  }
  const rgb = fromHex(color);
  return hex(cell(index).map((n, i) => Math.max(n / 255, Math.min(rgb[i], (n + 7) / 255))));
}

// Material swatches live in the same color coordinates as the curve. The
// CMYK dots are a sparse illustration of the mask, never used for snapping.
export const materialDots = {
  screen: [],
  thread: Object.values(threads),
  knit: yarns,
  print: [],
};
for (let r = 0; r < 32; r += 4)
  for (let g = 0; g < 32; g += 4)
    for (let b = 0; b < 32; b += 4) {
      const i = (r << 10) | (g << 5) | b;
      if (allowed(i)) materialDots.print.push(hex(center(i)));
    }

// Share a single set of palette matches between artwork, plot and swatches.
// Camera moves and geometry edits do not change palette distances.
let last;
export function matchMaterials(colors, substrate = null) {
  const wanted = [...new Set(colors.map((c) => c.toUpperCase()))];
  const key = (substrate ?? '') + '/' + wanted.join('');
  if (last?.key === key) return last;
  const thread = fitSwatches(wanted, materialDots.thread, 6, substrate);
  const knit = fitSwatches(wanted, yarns, 4);
  const print = new Map(wanted.map((c) => [c, fitReference(c)]));
  const close = (map) => wanted.filter((c) => distance(lab(c), lab(map.get(c))) <= 5).length;
  const counts = {
    print: wanted.filter(inReference).length,
    thread: close(thread),
    knit: close(knit),
  };
  last = { key, wanted, print, thread, knit, counts };
  return last;
}

export function garmentAdvice(colors) {
  // An advisory for saturated colors, not a printer gamut or a pass/fail.
  const vivid = colors.some((c) => {
    const [, a, b] = lab(c);
    return Math.hypot(a, b) > 60;
  });
  return vivid
    ? 'For these brights on a dark T-shirt, try DTFx. DTG can mute them.'
    : 'DTG can soften colors on cotton. DTFx generally holds more contrast.';
}
