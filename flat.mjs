import { formats, randomStream } from './geometry.mjs';

export const motifs = [
  'Arcs',
  'Rings',
  'Stripes',
  'Pills',
  'Crosses',
  'Dots',
  'Checker',
  'Grid',
  'Steps',
  'Waves',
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

// A Fibonacci count divides the tile exactly, with complete marks at each edge.
export function stripeLayout(length, count) {
  const unit = length / (2 * count + 1);
  return Array.from({ length: count }, (_, i) => ({ start: (2 * i + 1) * unit, width: unit }));
}

function drawMotif(name, width, height, ink, turn, steps, id) {
  const size = Math.min(width, height);
  const cx = width / 2;
  const cy = height / 2;
  const count = [3, 5, 8][steps - 2];
  const weight = size / 13;
  const circle = (x, y, r) => `<circle cx="${x}" cy="${y}" r="${r}"/>`;
  switch (name) {
    case 'Arcs': {
      const step = size / count;
      const x = turn % 2 ? width : 0;
      const y = turn < 2 ? height : 0;
      const rings = Array.from({ length: count }, (_, i) => circle(x, y, (i + 0.5) * step));
      return `<g stroke="${ink}" fill="none" stroke-width="${step * 0.5}">${rings.join('')}</g>`;
    }
    case 'Rings':
      return `<circle cx="${cx}" cy="${cy}" r="${(size * 4) / 13}" stroke="${ink}" stroke-width="${(size * 2) / 13}" fill="none"/>`;
    case 'Pills': {
      const inset = size / 13;
      return `<rect x="${inset}" y="${inset}" width="${width - 2 * inset}" height="${height - 2 * inset}" rx="${size / 2 - inset}"/>`;
    }
    case 'Crosses': {
      const arm = (size * 3) / 13;
      return `<path d="M${cx - arm} ${cy - arm}l${2 * arm} ${2 * arm}m0 ${-2 * arm}l${-2 * arm} ${2 * arm}" fill="none" stroke="${ink}" stroke-width="${(size * 2) / 13}"/>`;
    }
    case 'Stripes': {
      const horizontal = turn % 2 === 0;
      return stripeLayout(horizontal ? height : width, count)
        .map(({ start, width: thickness }) =>
          horizontal
            ? `<rect x="0" y="${start}" width="${width}" height="${thickness}"/>`
            : `<rect x="${start}" y="0" width="${thickness}" height="${height}"/>`,
        )
        .join('');
    }
    case 'Dots': {
      const cols = Math.max(1, Math.round((count * width) / size));
      const rows = Math.max(1, Math.round((count * height) / size));
      const stepX = width / cols,
        stepY = height / rows;
      const radius = (Math.min(stepX, stepY) * 2) / 13;
      return Array.from({ length: rows }, (_, row) =>
        Array.from({ length: cols }, (_, col) =>
          circle((col + 0.5) * stepX, (row + 0.5) * stepY, radius),
        ).join(''),
      ).join('');
    }
    case 'Checker': {
      const cols = Math.max(1, Math.round((count * width) / size));
      const rows = Math.max(1, Math.round((count * height) / size));
      return Array.from({ length: rows }, (_, y) =>
        Array.from({ length: cols }, (_, x) =>
          (x + y) % 2
            ? `<rect x="${(x * width) / cols}" y="${(y * height) / rows}" width="${width / cols}" height="${height / rows}"/>`
            : '',
        ).join(''),
      ).join('');
    }
    case 'Grid': {
      const linesX = stripeLayout(width, count),
        linesY = stripeLayout(height, count);
      return (
        linesX
          .map(
            ({ start, width: thickness }) =>
              `<rect x="${start}" width="${thickness}" height="${height}"/>`,
          )
          .join('') +
        linesY
          .map(
            ({ start, width: thickness }) =>
              `<rect y="${start}" width="${width}" height="${thickness}"/>`,
          )
          .join('')
      );
    }
    case 'Steps': {
      const inset = weight,
        n = 5;
      let d = `M${inset} ${height - inset}`;
      for (let i = 0; i < n; i++) {
        d += ` H${inset + ((width - 2 * inset) * (i + 1)) / n} V${height - inset - ((height - 2 * inset) * (i + 1)) / n}`;
      }
      return `<path d="${d}" fill="none" stroke="${ink}" stroke-width="${weight}" stroke-linecap="square" stroke-linejoin="miter"/>`;
    }
    case 'Waves': {
      const paths = stripeLayout(height, count).map(({ start, width: band }) => {
        const y = start + band / 2,
          amplitude = band * 0.35;
        return `<path d="M0 ${y} C${width / 8} ${y - amplitude} ${width / 8} ${y + amplitude} ${width / 4} ${y} S${(3 * width) / 8} ${y - amplitude} ${width / 2} ${y} S${(5 * width) / 8} ${y + amplitude} ${(3 * width) / 4} ${y} S${(7 * width) / 8} ${y - amplitude} ${width} ${y}" fill="none" stroke="${ink}" stroke-width="${band * 0.45}"/>`;
      });
      return paths.join('');
    }
  }
}

export function renderFlat(settings, colors) {
  const [width, height] = formats[settings.format];
  const { columns, span, flatSeed, gutter, ink, paper } = settings;
  const rows = Math.max(2, Math.round((columns * height) / width));
  const tiles = partition(columns, rows, span, flatSeed);
  const margin = Math.min(width, height) * 0.052;
  const cellW = (width - 2 * margin) / columns;
  const cellH = (height - 2 * margin) / rows;
  const gap = (Math.min(cellW, cellH) * gutter) / 100;
  const random = randomStream(flatSeed ^ 0x9e3779b9);
  const art = tiles.map(({ x, y, w, h }, id) => {
    const motif = settings.motifs[Math.floor(random() * settings.motifs.length)];
    const accent = colors[Math.floor(random() * colors.length)];
    const light = random() * 100 < settings.coverage ? accent : paper;
    const reverse = random() < 0.4;
    const [background, foreground] = reverse ? [ink, light] : [light, ink];
    const tileW = w * cellW - gap;
    const tileH = h * cellH - gap;
    const turn = Math.floor(random() * 4);
    const steps = 2 + Math.floor(random() * 3);
    const mark = drawMotif(motif, tileW, tileH, foreground, turn, steps, id);
    return `<svg x="${margin + x * cellW + gap / 2}" y="${margin + y * cellH + gap / 2}" width="${tileW}" height="${tileH}" overflow="hidden"><rect width="100%" height="100%" fill="${background}"/><g fill="${foreground}">${mark}</g></svg>`;
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="Memphis flat composition, seed ${flatSeed}"><rect width="100%" height="100%" fill="${paper}"/>${art.join('')}</svg>`;
}
