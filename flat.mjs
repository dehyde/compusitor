import { gridRim, maxNesting } from './grid-rim.mjs';
import { details, isPostcard } from './products.mjs';
import { chooseAccent } from './accent.mjs';
import { randomStream } from './geometry.mjs';
import { artboardSize, suggestedInset, svgSheet } from './artboard.mjs';
import { isFloating, shapeGrid, contour, survivingTiles } from './silhouette.mjs';

export const motifs = [
  'Arcs',
  'Spread arcs',
  'Rings',
  'Stripes',
  'Diagonals',
  'Pills',
  'Crosses',
  'Dots',
  'Checker',
  'Grid',
  'Waves',
  'Round waves',
  'Cropped waves',
  '1:1 waves',
  'Chevrons',
  'Diamond',
  'Plus',
  'Smiley',
  'Peace',
  'Heart',
  'Sun',
  'Solid diamond',
  'Solid heart',
  'Solid sun',
  'Chevron strip',
  'Full chevrons',
  'Chevron field',
];

export const fixedMotifs = ['Pills', 'Solid diamond', 'Solid heart'];

// Group the controls independently of the seed order in saved prints.
export const motifGroups = {
  Shapes: [
    'Rings', 'Crosses', 'Plus',
    'Diamond', 'Heart', 'Sun',
    'Solid diamond', 'Solid heart', 'Solid sun',
    'Smiley', 'Peace', 'Chevrons', '1:1 waves',
  ],
  Bands: [
    'Waves', 'Round waves',
    'Chevron strip', 'Full chevrons', 'Pills',
  ],
  Patterns: [
    'Stripes', 'Diagonals', 'Cropped waves',
    'Dots', 'Checker', 'Grid',
    'Spread arcs', 'Chevron field',
  ],
  Corner: ['Arcs'],
};

// Preserve seeded choices in prints saved before Corner had its own weight.
// Moving a balance handle writes four shares and switches to today's groups.
const formerBands = ['Stripes', 'Diagonals', 'Cropped waves', 'Chevrons', '1:1 waves'];
const legacyGroups = [
  motifGroups.Shapes.filter((name) => !formerBands.includes(name)),
  [...motifGroups.Bands, ...formerBands],
  ['Arcs', ...motifGroups.Patterns.filter((name) => !formerBands.includes(name))],
];

export function motifMix(motifs, balance) {
  const categories = balance?.length === 3 ? legacyGroups : Object.values(motifGroups);
  const groups = categories.map((group) => motifs.filter((m) => group.includes(m)));
  const counts = groups.map((members) => members.length);
  const requested = counts.map((n, i) => n ? (balance?.[i] ?? n) : 0);
  // Never enable an excluded motif, even if its group held all the weight.
  const weights = requested.some(Boolean) ? requested : counts;
  const total = weights.reduce((a, b) => a + b, 0);
  return groups.map((members, i) => ({ members, share: total ? weights[i] / total : 0 }));
}

function mixChoice(mix, fraction, roll) {
  for (const { members, share } of mix) {
    if (fraction < share) return members[Math.floor(roll * members.length)];
    fraction -= share;
  }
  return null;
}

// Evenly spaced ranks in a seeded order make small grids respond predictably.
// Geometry, rotation and stroke weight keep their original random stream.
function tileRanks(tiles, seed) {
  const random = randomStream(seed);
  const order = tiles.map(() => random());
  const ranks = new Map();
  [...tiles.keys()].sort((i, j) => order[i] - order[j])
    .forEach((i, rank) => ranks.set(tiles[i], rank));
  return ranks;
}

// Like Memphis_patterns' randomFillGrid, each new rectangle can grow only
// through empty grid cells. Shuffling the start cells avoids repeated retries.
export function partition(columns, rows, maxSpan, seed) {
  const random = randomStream(seed);
  const occupied = new Uint8Array(columns * rows);
  const starts = Array.from(occupied.keys());
  for (let i = starts.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [starts[i], starts[j]] = [starts[j], starts[i]];
  }

  const tiles = [];
  for (const start of starts) {
    if (occupied[start]) continue;
    const x = start % columns;
    const y = Math.floor(start / columns);
    let w = Math.min(columns - x, 1 + Math.floor(random() * maxSpan));
    let h = Math.min(rows - y, 1 + Math.floor(random() * maxSpan));
    for (let dy = 0; dy < h; dy++) {
      const offset = start + dy * columns;
      if (occupied[offset]) {
        h = dy;
        break;
      }
      for (let dx = 1; dx < w; dx++) {
        if (occupied[offset + dx]) {
          w = dx;
          break;
        }
      }
    }
    for (let dy = 0; dy < h; dy++) {
      const row = start + dy * columns;
      occupied.fill(1, row, row + w);
    }
    tiles.push({ x, y, w, h });
  }
  return tiles;
}

// Every cell has the same physical size in both directions. A gutter takes the
// same amount off both dimensions, so W - H is still a whole number of cells.
export const cell = 120;
// Targets follow the same Fibonacci sequences as the original three weights.
// Pitches and check sizes divide the cell so both axes keep equal margins.
const scales = [
  { pitch: 40, stroke: 8, band: 34, rings: 2, waveRows: 5, check: 30, mark: 3.25 },
  { pitch: 30, stroke: 5, band: 21, rings: 3, waveRows: 10, check: 20, mark: 2.5 },
  { pitch: 20, stroke: 3, band: 13, rings: 5, waveRows: 13, check: 12, mark: 2 },
  { pitch: 12, stroke: 2, band: 8, rings: 8, waveRows: 16, check: 8, mark: 1.25 },
  { pitch: 10, stroke: 1, band: 5, rings: 13, waveRows: 21, check: 6, mark: 0.75 },
];
export const weightLevels = scales.map((_, i) => i + 1);
export const strokeWidth = (level) => scales[level - 1].stroke;
export const originalWeights = [2, 3, 4];

const gridRows = (width, height, columns) => Math.max(2, Math.round((columns * height) / width));

export function tileSpanLimit(settings) {
  if (isFloating(settings)) return settings.columns;
  const { w, h } = artboardSize(settings);
  return Math.max(settings.columns, gridRows(w, h, settings.columns));
}

export function artboardGrid(width, height, columns, gutter = 0, edgeToEdge = false) {
  const rows = gridRows(width, height, columns);
  // An N-cell run spans N pitches minus one gutter. Two outside gutters
  // bring that to N pitches plus one gutter, even when they are transparent.
  // The legacy edgeToEdge setting removes only the extra outer padding.
  const margin = edgeToEdge ? 0 : suggestedInset(width, height);
  const across = columns + gutter;
  const down = rows + gutter;
  const pitch = Math.min((width - 2 * margin) / across, (height - 2 * margin) / down);
  return { rows, pitch, x: (width - columns * pitch) / 2, y: (height - rows * pitch) / 2 };
}

// Count the entire footprint, including the two outer half-strokes. All pitches
// divide the base cell, so the unused space is identical in both directions.
export function squareGrid(width, height, pitch, footprint = pitch) {
  const fit = (length) => 1 + Math.floor((length - footprint) / pitch + 1e-9);
  const columns = fit(width);
  const rows = fit(height);
  const x = (width - (columns - 1) * pitch - footprint) / 2;
  const y = (height - (rows - 1) * pitch - footprint) / 2;
  return { columns, rows, x, y };
}

// Straight bands start and finish with a full gap. On reversed tiles we
// draw those gaps as the ink, including the ones at both edges.
export function stripeLayout(length, count, drawGaps = false) {
  const unit = length / (2 * count + 1);
  const offset = drawGaps ? 0 : 1;
  return Array.from({ length: count + (drawGaps ? 1 : 0) }, (_, i) => ({
    start: (2 * i + offset) * unit,
    width: unit,
  }));
}

// Each edge spans an integer number of periods. Every corner is on a
// band boundary. The projected width of a 45° band is √2 times
// its perpendicular weight. Fit the short edge first, so both edges aim
// for the same period even on a small tile with a large gutter.
export function diagonalLayout(width, height, weight) {
  const short = Math.min(width, height);
  const periods = Math.max(2, Math.round(short / (2 * Math.SQRT2 * weight)));
  const period = short / periods;
  const across = Math.round(width / period);
  const down = Math.round(height / period);
  return { across, down, dx: width / across, dy: height / down };
}

function waveLayout(length, height, level, name) {
  const { pitch, waveRows } = scales[level - 1];
  // The heaviest band needs a longer bend to keep overlapping rows below
  // 28 degrees. Let one complete crest-to-trough span a square at this weight.
  const heavy = name !== '1:1 waves' && level === 1;
  const halves = Math.floor(((heavy ? 1 : 2) * length) / height + 1e-9);
  if (name === 'Cropped waves') {
    // Cut midway through a bend on each side. At those cuts an exact
    // number of whole bands spans the short side. Extra rows above and
    // below cover the full rectangle as the crests cross its other edges.
    const stroke = height / (2 * waveRows + 1);
    const rise = Math.max(height / 9, 2.5 * stroke);
    const run = length / halves;
    const extra = Math.ceil(rise / (4 * stroke));
    return {
      halves: halves + 1,
      rows: waveRows + 1 + 2 * extra,
      stroke,
      rise,
      run,
      x: -run / 2,
      y: -rise / 2 - 2 * extra * stroke,
    };
  }
  if (name !== '1:1 waves') {
    const rise = height / (heavy ? 5 : 9);
    const stroke = (height - rise) / (2 * waveRows + 1);
    return { halves, rows: waveRows, stroke, rise, run: (length - 2 * stroke) / halves };
  }
  // In 1:1 waves the rise equals the run, giving two quarter circles.
  const target = pitch / 4;
  const available = height - length / halves;
  const rows = Math.max(3, Math.round((available / target - 1 + 2 / halves) / 2));
  const stroke = available / (2 * rows + 1 - 2 / halves);
  const run = (length - 2 * stroke) / halves;
  return { halves, rows, stroke, rise: run, run };
}

// A radial offset tightens each peak while flattening its valley. Instead,
// translate identical contours by one band width across the short axis.
// Both colors then have the same profile, including on the slopes.
function symmetricBands({ halves, rows, stroke, rise, run, x = stroke, y }, radius) {
  let top = '',
    bottom = '';
  for (let i = 0; i < halves; i++) {
    const sweep = 1 - (i % 2);
    const dy = sweep ? rise / 2 : -rise / 2;
    // Each half-wave is two equal circular arcs meeting at the midpoint.
    const pair = (x, y) =>
      `a${radius} ${radius} 0 0 ${sweep} ${x} ${y}a${radius} ${radius} 0 0 ${1 - sweep} ${x} ${y}`;
    top += pair(run / 2, dy);
    bottom = pair(-run / 2, -dy) + bottom;
  }
  const shape = `${top}v${stroke}${bottom}Z`;
  return Array.from(
    { length: rows },
    (_, row) => `M${x} ${y === undefined ? (2 * row + 1) * stroke : y + 2 * row * stroke}${shape}`,
  ).join('');
}

function waveBands(width, height, ink, level, name) {
  const vertical = height > width;
  const length = Math.max(width, height);
  const short = Math.min(width, height);
  const mid = short / 2;
  const shallow = name !== '1:1 waves';
  const layout = waveLayout(length, short, level, name);
  const { halves, rows, stroke, rise, run } = layout;
  const radius = shallow ? (run * run + rise * rise) / (4 * rise) : run / 2;
  const rotate = vertical ? ` transform="translate(${width} 0) rotate(90)"` : '';
  if (name === 'Round waves' || name === 'Cropped waves') {
    return `<path d="${symmetricBands(layout, radius)}" fill="${ink}"${rotate}/>`;
  }
  // Two tangent arcs share the rise and run. Offset each arc radially,
  // moving the join along its normal so the gap never pinches on a slope.
  const sin = run / (2 * radius);
  const centerOffset = radius - rise / 2;
  const cos = centerOffset / radius;
  const tracks = Array.from({ length: rows }, (_, row) => {
    const offset = (2 * row - rows + 1) * stroke;
    let d = `M${stroke} ${mid - rise / 2 + offset}`;
    for (let i = 0; i < halves; i++) {
      const down = i % 2 === 0;
      const first = down ? radius - offset : radius + offset;
      const next = 2 * radius - first;
      const x = stroke + run * i;
      const endY = down ? mid - centerOffset + next : mid + centerOffset - next;
      d += `A${first} ${first} 0 0 ${down ? 1 : 0} ${x + first * sin} ${mid + offset * cos}`;
      d += `A${next} ${next} 0 0 ${down ? 0 : 1} ${x + run} ${endY}`;
    }
    return d;
  });
  return `<path d="${tracks.join('')}" fill="none" stroke="${ink}" stroke-width="${stroke}"${rotate}/>`;
}

// Keep a 45° fold, with three units of ink for every two units of space.
// Only the inset shape stops at complete folds. All repeats cross both
// ends of the tile, with side margins only on the narrower strip.
export function chevronLayout(width, height, level, name = 'Chevrons') {
  const short = Math.min(width, height);
  const length = Math.max(width, height);
  const strip = name === 'Chevron strip';
  const field = name === 'Chevron field';
  const inset = name === 'Chevrons' ? short / 13 : strip ? short / 5 : 0;
  const folds = field ? 3 : 1;
  const rise = (short - 2 * inset) / (2 * folds);
  const count = [2, 3, 4, 6, 9][level - 1];
  if (name === 'Full chevrons') {
    // Start a whole stripe at both outer corners and fit a whole number
    // of periods along each long edge. Only the interior folds cross the ends.
    const periods = Math.round(length * count / rise);
    const pitch = length / periods;
    const rows = periods + Math.ceil(rise / pitch);
    return { rows, folds, inset, start: -rise, rise, band: pitch * 0.6, gap: pitch * 0.4 };
  }
  const pitch = (short / 2 - inset) / (count - 0.4);
  if (field || strip) {
    // Center on a crest. Draw whole periods on both sides of the center
    // so that narrow tiles never leave exposed corners.
    const half = Math.ceil((length + rise) / (2 * pitch));
    const start = (length - rise - pitch * 0.6) / 2 - half * pitch;
    return { rows: 2 * half + 1, folds, inset, start, rise, band: pitch * 0.6, gap: pitch * 0.4 };
  }
  const available = length - 2 * inset - rise;
  const rows = Math.max(2, Math.round(available / pitch + 0.4));
  const unit = available / (5 * rows - 2);
  return { rows, folds, inset, start: inset, rise, band: 3 * unit, gap: 2 * unit };
}

// Clip boundary bands explicitly. Some vector editors ignore overflow on
// nested SVGs, letting the last fold spill into the gutter or adjacent tile.
function trimFold(points, edge, direction) {
  const inside = (y) => (y - edge) * direction >= 0;
  const clipped = [];
  let previous = points.at(-1);
  for (const point of points) {
    const [x, y] = point;
    const [px, py] = previous;
    if (inside(y) !== inside(py))
      clipped.push([px + (x - px) * ((edge - py) / (y - py)), edge]);
    if (inside(y)) clipped.push(point);
    previous = point;
  }
  return clipped;
}

function chevrons(width, height, level, name) {
  const { rows, folds, inset, start, rise, band, gap } = chevronLayout(width, height, level, name);
  const length = Math.max(width, height);
  const rotate = width > height ? ` transform="translate(${width} 0) rotate(90)"` : '';
  const top = `l${rise} -${rise} ${rise} ${rise}`.repeat(folds);
  const bottom = `l-${rise} -${rise} -${rise} ${rise}`.repeat(folds);
  const d = Array.from({ length: rows }, (_, i) => {
    const y = start + i * (band + gap);
    if (y >= length || y + rise + band <= 0) return '';
    if (y >= -1e-8 && y + rise + band <= length + 1e-8)
      return `M${inset} ${y + rise}${top}v${band}${bottom}Z`;
    const peaks = Array.from({ length: 2 * folds + 1 }, (_, k) =>
      [inset + k * rise, k % 2 ? y : y + rise],
    );
    const outline = peaks.concat(peaks.map(([x, y]) => [x, y + band]).reverse());
    const points = trimFold(trimFold(outline, 0, 1), length, -1);
    return points.length > 2 ? 'M' + points.map((p) => p.join(' ')).join('L') + 'Z' : '';
  }).join('');
  return `<path d="${d}"${rotate}/>`;
}

// As with Rings, the drawing is centered on a 13-unit square. Detail strokes
// use less ink so the eyes, spokes and rays stay distinct at the heavy end.
function symbol(name, cx, cy, size, ink, mark) {
  const solid = fixedMotifs.includes(name);
  const pen = solid ? 0 : name === 'Plus' ? mark
    : name === 'Heart' || name === 'Diamond' ? 0.75 * mark
    : 0.45 * mark + 0.12;
  const radius = 5 - pen / 2;
  const ring = `<circle r="${radius}"/>`;
  let art;
  switch (name) {
    case 'Plus':
      art = '<path d="M-4.5 0H4.5M0 -4.5V4.5"/>';
      break;
    case 'Solid diamond':
    case 'Diamond': {
      // A miter projects farther than the stroke radius at each point.
      const r = 5.4 - pen / Math.SQRT2;
      art = `<path d="M0 -${r}L${r} 0 0 ${r} -${r} 0Z"/>`;
      break;
    }
    case 'Solid heart':
    case 'Heart': {
      // Two semicircles tangent to the sides of a rotated square.
      const a = (5 - pen / 2) / (1 + Math.SQRT2);
      const r = a * Math.SQRT2;
      const top = -((5 * a - r) + pen * (Math.SQRT1_2 - 0.5)) / 2;
      const lobe = `a${r} ${r} 0 0 1`;
      art = `<path d="M0 ${top}${lobe} ${2 * a} ${2 * a}l-${2 * a} ${2 * a} -${2 * a} -${2 * a}${lobe} ${2 * a} -${2 * a}Z"/>`;
      break;
    }
    case 'Peace': {
      const end = radius / Math.SQRT2;
      art = ring + `<path d="M0 -${radius}V${radius}M-${end} ${end}L0 0 ${end} ${end}"/>`;
      break;
    }
    case 'Smiley': {
      // Even-odd holes expose the underlying tile or substrate, including
      // transparent product colors. Never paint the features with white.
      const eye = 0.36 + pen * 0.32;
      const disc = (x, y, r) =>
        `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 -${2 * r} 0Z`;
      const arc = (r, sweep) => {
        const x = r * Math.cos(Math.PI / 10);
        const y = r * Math.sin(Math.PI / 10);
        return `${sweep ? 'L' : 'M'}${sweep ? x : -x} ${y}A${r} ${r} 0 0 ${sweep} ${sweep ? -x : x} ${y}`;
      };
      const smile = arc(2.65 + pen / 2, 0) + arc(2.65 - pen / 2, 1) + 'Z';
      const eyes = disc(-1.55, -1.34, eye) + disc(1.55, -1.34, eye);
      art = `<path fill-rule="evenodd" fill="${ink}" stroke="none" d="${disc(0, 0, 5)}${eyes}${smile}"/>`;
      break;
    }
    case 'Solid sun':
    case 'Sun': {
      const center = name === 'Solid sun'
        ? `<circle r="${1.85 + pen * 0.45}" fill="${ink}" stroke="none"/>`
        : `<circle r="${2.55 - pen / 2}"/>`;
      const rays = '<path d="M0 -5.4V-3.4M0 3.4V5.4M-5.4 0H-3.4M3.4 0H5.4"/>';
      art = `${center}${rays}<g transform="rotate(45)">${rays}</g>`;
      break;
    }
  }
  const paint = solid ? `fill="${ink}" stroke="none"` : `fill="none" stroke="${ink}"`;
  return `<g transform="translate(${cx} ${cy}) scale(${size / 13})" ${paint} stroke-width="${pen}" stroke-linecap="butt" stroke-linejoin="miter">${art}</g>`;
}

export function drawMotif(name, width, height, ink, turn, level, drawGaps = false) {
  const size = Math.min(width, height);
  const cx = width / 2;
  const cy = height / 2;
  const { pitch, stroke, band, rings: count, check: side, mark } = scales[level - 1];
  const thickness = (size * mark) / 13;
  const halfChange = ((size * 2) / 13 - thickness) / 2;
  // Keep two full grid cells or wave rows at the widest gutter.
  const repeat = size < 2 * pitch + stroke ? 30 : pitch;
  const circle = (x, y, r) => `<circle cx="${x}" cy="${y}" r="${r}"/>`;
  switch (name) {
    case 'Plus':
    case 'Diamond':
    case 'Heart':
    case 'Smiley':
    case 'Peace':
    case 'Sun':
    case 'Solid sun':
    case 'Solid heart':
    case 'Solid diamond':
      return symbol(name, cx, cy, size, ink, mark);
    case 'Chevrons':
    case 'Chevron strip':
    case 'Full chevrons':
    case 'Chevron field':
      return chevrons(width, height, level, name);
    case 'Arcs':
    case 'Spread arcs': {
      const length = name === 'Arcs' ? size : Math.hypot(width, height);
      const x = turn % 2 ? width : 0;
      const y = turn < 2 ? height : 0;
      // Keep the original quarter circles. Spread arcs start with a full
      // band or gap at the origin and end with the other at the far corner.
      const rings = name === 'Arcs' ? count : Math.max(1, Math.round(length / (2 * band)));
      const weight = length / (2 * rings);
      const firstCenter = name === 'Arcs' ? 1 : drawGaps ? 0.5 : 1.5;
      const circles = Array.from({ length: rings }, (_, i) =>
        circle(x, y, (2 * i + firstCenter) * weight),
      );
      return `<g stroke="${ink}" fill="none" stroke-width="${weight}">${circles.join('')}</g>`;
    }
    case 'Rings': {
      // Hold the outer diameter fixed as the ink gets heavier.
      const radius = (size * 4) / 13 + halfChange;
      return `<circle cx="${cx}" cy="${cy}" r="${radius}" stroke="${ink}" stroke-width="${thickness}" fill="none"/>`;
    }
    case 'Pills': {
      const inset = size / 13;
      return `<rect x="${inset}" y="${inset}" width="${width - 2 * inset}" height="${height - 2 * inset}" rx="${size / 2 - inset}"/>`;
    }
    case 'Crosses': {
      const arm = (size * 3) / 13 + halfChange / Math.SQRT2;
      return `<path d="M${cx - arm} ${cy - arm}l${2 * arm} ${2 * arm}m0 ${-2 * arm}l${-2 * arm} ${2 * arm}" fill="none" stroke="${ink}" stroke-width="${thickness}"/>`;
    }
    case 'Stripes': {
      const horizontal = turn % 2 === 0;
      const length = horizontal ? height : width;
      const stripes = Math.max(1, Math.round((length / band - 1) / 2));
      return stripeLayout(length, stripes, drawGaps)
        .map(({ start, width: thickness }) =>
          horizontal
            ? `<rect x="0" y="${start}" width="${width}" height="${thickness}"/>`
            : `<rect x="${start}" y="0" width="${thickness}" height="${height}"/>`,
        )
        .join('');
    }

    case 'Diagonals': {
      const { across, down, dx, dy } = diagonalLayout(width, height, band);
      // Put a color transition at every integer and half-integer of
      // x/dx + y/dy. Reversing the colors shifts by exactly one band.
      const strips = Array.from({ length: across + down }, (_, i) => {
        const a = drawGaps ? i + 0.5 : i;
        const b = a + 0.5;
        return `M${a * dx} 0L0 ${a * dy}V${b * dy}L${b * dx} 0Z`;
      });
      const mirror = turn % 2 ? ` transform="translate(${width} 0) scale(-1 1)"` : '';
      return `<path d="${strips.join('')}"${mirror}/>`;
    }
    case 'Dots': {
      // Reserve an extra radius of paper outside the outermost dots.
      const { columns, rows, x, y } = squareGrid(width, height, pitch, 4 * stroke);
      const inset = Math.min(x, y) + 2 * stroke;
      const dx = (width - 2 * inset) / (columns - 1);
      const dy = (height - 2 * inset) / (rows - 1);
      return Array.from({ length: rows }, (_, row) =>
        Array.from({ length: columns }, (_, col) =>
          circle(inset + col * dx, inset + row * dy, stroke),
        ).join(''),
      ).join('');
    }
    case 'Checker': {
      const { columns, rows, x, y } = squareGrid(width, height, side);
      return Array.from({ length: rows }, (_, row) =>
        Array.from({ length: columns }, (_, col) =>
          (col + row) % 2
            ? `<rect x="${x + col * side}" y="${y + row * side}" width="${side}" height="${side}"/>`
            : '',
        ).join(''),
      ).join('');
    }
    case 'Grid': {
      const { columns, rows, x, y } = squareGrid(width, height, repeat, repeat + stroke);
      const left = x + stroke / 2,
        top = y + stroke / 2;
      const w = columns * repeat,
        h = rows * repeat;
      let d = `M${left} ${top}h${w}v${h}h${-w}Z`;
      for (let i = 1; i < columns; i++) d += `M${left + i * repeat} ${top}v${h}`;
      for (let i = 1; i < rows; i++) d += `M${left} ${top + i * repeat}h${w}`;
      return `<path d="${d}" fill="none" stroke="${ink}" stroke-width="${stroke}"/>`;
    }
    case '1:1 waves':
    case 'Cropped waves':
    case 'Concentric waves':
    case 'Round waves':
      return waveBands(width, height, ink, level, name);
    case 'Waves':
    case 'Semicircles': {
      const { columns, rows, x, y } = squareGrid(width, height, repeat, repeat + stroke);
      const round = name === 'Semicircles';
      // The two semicircles have a combined height of half a wavelength.
      // The original quadratic reaches half its control-point offset.
      const waveHeight = repeat * (round ? 0.5 : 0.7);
      const rowPitch = (rows * repeat - waveHeight) / (rows - 1);
      return Array.from({ length: rows }, (_, row) => {
        const baseline = y + stroke / 2 + waveHeight / 2 + row * rowPitch;
        let d = `M${x + stroke / 2} ${baseline}`;
        for (let col = 0; col < columns; col++) {
          const left = x + stroke / 2 + col * repeat;
          if (round) {
            const r = repeat / 4;
            d += ` A${r} ${r} 0 0 1 ${left + repeat / 2} ${baseline}`;
            d += ` A${r} ${r} 0 0 0 ${left + repeat} ${baseline}`;
            continue;
          }
          d += ` Q${left + repeat / 4} ${baseline - waveHeight} ${left + repeat / 2} ${baseline}`;
          d += ` Q${left + (3 * repeat) / 4} ${baseline + waveHeight} ${left + repeat} ${baseline}`;
        }
        return `<path d="${d}" fill="none" stroke="${ink}" stroke-width="${stroke}" stroke-linecap="round"/>`;
      }).join('');
    }
  }
}

export const fillModes = ['none', 'frame', 'background'];

// Keep the original sample indices as the curve moves. Paper has its own
// stable index and is only printable when it isn't the product itself.
export function frameSwatches({ ink, paper }, colors, surface) {
  const swatches = new Map([[0, ink]]);
  const base = [ink.toUpperCase(), paper.toUpperCase()];
  colors.forEach((color, i) => {
    if (!base.includes(color.toUpperCase())) swatches.set(i + 1, color);
  });
  if (!surface && base[0] !== base[1]) swatches.set(-1, paper);
  return swatches;
}

// The optional editor map uses the same geometry as the print, without
// adding interactive markup to masks, previews, or exported artwork.
export function renderFlat(settings, colors, tileMap) {
  const size = artboardSize(settings);
  const { w: width, h: height } = size;
  const { columns, span, flatSeed, gutter, ink, paper } = settings;
  const mode = settings.fillMode ?? (settings.solidFrame ? 'frame' : 'none');
  const surface = details(settings.product)?.background;
  const paintColor = frameSwatches(settings, colors, surface).get(settings.frameIndex) ?? ink;
  const framed = mode === 'frame' && gutter > 0;
  const frameColor = framed ? paintColor : null;
  const floating = isFloating(settings);
  const grid = floating
    ? shapeGrid(width, height, settings)
    : artboardGrid(width, height, columns, gutter / 100, settings.edgeToEdge);
  // partition clips each axis at the grid boundary. Keep the original
  // random distribution for a saved or pinned span from a larger grid.
  const outline = floating && settings.edgeStyle !== 'clean' ? contour(settings) : null;
  const tiles = partition(columns, grid.rows, floating ? Math.min(columns, span) : span, flatSeed);
  const gap = (cell * gutter) / 100;
  const scale = grid.pitch / cell;
  const half = (gap * scale) / 2;
  // Fourthwall's Standard Postcard is 1842 × 1240, including the print
  // allowance. A square pitch can leave large transparent side strips.
  // Fit the two axes independently, keeping one physical gutter and one
  // drawing scale. Re-tile each motif in its new box rather than stretching it.
  const postcard = !floating && isPostcard(settings.product);
  const insetMargin = settings.edgeToEdge ? 0 : suggestedInset(width, height);
  const padding = insetMargin + half;
  const dx = postcard ? (width - 2 * padding) / columns : grid.pitch;
  const dy = postcard ? (height - 2 * padding) / grid.rows : grid.pitch;
  const leftEdge = postcard ? padding : grid.x;
  const topEdge = postcard ? padding : grid.y;
  // As in Memphis' grid.pde, the exposed parts of one field form both
  // the interior gutters and the perimeter. Merged tiles cover their seams.
  const frameWidth = postcard ? width - 2 * insetMargin : columns * dx + 2 * half;
  const frameHeight = postcard ? height - 2 * insetMargin : grid.rows * dy + 2 * half;
  const frame =
    framed && !floating
      ? `<rect x="${leftEdge - half}" y="${topEdge - half}" width="${frameWidth}" height="${frameHeight}" fill="${frameColor}"/>`
      : '';
  const pieces = tiles.map((t) => outline ? survivingTiles(t, columns, outline.cells) : [t]);
  const visible = pieces.flat();
  const { drawTile, paintParts } = tilePainter(settings, colors, tileMap, {
    visible, rows: grid.rows, gap, scale, postcard, outline, floating,
  });
  const retained = [];
  const art = pieces.map((parts) => {
    if (outline) retained.push(...parts);
    return paintParts(parts, (piece) => ({
      left: leftEdge + piece.x * dx + half,
      top: topEdge + piece.y * dy + half,
      width: postcard ? piece.w * dx - 2 * half : (piece.w * cell - gap) * scale,
      height: postcard ? piece.h * dy - 2 * half : (piece.h * cell - gap) * scale,
    }));
  });
  const composition = floating
    ? floatingArt(settings, grid, retained, outline, art, frameColor, colors, drawTile)
    : frame + art.join('');
  let drawing = printLayers(size, composition, mode, paintColor, surface, paper);
  // Both the printed and knockout layers use the same circular cut.
  if (floating && !outline && settings.shape === 'circle') {
    const inset = gap * scale;
    drawing =
      `<defs><clipPath id="disc"><circle cx="${grid.left + grid.side / 2}" cy="${grid.top + grid.side / 2}" r="${grid.side / 2 - inset}"/></clipPath></defs>` +
      drawing;
  }
  return svgSheet(size, drawing, 'Memphis flat composition, seed ' + flatSeed);
}

// Clip only the clean disc. A tiled outline is built from complete motifs,
// and its frame follows the retained tiles rather than their bounding box.
function floatingArt(settings, grid, tiles, outline, art, frameColor, accents, drawTile) {
  const { left, top, side, pitch } = grid;
  const gap = (pitch * settings.gutter) / 100;
  const half = gap / 2;
  const rect = (x, y, w, h, color) =>
    `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${color}"/>`;
  const content = art.join('');
  if (!outline) {
    if (settings.shape === 'square')
      return (frameColor ? rect(left, top, side, side, frameColor) : '') + content;
    const disc = frameColor
      ? `<circle cx="${left + side / 2}" cy="${top + side / 2}" r="${side / 2}" fill="${frameColor}"/>`
      : '';
    return disc + `<g clip-path="url(#disc)">${content}</g>`;
  }
  // Paint all frames first so a neighbor can only overlap the shared gap.
  const frames = [];
  const surround = (x, y, w, h) => {
    if (frameColor) frames.push(rect(x - gap, y - gap, w + 2 * gap, h + 2 * gap, frameColor));
  };
  for (const { x, y, w, h } of tiles)
    surround(
      grid.x + x * pitch + half,
      grid.y + y * pitch + half,
      w * pitch - gap,
      h * pitch - gap,
    );
  const chips = outline.chips
    .map(({ x, y, w }) => {
      const random = randomStream(settings.flatSeed ^ Math.imul(1 + 8 * x + 1024 * y, 0x5bd1e995));
      const sample = Math.floor(random() * accents.length);
      const accent = accents[sample];
      const background =
        random() * 100 < settings.coverage && accent && accent !== settings.paper ? sample + 1 : 0;
      // Each fragment owns a half-cell slot. Even the smallest fragments
      // leave room for a full gutter on a shared boundary.
      const size = (pitch - 2 * gap) * w;
      const left = grid.x + (x + w / 2) * pitch - size / 2;
      const top = grid.y + (y + w / 2) * pitch - size / 2;
      surround(left, top, size, size);
      return drawTile(
        { x, y, w, h: w },
        { left, top, width: size, height: size },
        { solid: true, background, foreground: background ? 0 : -1, motif: 'Dots', level: 3 },
        0,
        false,
        random(),
      );
    })
    .join('');
  return frames.join('') + content + chips;
}

// Both layouts allocate motifs and accents across the entire composition.
// Projection happens after painting, so a cube's physical square stays square
// for motif eligibility even when its screen projection is a rhombus.
export function tilePainter(settings, colors, tileMap, options) {
  const { flatSeed, columns, gutter, ink, paper } = settings;
  const { visible, rows, gap, scale, postcard, outline, floating } = options;
  // Explicit saves keep their original waves and seeded motif order.
  const waveName =
    settings.roundWaveStyle === 'semicircles'
      ? 'Semicircles'
      : settings.roundWaveStyle === 'concentric'
        ? 'Concentric waves'
        : 'Round waves';
  const weights = settings.weights ?? originalWeights;
  // Keep the original saved key so existing drafts retain the toggle.
  const squareTilesOnly = settings.singleCellShapes;
  const continuous = squareTilesOnly
    ? settings.motifs.filter((name) => !motifGroups.Shapes.includes(name))
    : null;
  const squareShapes = settings.requireSquareShapes
    ? settings.motifs.filter((name) => motifGroups.Shapes.includes(name))
    : [];
  const random = randomStream(flatSeed ^ 0x9e3779b9);
  const palette = [ink, ...colors];
  const paint = (slot) => (slot === -1 ? paper : palette[Math.min(slot, colors.length)]);
  function drawTile(piece, bounds, defaults, turn, drawGaps = false, remainder = 0) {
    const { x, y, w, h, faceId, role, depth = 0, flipX, flipY } = piece;
    // Eighth-cell units distinguish even the smallest scattered fragments.
    const id = faceId ?? [flatSeed, columns, rows, x * 8, y * 8, w * 8, h * 8].join(':');
    const edit = settings.tileEdits?.[id];
    const tile = { ...defaults, ...edit };
    // Test the final grid piece, including splits and fractional scatter chips.
    // Keep manual overrides intact so disabling the rule restores them.
    const shapesAllowed = !!role || !squareTilesOnly || w === h;
    const shapeRequired = !role && w === h && squareShapes.length > 0;
    if (shapeRequired) {
      tile.solid = false;
      if (!motifGroups.Shapes.includes(tile.motif)) {
        tile.motif = squareShapes.includes(defaults.motif)
          ? defaults.motif
          : squareShapes[Math.floor(remainder * squareShapes.length)];
      }
    } else if (!shapesAllowed && motifGroups.Shapes.includes(tile.motif)) {
      tile.motif = motifGroups.Shapes.includes(defaults.motif)
        ? continuous[Math.floor(remainder * continuous.length)] ?? null
        : defaults.motif;
      if (!tile.motif) tile.solid = true;
    }
    const { motif, solid, level } = tile;
    const background = paint(tile.background);
    const foreground = paint(tile.foreground);
    const framed = tile.border && tile.border !== 'None' && depth < maxNesting;
    const n = tile.division ?? 5;
    // N smaller cells and N-1 gaps must span exactly the parent's ink box.
    const ratio = gutter / 100;
    const unit = framed ? Math.min(bounds.width, bounds.height) / (n - ratio) : 0;
    const inner = {left:bounds.left+unit, top:bounds.top+unit,
      width:bounds.width-2*unit, height:bounds.height-2*unit};
    const { left, top, width, height } = inner;
    if (tileMap)
      tileMap.push({ id, ...inner, ...tile, turn:tile.turn ?? turn, role, depth, shapesAllowed, shapeRequired, edited: !!edit });
    // A tile can have a grid of its own. Its child ring is one cell thick.
    // Keep the parent selection in the middle so every new cell can be edited.
    let rim = '';
    if (framed) {
      const cols = bounds.width / unit + ratio, lines = bounds.height / unit + ratio;
      const pad = unit * ratio / 2;
      const children = gridRim(cols,lines);
      rim = children.map((child,i) => {
        const sub = {
          ...child, faceId:id + '/' + n + '.' + i, depth:depth+1,
          role:child.corner ? 'corner' : 'border', flipX, flipY,
        };
        return drawTile(sub, {
          left:bounds.left + (flipX ? cols-child.x-child.w : child.x)*unit,
          top:bounds.top + (flipY ? lines-child.y-child.h : child.y)*unit,
          width:child.w*unit-2*pad,height:child.h*unit-2*pad,
        },{ motif:child.corner ? motifGroups.Corner[0] : tile.border, level, solid:false,
          background:tile.foreground, foreground:tile.background }, child.turn);
      }).join('');
    }
    if (solid)
      return rim + `<rect x="${left}" y="${top}" width="${width}" height="${height}" fill="${background}"/>`;
    // Normalize subtiles and merged corners to one square motif module. Keep
    // the physical aspect ratio for a strip that spans several cells.
    const local = role || framed;
    const factor = cell / Math.min(width, height);
    const tileW = local ? width * factor : postcard ? width / scale : w < 1 ? cell : w * cell - gap;
    const tileH = local ? height * factor : postcard ? height / scale : h < 1 ? cell : h * cell - gap;
    const along = piece.edge !== undefined && motifGroups.Bands.includes(motif);
    const chevron = motif === 'Full chevrons' || motif === 'Chevron strip';
    const angle = along ? (piece.edge + (chevron ? 1 : 0)) % 4 : 0;
    const wide = angle % 2 ? tileH : tileW;
    const tall = angle % 2 ? tileW : tileH;
    const mark = drawMotif(
      motif === 'Round waves' ? waveName : motif,
      wide,
      tall,
      foreground,
      tile.turn ?? turn,
      level,
      drawGaps,
    );
    const transform = angle || flipX || flipY ?
      ` transform="translate(${tileW/2} ${tileH/2}) scale(${flipX?-1:1} ${flipY?-1:1}) rotate(${angle*90}) translate(${-wide/2} ${-tall/2})"` : '';
    // A medallion turns a corner with the whole quarter arc. Give it a
    // matching paper shape without clipping any motif or nested border.
    const rounded = piece.round && motif === 'Arcs' && !framed;
    const ground = rounded
      ? `<circle cx="${turn%2 ? tileW : 0}" cy="${turn<2 ? tileH : 0}" r="${cell}" fill="${background}"/>`
      : `<rect width="100%" height="100%" fill="${background}"/>`;
    return rim + `<svg x="${left}" y="${top}" width="${width}" height="${height}" viewBox="0 0 ${tileW} ${tileH}" overflow="hidden">${rounded ? '' : ground}<g fill="${foreground}"${transform}>${rounded ? ground : ''}${mark}</g></svg>`;
  }

  const mix = settings.motifBalance && motifMix(settings.motifs, settings.motifBalance);
  const nonSquareMix = mix && squareTilesOnly && motifMix(continuous, settings.motifBalance);
  const mixRanks = mix && tileRanks(visible, flatSeed ^ 0x58ca27be);
  const focus = settings.accentContrast && settings.coverage > 0 &&
    chooseAccent(colors, settings, settings.contrastMode);
  // Don't spend the only accent on a corner hidden by the circular cut.
  const tinted = focus && !outline && settings.shape === 'circle'
    ? visible.filter(({x, y, w, h}) =>
        Math.hypot(2*x + w - columns, 2*y + h - columns) <= columns - gutter / 100)
    : visible;
  const tintRanks = focus && tileRanks(tinted, flatSeed ^ 0x38994ff1);
  const tintCount = Math.max(1, Math.round(tinted.length * settings.coverage / 100));
  const supporting = focus && colors.flatMap((c, i) =>
    [ink, paper, colors[focus.slot - 1]].includes(c) ? [] : [i + 1]);
  function paintParts(parts, bounds) {
    // Consume the same six draws even for a solid or fully customized tile.
    // Reuse the fractional part for a replacement without shifting later tiles.
    const motifRoll = random();
    const roll = motifRoll * settings.motifs.length;
    const colorRoll = random();
    const sample = Math.floor(colorRoll * colors.length);
    const accent = colors[sample];
    const tint = random() * 100 < settings.coverage;
    const originalLight =
      tint && accent && !((floating || settings.product) && accent === ink) ? sample + 1 : -1;
    const reverse = random() < 0.4;
    const turn = Math.floor(random() * 4);
    const level = weights[Math.floor(random() * weights.length)];
    const drawPiece = (piece) => {
      const group = nonSquareMix && piece.w !== piece.h ? nonSquareMix : mix;
      const motif = group
        ? mixChoice(group, (mixRanks.get(piece.source ?? piece) + 0.5) / visible.length, motifRoll)
        : settings.motifs[Math.floor(roll)];
      let light = originalLight;
      if (focus && tintRanks.has(piece.source ?? piece)) {
        const rank = tintRanks.get(piece.source ?? piece);
        light = rank >= tintCount ? -1 : rank % 3 === 0 || !supporting.length
          ? focus.slot : supporting[Math.floor(colorRoll * supporting.length)];
      }
      const drawGaps = reverse && ['Stripes', 'Diagonals', 'Spread arcs'].includes(motif);
      const [background, foreground] = reverse && !drawGaps ? [0, light] : [light, 0];
      const fixedMark = !settings.weights && (motif === 'Rings' || motif === 'Crosses');
      const defaults = { motif, level: fixedMark ? 3 : level, foreground, background, solid: !motif };
      return drawTile(
        piece,
        bounds(piece),
        defaults,
        turn,
        drawGaps,
        roll % 1,
      );
    };
    return parts.map(drawPiece).join('');
  }
  return { drawTile, paintParts };
}

export function printLayers(size, composition, mode, paintColor, surface, paper) {
  const { w: width, h: height } = size;
  // The art stays in trim coordinates. Only the backing extends into bleed.
  // Place it outside the disc clip but inside the product knockout mask.
  const fillSheet = mode === 'background';
  const inset = fillSheet ? size.inset : 0;
  const backing = fillSheet
    ? `<rect x="${-inset}" y="${-inset}" width="${size.width}" height="${size.height}" fill="${paintColor}"/>`
    : '';
  const body = backing + composition;
  // Omit the substrate from the ink layer. A transparent fill alone would
  // reveal the solid ink beneath inverted motifs instead of the product.
  let drawing = body;
  if (surface) {
    // Transparent face gutters also occlude any cubes behind them.
    const paint = /(fill|stroke)="(#[a-f0-9]{6}|transparent)"/gi;
    const isGround = (value) => value === 'transparent' || value.toUpperCase() === paper.toUpperCase();
    const stencil = body.replace(
      paint,
      (_, key, value) => key + '="' + (isGround(value) ? 'black' : 'white') + '"',
    );
    const inks = body.replace(paint, (match, key, value) =>
      isGround(value) ? key + '="none"' : match,
    );
    drawing =
      `<defs><mask id="substrate" maskUnits="userSpaceOnUse" x="${-inset}" y="${-inset}" width="${width + 2 * inset}" height="${height + 2 * inset}">` +
      stencil +
      '</mask></defs><g mask="url(#substrate)">' +
      inks +
      '</g>';
  }
  return drawing;
}
