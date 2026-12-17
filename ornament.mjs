import { gridArt, gridDefaults, gridSettings } from './ornament-grid.mjs';
import { divisions } from './grid-rim.mjs';
import { randomStream } from './geometry.mjs';
import { artboardSize, suggestedInset, svgSheet } from './artboard.mjs';
import { details } from './products.mjs';
import { chooseAccent } from './accent.mjs';
import { luminance } from './palette.mjs';
import { borderMotifs, tileBorder } from './ornament-borders.mjs';
import {
  cell,
  frameSwatches,
  originalWeights,
  partition,
  printLayers,
  tilePainter,
} from './flat.mjs';

export const ornamentChoices = {
  ornamentLayout: ['frame', 'medallion', 'triptych'],
  inlay: ['rosette', 'tiles', 'open'],
  symmetry: ['mirror', 'repeat', 'free'],
};
export const ornamentRanges = {
  layers: ['Border rows', 0, 6, ''],
  borderWidth: ['Border width', 14, 70, '%'],
  rhythm: ['Rhythm', 4, 18, ''],
  curvature: ['Curvature', 0, 100, '%'],
};
// Keep the first beta's artwork available only for previously saved prints.
const legacyStyles = ['Pearls', 'Lotus', 'Diamonds', 'Plait', 'Fans', 'Key'];
const legacyTrims = ['Pearls', 'Plait', 'Diamonds', 'Key'];
export const ornamentDefaults = {
  ornamentLayout: 'medallion',
  inlay: 'rosette',
  symmetry: 'mirror',
  ...gridDefaults,
  layers: 1,
  borderWidth: 43,
  rhythm: 10,
  curvature: 78,
  bands: ['Pills', 'Round waves', 'Solid diamond', 'Chevron strip', 'Plus', 'Heart'],
  bandTrim: Array(6).fill('None'),
};
export const ornamentKeys = Object.keys(ornamentDefaults);
// The links open ordinary editable settings. No baked artwork or separate preview path.
const studies = {
  frame: {
    flatSeed: 60534,
    inlay: 'tiles',
    columns: 10,
    span: 2,
    rhythm: 8,
    borderWidth: 34,
    bands: ['Round waves', 'Full chevrons', 'Plus', 'Round waves', 'Heart', 'Sun'],
    motifs: ['Arcs', 'Diagonals', 'Solid diamond', 'Plus', 'Rings', 'Round waves', 'Sun'],
    weights: [1, 2, 3],
    gutter: 6,
    stops: ['#152C30', '#239F8B', '#F45A20', '#F8E9C9'],
  },
  medallion: {
    flatSeed: 1993,
    rhythm: 8,
    columns: 8,
    layers: 2,
    curvature: 68,
    borderWidth: 49,
    bands: ['Solid diamond', 'Pills', 'Round waves', 'Sun', 'Waves', 'Heart'],
    bandTrim: ['None', 'Solid diamond', 'None', 'None', 'None', 'None'],
    stops: ['#211C46', '#4B5EF7', '#F34036', '#FFE9C7'],
    gutter: 3,
  },
  triptych: {
    flatSeed: 2018,
    columns: 14,
    inlay: 'tiles',
    rhythm: 7,
    curvature: 99,
    borderWidth: 27,
    layers: 2,
    bands: ['Chevron strip', 'Sun', 'Waves', 'Solid heart', 'Pills', 'Smiley'],
    weights: [2, 3],
    motifs: ['Arcs', 'Rings', 'Solid diamond', 'Sun', 'Stripes', 'Pills'],
    stops: ['#48152A', '#CF3715', '#F5991E', '#FAE5BC'],
    gutter: 5,
  },
};
export function ornamentStudy(layout) {
  if (!Object.hasOwn(studies, layout)) return null;
  return structuredClone({
    ...ornamentDefaults,
    mode: 'ornament',
    ornamentLayout: layout,
    format: 'Square',
    colorMode: 'endpoints',
    coverage: 46,
    count: 5,
    fillMode: 'background',
    frameIndex: -1,
    ...studies[layout],
  });
}

export function upgradeDraftBorders(s) {
  if (
    !s.bands?.some((name) => legacyStyles.includes(name)) &&
    !s.bandTrim?.some((name) => legacyTrims.includes(name))
  )
    return;
  const replacement = {
    Pearls: 'Rings',
    Lotus: 'Round waves',
    Diamonds: 'Solid diamond',
    Plait: 'Waves',
    Fans: 'Chevron strip',
    Key: 'Full chevrons',
  };
  const substitute = (name) => replacement[name] ?? name;
  s.bands = s.bands.map(substitute);
  s.bandTrim = s.bandTrim.map(substitute);
}

export function gridUpgrade(s) {
  const copy = structuredClone(s);
  upgradeDraftBorders(copy);
  return {
    ...structuredClone(gridDefaults),
    layers: 1,
    bands: copy.bands.concat('Heart').slice(0, 6),
    bandTrim: copy.bandTrim.concat('None').slice(0, 6),
  };
}

export function validOrnament(s) {
  const length = s.gridBorders ? 6 : 5;
  if (s.gridBorders !== undefined && typeof s.gridBorders !== 'boolean') return false;
  if (s.gridBorders) {
    if (
      !Array.isArray(s.divisions) ||
      s.divisions.length !== 6 ||
      !s.divisions.every((v) => divisions.includes(v)) ||
      !Number.isInteger(s.rosetteCount) ||
      s.rosetteCount < 1 ||
      s.rosetteCount > 4
    )
      return false;
  } else if (s.layers < 1 || s.layers > 5) return false;
  return (
    Object.entries(ornamentRanges).every(
      ([k, [, a, b]]) => Number.isInteger(s[k]) && s[k] >= a && s[k] <= b,
    ) &&
    Object.entries(ornamentChoices).every(([k, values]) => values.includes(s[k])) &&
    Array.isArray(s.bands) &&
    s.bands.length === length &&
    s.bands.every(
      (b) => borderMotifs.includes(b) || (!s.gridBorders && legacyStyles.includes(b)),
    ) &&
    Array.isArray(s.bandTrim) &&
    s.bandTrim.length === length &&
    s.bandTrim.every(
      (b) =>
        b === 'None' || borderMotifs.includes(b) || (!s.gridBorders && legacyTrims.includes(b)),
    )
  );
}

const tau = Math.PI * 2;
const num = (n) => Math.round(n * 1e5) / 1e5;
const xy = (x, y) => num(x) + ' ' + num(y);
const path = (d, fill) => `<path d="${d}" fill="${fill}" fill-rule="evenodd"/>`;
const line = (d, stroke, weight) =>
  `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${num(weight)}" stroke-linejoin="round"/>`;
const dot = (x, y, r, paint) =>
  `<circle cx="${num(x)}" cy="${num(y)}" r="${num(r)}" fill="${paint}"/>`;
const rect = (x, y, w, h, fill) =>
  `<rect x="${num(x)}" y="${num(y)}" width="${num(w)}" height="${num(h)}" fill="${fill}"/>`;
const map = (n, fn) => Array.from({ length: n }, (_, i) => fn(i)).join('');
const place = (x, y, angle, body) =>
  `<g transform="translate(${xy(x, y)}) rotate(${num(angle)})">${body}</g>`;
const diamond = (x, y, a, b, paint) =>
  path(
    'M' + xy(x, y - b) + 'L' + xy(x + a, y) + ' ' + xy(x, y + b) + ' ' + xy(x - a, y) + 'Z',
    paint,
  );

// A narrow guard, a broad main band and smaller inner bands share one
// thickness budget. Inset every edge equally, regardless of aspect ratio.
export function borderPlan(s, w, h) {
  const round = s.ornamentLayout === 'medallion';
  const pad = s.edgeToEdge ? 0 : suggestedInset(w, h);
  const span = Math.min(w, h) - 2 * pad;
  const width = round ? span : w - 2 * pad,
    height = round ? span : h - 2 * pad;
  const total = (span * s.borderWidth) / 200;
  const parts = [[8], [3, 8], [3, 8, 4], [3, 8, 3, 5], [3, 8, 3, 5, 2]][s.layers - 1];
  const unit = total / parts.reduce((a, b) => a + b);
  const gap = (unit * 2 * s.gutter) / 100;
  let depth = 0;
  const box = (d) => ({
    x: (w - width) / 2 + d,
    y: (h - height) / 2 + d,
    w: width - 2 * d,
    h: height - 2 * d,
    round,
  });
  const layers = parts.map((part, i) => {
    const layer = {
      ...box(depth + gap),
      thickness: part * unit - gap,
      style: s.bands[i],
      trim: s.bandTrim[i],
    };
    depth += part * unit;
    return layer;
  });
  return { layers, outer: box(0), field: box(total + gap), gap };
}

// Subdivide a single band without moving the adjacent bands or the field.
export function strips(b) {
  if (b.trim === 'None') return [b];
  const t = b.thickness / 6;
  const strip = (i, count, style) => ({
    x: b.x + i * t,
    y: b.y + i * t,
    w: b.w - 2 * i * t,
    h: b.h - 2 * i * t,
    round: b.round,
    thickness: count * t,
    style,
    trim: 'None',
  });
  return [strip(0, 1, b.trim), strip(1, 4, b.style), strip(5, 1, b.trim)];
}

function outline({ x, y, w, h, round }, inset = 0) {
  const a = x + inset,
    b = y + inset,
    dx = w - 2 * inset,
    dy = h - 2 * inset;
  if (!round) return 'M' + xy(a, b) + 'h' + num(dx) + 'v' + num(dy) + 'h' + num(-dx) + 'Z';
  const arc = 'a' + xy(dx / 2, dx / 2) + ' 0 1 0 ';
  return 'M' + xy(a, y + h / 2) + arc + xy(dx, 0) + arc + xy(-dx, 0) + 'Z';
}

// The same unit is reflected about the axes, repeated verbatim, or drawn
// independently. The layout stream is independent of the palette stream.
function repeatIndex(i, n, symmetry) {
  if (symmetry === 'repeat') return 0;
  if (symmetry === 'free') return i;
  return Math.min(i, n - 1 - i);
}

function palette(s, colors) {
  const { ink, paper } = s;
  const accents = colors.filter((c) => c !== ink && c !== paper);
  const key = s.accentContrast && chooseAccent(colors, s, s.contrastMode);
  const main = key ? colors[key.slot - 1] : accents[0];
  const contrast = (a, b) => {
    const l = luminance(a) + 0.05,
      r = luminance(b) + 0.05;
    return Math.max(l / r, r / l);
  };
  const seed = (index) => randomStream(s.flatSeed ^ Math.imul(index + 1, 0x9e3779b9));
  const accent = (index, bg, fallback, bias = 1) => {
    const random = seed(index);
    if (!accents.length || random() >= (s.coverage * bias) / 100) return fallback;
    const candidates = accents.filter((c) => contrast(c, bg) > 1.65);
    if (main && candidates.includes(main) && (bias > 1 || random() < 0.55)) return main;
    return candidates[Math.floor(random() * candidates.length)] ?? fallback;
  };
  const weights = s.weights ?? originalWeights;
  const level = (index) => weights[Math.floor(seed(index)() * weights.length)];
  const pen = (index) => [1.55, 1.25, 1, 0.8, 0.6][level(index) - 1];
  return {
    ink,
    paper,
    accent,
    seed,
    level,
    pen,
    curve: s.curvature / 100,
    symmetry: s.symmetry,
    rhythm: s.rhythm,
  };
}

// Coordinates within a repeat run from -1 to 1 on each axis. On rings the
// horizontal coordinate is angular distance, so adjacent ends meet at 2π.
function legacyUnit(style, point, radius, fg, bg, tint, pen, curve, variant) {
  const p = (x, y) => point(x, y).map(num).join(' ');
  const node = (x, y, r, color) => dot(...point(x, y), r * radius, color);
  const polygon = (ax, ay, color) =>
    path('M' + p(0, -ay) + 'L' + p(ax, 0) + ' ' + p(0, ay) + ' ' + p(-ax, 0) + 'Z', color);
  const k = variant ? 0.76 : 1;
  const w = radius * 0.105 * pen;
  if (style === 'Pearls') {
    return (
      node(0, 0, 0.67 * k, fg) +
      node(0, 0, 0.43 * k, bg) +
      node(0, 0, 0.29 * k, tint) +
      node(-0.86, 0, 0.075, fg) +
      node(0.86, 0, 0.075, fg)
    );
  }
  if (style === 'Diamonds') {
    return (
      polygon(0.97, 0.92, fg) +
      polygon(0.72, 0.69, bg) +
      (variant ? node(0, 0, 0.37, tint) : polygon(0.46, 0.45, tint))
    );
  }
  if (style === 'Key') {
    const turn = variant ? -1 : 1;
    const a = (x, y) => p(x * turn, y);
    return line(
      'M' +
        a(-1, 0.73) +
        'L' +
        a(0.56, 0.73) +
        ' ' +
        a(0.56, -0.26) +
        ' ' +
        a(-0.09, -0.26) +
        ' ' +
        a(-0.09, 0.2) +
        ' ' +
        a(-0.56, 0.2) +
        ' ' +
        a(-0.56, -0.73) +
        ' ' +
        a(0.97, -0.73) +
        ' ' +
        a(0.97, 0.73) +
        ' ' +
        a(1, 0.73),
      tint,
      w * 1.65,
    );
  }
  if (style === 'Plait') {
    const strand = (d) => 'M' + p(-1, 0) + 'Q' + p(0, d * (0.87 + 0.63 * curve)) + ' ' + p(1, 0);
    return (
      line(strand(1), fg, w * 1.4) + line(strand(-1), tint, w * 1.4) + node(0, 0, 0.18 * k, fg)
    );
  }
  if (style === 'Fans') {
    const arch = (a) =>
      'M' +
      p(-a, 0.78) +
      'Q' +
      p(-a * curve, 0.78 - 1.58 * a) +
      ' ' +
      p(0, 0.78 - 1.58 * a) +
      'Q' +
      p(a * curve, 0.78 - 1.58 * a) +
      ' ' +
      p(a, 0.78) +
      'Z';
    return (
      path(arch(0.98), fg) +
      path(arch(0.76), bg) +
      path(arch(0.56), tint) +
      path(arch(0.34), bg) +
      path(arch(0.19), fg)
    );
  }
  const leaf = (sign) =>
    'M' +
    p(0, 0.8) +
    'Q' +
    p(sign * 0.08, -0.22 * curve) +
    ' ' +
    p(sign * 0.91, -0.38) +
    'Q' +
    p(sign * 0.72, 0.72) +
    ' ' +
    p(0, 0.8) +
    'Z';
  return (
    path(leaf(-1) + leaf(1), fg) +
    path(
      'M' +
        p(0, -0.98) +
        'Q' +
        p(0.32 + curve * 0.2, -0.45) +
        ' ' +
        p(0, 0.16) +
        'Q' +
        p(-0.32 - curve * 0.2, -0.45) +
        ' ' +
        p(0, -0.98) +
        'Z',
      tint,
    ) +
    node(0, 0.65, 0.17, bg) +
    node(0, 0.65, 0.095, tint)
  );
}

function band(b, i, theme) {
  const { x, y, w, h, thickness: t, style } = b;
  const { ink, paper, accent, curve, rhythm, symmetry } = theme;
  const reverse = i % 2 === 1;
  const bg = reverse ? ink : paper;
  const fg = reverse ? paper : ink;
  const pen = theme.pen(i + 42);
  const half = t * (0.36 - 0.025 * pen);
  const mid = t / 2;
  let art = path(outline(b) + outline(b, t), bg);
  if (borderMotifs.includes(style)) {
    const color = (side) => (index, count) => {
      const salt = symmetry === 'free' ? side : side % 2;
      const key = repeatIndex(index, count, symmetry);
      return accent(i * 1049 + salt * 211 + key + 57, bg, fg, 1.45);
    };
    art += line(outline(b, t * 0.025), fg, t * 0.025 * pen);
    art += line(outline(b, t * 0.975), fg, t * 0.025 * pen);
    return art + tileBorder(b, theme.level(i + 42), rhythm, color, symmetry === 'mirror');
  }
  const rim = t * 0.04 * pen;
  for (const d of [0.05, 0.95]) art += line(outline(b, d * t), fg, rim);
  for (const d of [0.119, 0.881])
    art += line(outline(b, d * t), accent(290 + i, bg, fg, 2), rim * 0.38);
  function run(length, at, salt, circular) {
    const multiple = circular ? 4 : 2;
    const target = (t * (style === 'Pearls' ? 0.91 : 1.04) * 10) / rhythm;
    const n = multiple * Math.max(1, Math.min(48, Math.round(length / target / multiple)));
    const r = Math.min(half, length / n / 2);
    return map(n, (j) => {
      const key = repeatIndex(
        circular && symmetry === 'mirror' ? j % (n / 2) : j,
        circular && symmetry === 'mirror' ? n / 2 : n,
        symmetry,
      );
      const id = i * 1049 + salt * 211 + key + 57;
      const tone = accent(id, bg, fg, 1.85);
      const flip = symmetry === 'mirror' && j >= n / 2;
      const point = (u, v) => at((length * (j + 0.5 + (flip ? -u : u) / 2)) / n, half * v);
      return legacyUnit(style, point, r, fg, bg, tone, pen, curve, theme.seed(id + 173)() < 0.37);
    });
  }
  if (b.round) {
    const radius = w / 2 - mid;
    return (
      art +
      run(
        tau * radius,
        (d, v) => [
          x + w / 2 + (radius - v) * Math.sin(d / radius),
          y + h / 2 - (radius - v) * Math.cos(d / radius),
        ],
        0,
        true,
      )
    );
  }
  const loose = symmetry === 'free';
  const dx = w - 2 * t,
    dy = h - 2 * t;
  art += run(dx, (d, v) => [x + t + d, y + mid + v], 0);
  art += run(dx, (d, v) => [x + t + d, y + h - mid - v], loose ? 2 : 0);
  art += run(dy, (d, v) => [x + mid + v, y + t + d], 1);
  art += run(dy, (d, v) => [x + w - mid - v, y + t + d], loose ? 3 : 1);
  for (const cx of [x + mid, x + w - mid])
    for (const cy of [y + mid, y + h - mid]) {
      art +=
        diamond(cx, cy, t * 0.42, t * 0.42, fg) +
        diamond(cx, cy, t * 0.32, t * 0.32, bg) +
        dot(cx, cy, t * 0.21, accent(i + 3, bg, fg, 2)) +
        dot(cx, cy, t * 0.075, bg);
    }
  return art;
}

// Draw one petal in a narrow polar sector. The flanks share a tangent at
// the waist. Narrow sectors constrain the width so tips never collide.
function rosette(cx, cy, r, theme, salt) {
  const { ink, paper, seed, rhythm, curve, accent, symmetry } = theme;
  const n = rhythm * 2;
  const pen = theme.pen(salt + 18);
  const center = accent(salt + 39, ink, paper, 3);
  const s = Math.sin(Math.PI / n);
  let art = dot(0, 0, 100, ink) + dot(0, 0, 98, center) + dot(0, 0, 96.7, ink);
  art += map(n, (i) => {
    const key = repeatIndex(i, n, symmetry);
    const random = seed(salt + key + 100);
    const long = symmetry === 'repeat' || (symmetry === 'mirror' ? key % 2 === 0 : random() > 0.42);
    const height = long ? 90 : 69 + 9 * random();
    const tint = accent(salt + key + 213, ink, paper, 1.9);
    const petals = (scale, fill) => {
      const w = height * s * scale * (0.56 + 0.3 * curve);
      const top = 16 + (height - 16) * scale;
      const a = top * (0.72 + 0.27 * curve);
      return path(
        'M0 -14Q' +
          xy(-w * 0.42, -top * 0.38) +
          ' ' +
          xy(-w, -top * 0.65) +
          'Q' +
          xy(-w * 1.08, -a) +
          ' ' +
          xy(0, -top) +
          'Q' +
          xy(w * 1.08, -a) +
          ' ' +
          xy(w, -top * 0.65) +
          'Q' +
          xy(w * 0.42, -top * 0.38) +
          ' 0 -14Z',
        fill,
      );
    };
    const vein = petals(1, tint) + petals(1 - 0.15 * pen, ink) + petals(0.55, tint);
    const gem = long ? dot(0, -93, 1.15, center) : diamond(0, -86, 3.2, 7.6, center);
    return place(0, 0, ((i + 0.5) * 360) / n, vein + gem);
  });
  art += dot(0, 0, 26, ink) + dot(0, 0, 24, center) + dot(0, 0, 22, ink);
  art += map(8, (i) => place(0, 0, 45 * i, diamond(0, -12, 4.5, 8, paper)));
  art += dot(0, 0, 7, ink) + dot(0, 0, 5, center);
  return `<g transform="translate(${xy(cx, cy)}) scale(${num(r / 100)})">${art}</g>`;
}

function finial(x, y, length, span, theme, salt) {
  const { ink, paper, accent } = theme;
  const r = Math.min(length * 0.27, span * 0.22);
  const tint = accent(salt, ink, paper, 2.5);
  return place(
    x,
    y,
    0,
    line('M0 ' + num(-length / 2) + 'V' + num(length / 2), ink, r * 0.11) +
      diamond(0, 0, r * 0.86, r * 1.4, ink) +
      diamond(0, 0, r * 0.54, r, tint) +
      dot(0, 0, r * 0.22, ink) +
      dot(0, -length / 2, r * 0.17, ink) +
      dot(0, length / 2, r * 0.17, ink),
  );
}

function centerpiece(box, theme) {
  const { x, y, w, h, round } = box;
  const cx = x + w / 2,
    cy = y + h / 2,
    r = Math.min(w, h) / 2;
  const { ink, paper, accent, curve } = theme;
  let art = path(outline(box), paper);
  if (!round) {
    art += line(outline(box, r * 0.026), ink, r * 0.018);
    // Four curved corner pieces retain the same proportions on long sheets.
    for (const sx of [-1, 1])
      for (const sy of [-1, 1]) {
        const size = r * 0.47;
        const corner =
          path('M0 0H100Q' + xy(10 + curve * 38, 10 + curve * 38) + ' 0 100Z', ink) +
          diamond(19, 19, 10, 10, accent(120, ink, paper, 2));
        art += `<g transform="translate(${xy(cx + sx * (w / 2 - r * 0.05), cy + sy * (h / 2 - r * 0.05))}) scale(${xy((-sx * size) / 100, (-sy * size) / 100)})">${corner}</g>`;
      }
    const spare = (Math.max(w, h) - 2 * r) / 2;
    if (spare > r * 0.11) {
      const length = spare * 0.8;
      art += place(
        cx,
        cy,
        w > h ? 90 : 0,
        [-1, 1]
          .map((side) => finial(0, side * (r + spare / 2), length, r * 1.65, theme, 31))
          .join(''),
      );
    }
  }
  return art + rosette(cx, cy, r * (round ? 0.96 : 0.89), theme, 9);
}

export const maxPanelAspect = 4;
function fieldRows({ w, h, mirrorCenter }, cols) {
  // Leave space above and below the tiles in very narrow panels.
  return Math.max(
    1,
    Math.min(maxPanelAspect * cols, Math.round((cols * h * (mirrorCenter ? 2 : 1)) / w)),
  );
}

export function ornamentSpanLimit(s) {
  if (s.gridBorders) {
    const { field } = gridSettings(s);
    const side = Math.round(field.w * 0.29);
    const cols = s.ornamentLayout === 'triptych' ? Math.max(side, field.w - 2 * side) : field.w;
    return Math.max(1, Math.floor(Math.max(cols, field.h) / (s.symmetry === 'free' ? 1 : 2)));
  }
  const { w, h } = artboardSize(s);
  const { field } = borderPlan(s, w, h);
  const boxes = s.ornamentLayout === 'triptych' ? panels(field, s).map((p) => p.interior) : [field];
  return Math.max(s.columns, ...boxes.map((box) => fieldRows(box, s.columns)));
}

// A field is a real nested tile composition. Every occurrence of the same
// module references the same edit so changing a tile preserves the symmetry.
function tileField(box, s, colors, tileMap, section = 0, reflect = false) {
  const { x, y, w, h, round } = box;
  const cx = x + w / 2,
    cy = y + h / 2;
  const width = round ? w / Math.SQRT2 : w,
    height = round ? h / Math.SQRT2 : h;
  const repeatY = s.symmetry !== 'free' && s.ornamentLayout !== 'triptych' ? 2 : 1;
  const repeatX = box.mirrorCenter ? 2 : repeatY;
  const cols = s.columns;
  const rows = fieldRows(box, cols);
  const flatSeed = (s.flatSeed ^ Math.imul(section, 0x9e3779b9)) >>> 0;
  const tiles = partition(cols, rows, Math.min(s.span, Math.max(cols, rows)), flatSeed);
  const gap = (cell * s.gutter) / 100;
  const scale = Math.min(
    width / (repeatX * cols * cell + gap),
    height / (repeatY * rows * cell + gap),
  );
  const bounds = ({ x, y, w, h }) => ({
    left: (x * cell + gap / 2) * scale,
    top: (y * cell + gap / 2) * scale,
    width: (w * cell - gap) * scale,
    height: (h * cell - gap) * scale,
  });
  const local = tileMap ? [] : null;
  const { paintParts } = tilePainter({ ...s, shape: 'grid', flatSeed }, colors, local, {
    visible: tiles,
    rows,
    gap,
    scale,
    floating: true,
  });
  const block = tiles
    .map((t) => {
      t.faceId = ['o', flatSeed, cols, rows, t.x, t.y, t.w, t.h].join(':');
      return paintParts([t], bounds);
    })
    .join('');
  const dx = cols * cell * scale,
    dy = rows * cell * scale;
  let art = '';
  for (let i = 0; i < repeatX; i++)
    for (let j = 0; j < repeatY; j++) {
      const sx = reflect || (i && s.symmetry === 'mirror') ? -1 : 1;
      const sy = j && s.symmetry === 'mirror' ? -1 : 1;
      const u = cx + (i - repeatX / 2 + (sx < 0 ? 1 : 0)) * dx;
      const v = cy + (j - repeatY / 2 + (sy < 0 ? 1 : 0)) * dy;
      art += `<g transform="translate(${xy(u, v)}) scale(${sx} ${sy})">${block}</g>`;
      if (tileMap)
        for (const tile of local)
          tileMap.push({
            ...tile,
            left: u + (sx < 0 ? -tile.left - tile.width : tile.left),
            top: v + (sy < 0 ? -tile.top - tile.height : tile.top),
          });
    }
  return art;
}

function panels(field, s) {
  const { x, y, w, h } = field;
  const { symmetry } = s;
  const curve = s.curvature / 100;
  const gap = Math.min(w, h) * 0.024;
  const available = w - 4 * gap;
  const weights = symmetry === 'repeat' ? [1 / 3, 1 / 3, 1 / 3] : [0.27, 0.46, 0.27];
  let left = x + gap;
  return weights.map((weight, i) => {
    const salt = symmetry === 'free' ? i : symmetry === 'repeat' ? 0 : Math.min(i, 2 - i);
    const width = weight * available;
    const lift =
      symmetry === 'repeat' || i === 1
        ? 0
        : Math.min(h * 0.11, width * 0.45) *
          (symmetry === 'free' ? 0.35 + randomStream(s.flatSeed ^ (990 + i))() : 1);
    const top = y + gap + lift,
      bottom = y + h - gap;
    const arch = Math.min(width * 0.65, (bottom - top) * 0.38) * curve;
    const c = left + width / 2;
    const rim = Math.min(width, bottom - top) * 0.046;
    const interior = {
      mirrorCenter: symmetry === 'mirror' && i === 1,
      x: left + 2.4 * rim,
      y: top + arch + 2.4 * rim,
      w: width - 4.8 * rim,
      h: bottom - top - arch - 4.8 * rim,
    };
    const panel = { left, width, top, bottom, c, arch, rim, interior, lift, gap, salt };
    left += width + gap;
    return panel;
  });
}

function triptych(field, theme, s, colors, tileMap) {
  const { x, y, w, h } = field;
  const { ink, paper, accent, curve, symmetry } = theme;
  let art = s.inlay === 'open' ? '' : rect(x, y, w, h, paper);
  for (const [i, panel] of panels(field, s).entries()) {
    const { left, width, top, bottom, c, arch, rim, interior, lift, gap, salt } = panel;
    const door = (d) => {
      const a = left + d,
        b = left + width - d,
        crown = top + d;
      const k = (b - a) * (0.5 - curve * 0.35);
      return (
        'M' +
        xy(a, bottom - d) +
        'V' +
        num(crown + arch) +
        'Q' +
        xy(a, crown) +
        ' ' +
        xy(c - k, crown) +
        'L' +
        xy(c, crown) +
        ' ' +
        xy(c + k, crown) +
        'Q' +
        xy(b, crown) +
        ' ' +
        xy(b, crown + arch) +
        'V' +
        num(bottom - d) +
        'Z'
      );
    };
    const color = accent(salt + 401, ink, paper, 2.6);
    if (lift > gap) art += diamond(c, y + gap + lift / 2, width * 0.2, lift * 0.33, ink);
    art +=
      path(door(0) + door(rim), ink) +
      path(door(rim) + door(rim * 1.6), color) +
      path(door(rim * 1.6) + door(rim * 1.94), ink);
    if (arch > rim * 2) {
      const r = Math.min(arch * 0.29, width * 0.11);
      art +=
        diamond(c, top + arch * 0.64 + rim, r, r, ink) +
        dot(c, top + arch * 0.64 + rim, r * 0.4, color);
    }
    if (s.inlay === 'tiles') {
      art += tileField(interior, s, colors, tileMap, salt, symmetry === 'mirror' && i === 2);
    } else if (s.inlay === 'rosette') {
      const r = Math.min(interior.w, interior.h) * 0.49;
      const cy = interior.y + interior.h / 2;
      art += rosette(c, cy, r, theme, 9 + salt * 53);
      const tail = interior.h / 2 - r;
      if (tail > rim)
        for (const sign of [-1, 1])
          art += finial(c, cy + sign * (r + tail / 2), tail * 0.8, interior.w, theme, 22 + salt);
    }
  }
  return art;
}

export function renderOrnament(s, colors, tileMap) {
  const size = artboardSize(s);

  const surface = details(s.product)?.background;
  const color = frameSwatches(s, colors, surface).get(s.frameIndex) ?? s.ink;
  const theme = palette(s, colors);
  if (s.gridBorders) {
    const art = gridArt(s, colors, tileMap, theme, color);
    return svgSheet(
      size,
      printLayers(size, art, s.fillMode, color, surface, s.paper),
      'Ornament · ' + s.ornamentLayout + ', seed ' + s.flatSeed,
    );
  }
  const { layers, outer, field, gap } = borderPlan(s, size.w, size.h);
  let art = s.fillMode === 'frame' && gap ? path(outline(outer) + outline(field), color) : '';
  art += layers
    .map((b, i) =>
      strips(b)
        .map((part, j) => band(part, part === b || j === 1 ? i : i + 1, theme))
        .join(''),
    )
    .join('');
  if (s.ornamentLayout === 'triptych') art += triptych(field, theme, s, colors, tileMap);
  else if (s.inlay === 'rosette') art += centerpiece(field, theme);
  else if (s.inlay === 'tiles') {
    art += path(outline(field), s.fillMode === 'frame' ? color : s.paper);
    art += tileField(field, s, colors, tileMap);
  }
  return svgSheet(
    size,
    printLayers(size, art, s.fillMode, color, surface, s.paper),
    'Ornament · ' + s.ornamentLayout + ', seed ' + s.flatSeed,
  );
}
