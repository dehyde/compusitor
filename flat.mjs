import { details } from './products.mjs';
import { randomStream } from './geometry.mjs';
import { artboardSize, svgSheet } from './artboard.mjs';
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
];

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
const cell = 120;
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

export function artboardGrid(width, height, columns, frame = 0) {
  const rows = gridRows(width, height, columns);
  const margin = Math.min(width, height) * 0.052;
  // Tile bounds already include half a gutter at each perimeter edge.
  // Reserve the other two halves before fitting the square cells.
  const across = columns + frame;
  const down = rows + frame;
  // Keep the average margin near the original, with a minimum on each side.
  const pitch = Math.min(
    (width + height - 4 * margin) / (across + down),
    (width - margin) / across,
    (height - margin) / down,
  );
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

// Retain the sample indices as the curve moves. A sample that becomes
// paper would hide the perimeter, so fall back to the ink swatch.
export function frameSwatches({ ink, paper }, colors) {
  const base = [ink.toUpperCase(), paper.toUpperCase()];
  return [ink, ...colors.map((color) => (base.includes(color.toUpperCase()) ? null : color))];
}

export function renderFlat(settings, colors) {
  const size = artboardSize(settings);
  const { w: width, h: height } = size;
  const { columns, span, flatSeed, gutter, ink, paper } = settings;
  const framed = settings.solidFrame && gutter > 0;
  const swatches = framed ? frameSwatches(settings, colors) : null;
  const frameColor = framed ? (swatches[settings.frameIndex] ?? ink) : null;
  const accents = framed ? swatches.slice(1) : colors;
  const floating = isFloating(settings);
  const fill = !floating && settings.edgeToEdge;
  const grid = floating
    ? shapeGrid(width, height, settings)
    : artboardGrid(width, height, columns, framed ? gutter / 100 : 0);
  if (fill) {
    // Framed prints extend the backing field all the way to the cut.
    // Unframed ones cover the sheet and crop equally on opposing sides.
    const g = gutter / 100;
    grid.pitch = framed
      ? Math.min(width / (columns + g), height / (grid.rows + g))
      : Math.max(width / (columns - g), height / (grid.rows - g));
    grid.x = (width - columns * grid.pitch) / 2;
    grid.y = (height - grid.rows * grid.pitch) / 2;
  }
  // partition clips each axis at the grid boundary. Keep the original
  // random distribution for a saved or pinned span from a larger grid.
  const outline = floating && settings.edgeStyle !== 'clean' ? contour(settings) : null;
  const tiles = partition(columns, grid.rows, floating ? Math.min(columns, span) : span, flatSeed);
  const gap = (cell * gutter) / 100;
  const scale = grid.pitch / cell;
  const half = (gap * scale) / 2;
  // As in Memphis' grid.pde, the exposed parts of one field form both
  // the interior gutters and the perimeter. Merged tiles cover their seams.
  const frame =
    framed && !fill && !floating
      ? `<rect x="${grid.x - half}" y="${grid.y - half}" width="${columns * grid.pitch + 2 * half}" height="${grid.rows * grid.pitch + 2 * half}" fill="${frameColor}"/>`
      : '';
  // Explicit saves keep their original waves and seeded motif order.
  const waveName =
    settings.roundWaveStyle === 'semicircles'
      ? 'Semicircles'
      : settings.roundWaveStyle === 'concentric'
        ? 'Concentric waves'
        : 'Round waves';
  const weights = settings.weights ?? originalWeights;
  const random = randomStream(flatSeed ^ 0x9e3779b9);
  const retained = [];
  const art = tiles.map((tile) => {
    const motif = settings.motifs[Math.floor(random() * settings.motifs.length)];
    const accent = accents[Math.floor(random() * accents.length)];
    const tint = random() * 100 < settings.coverage;
    const light =
      tint && accent && accent !== frameColor && !((floating || settings.product) && accent === ink)
        ? accent
        : paper;
    // Keep a light ground against the ink frame, like wireFillGrid.
    // Still consume the same random values so the layout stays fixed.
    const reverse = random() < 0.4 && frameColor !== ink;
    // Painting paper over ink at the clip boundary leaves a hairline when
    // rasterized. For edge-to-edge bands paint the inverse geometry directly.
    const drawGaps = reverse && ['Stripes', 'Diagonals', 'Spread arcs'].includes(motif);
    const [background, foreground] = reverse && !drawGaps ? [ink, light] : [light, ink];
    const turn = Math.floor(random() * 4);
    const level = weights[Math.floor(random() * weights.length)];
    const fixedMark = !settings.weights && (motif === 'Rings' || motif === 'Crosses');
    const drawPiece = ({ x, y, w, h }) => {
      const tileW = w * cell - gap;
      const tileH = h * cell - gap;
      const mark = drawMotif(
        motif === 'Round waves' ? waveName : motif,
        tileW,
        tileH,
        foreground,
        turn,
        fixedMark ? 3 : level,
        drawGaps,
      );
      const left = grid.x + x * grid.pitch + half;
      const top = grid.y + y * grid.pitch + half;
      return `<svg x="${left}" y="${top}" width="${tileW * scale}" height="${tileH * scale}" viewBox="0 0 ${tileW} ${tileH}" overflow="hidden"><rect width="100%" height="100%" fill="${background}"/><g fill="${foreground}">${mark}</g></svg>`;
    };
    if (!outline) return drawPiece(tile);
    const pieces = survivingTiles(tile, columns, outline.cells);
    retained.push(...pieces);
    return pieces.map(drawPiece).join('');
  });
  const background = fill && framed ? frameColor : paper;
  const body = floating
    ? floatingArt(settings, grid, retained, outline, art, frameColor, accents)
    : `<rect width="100%" height="100%" fill="${background}"/>${frame}${art.join('')}`;
  // Omit the substrate from the ink layer. A transparent fill alone would
  // reveal the solid ink beneath inverted motifs instead of the product.
  let drawing = body;
  if (details(settings.product)?.background) {
    const paint = /(fill|stroke)="(#[a-f0-9]{6})"/gi;
    const isGround = (value) => value.toUpperCase() === paper.toUpperCase();
    const stencil = body.replace(
      paint,
      (_, key, value) => key + '="' + (isGround(value) ? 'black' : 'white') + '"',
    );
    const inks = body.replace(paint, (match, key, value) =>
      isGround(value) ? key + '="none"' : match,
    );
    drawing =
      '<defs><mask id="substrate" maskUnits="userSpaceOnUse" x="0" y="0" width="' +
      width +
      '" height="' +
      height +
      '">' +
      stencil +
      '</mask></defs><g mask="url(#substrate)">' +
      inks +
      '</g>';
  }
  // Both the printed and knockout layers use the same circular cut.
  if (floating && !outline && settings.shape === 'circle') {
    const inset = framed ? gap * scale : 0;
    drawing =
      `<defs><clipPath id="disc"><circle cx="${grid.left + grid.side / 2}" cy="${grid.top + grid.side / 2}" r="${grid.side / 2 - inset}"/></clipPath></defs>` +
      drawing;
  }
  return svgSheet(
    size,
    drawing,
    floating || (details(settings.product)?.background && background === paper)
      ? 'none'
      : background,
    fill && !framed,
    'Memphis flat composition, seed ' + flatSeed,
  );
}

// Clip only the clean disc. A tiled outline is built from complete motifs,
// and its frame follows the retained tiles rather than their bounding box.
function floatingArt(settings, grid, tiles, outline, art, frameColor, accents) {
  const { left, top, side, pitch } = grid;
  const gap = (pitch * settings.gutter) / 100;
  const half = gap / 2;
  const paint = frameColor ?? settings.paper;
  const rect = (x, y, w, h, color) =>
    `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${color}"/>`;
  const content = art.join('');
  if (!outline) {
    if (settings.shape === 'square') return rect(left, top, side, side, paint) + content;
    return `<circle cx="${left + side / 2}" cy="${top + side / 2}" r="${side / 2}" fill="${paint}"/><g clip-path="url(#disc)">${content}</g>`;
  }
  const backing = frameColor
    ? tiles
        .map(({ x, y, w, h }) =>
          rect(
            grid.x + x * pitch - half,
            grid.y + y * pitch - half,
            w * pitch + gap,
            h * pitch + gap,
            frameColor,
          ),
        )
        .join('')
    : '';
  const chips = outline.chips
    .map(({ x, y, w }) => {
      const random = randomStream(settings.flatSeed ^ Math.imul(1 + 8 * x + 1024 * y, 0x5bd1e995));
      const accent = accents[Math.floor(random() * accents.length)];
      const color =
        random() * 100 < settings.coverage && accent && accent !== settings.paper
          ? accent
          : settings.ink;
      const inset = gap * w;
      const size = pitch * w - inset * 2;
      return rect(grid.x + x * pitch + inset, grid.y + y * pitch + inset, size, size, color);
    })
    .join('');
  return backing + content + chips;
}
