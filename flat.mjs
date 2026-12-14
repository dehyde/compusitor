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

// Fit whole square modules within a rectangle, keeping equal opposite margins.
export function squareGrid(width, height, count) {
  const unit = Math.min(width, height) / count;
  const columns = Math.max(1, Math.floor(width / unit + 1e-9));
  const rows = Math.max(1, Math.floor(height / unit + 1e-9));
  return {
    unit,
    columns,
    rows,
    x: (width - columns * unit) / 2,
    y: (height - rows * unit) / 2,
  };
}

export function drawMotif(name, width, height, ink, turn, steps) {
  const size = Math.min(width, height);
  const cx = width / 2;
  const cy = height / 2;
  const count = [3, 5, 8][steps - 2];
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
      const { unit, columns, rows, x, y } = squareGrid(width, height, count);
      const radius = (unit * 2) / 13;
      return Array.from({ length: rows }, (_, row) =>
        Array.from({ length: columns }, (_, col) =>
          circle(x + (col + 0.5) * unit, y + (row + 0.5) * unit, radius),
        ).join(''),
      ).join('');
    }
    case 'Checker': {
      const checkerCount = [5, 8, 13][steps - 2];
      const { unit, columns, rows, x, y } = squareGrid(width, height, checkerCount);
      return Array.from({ length: rows }, (_, row) =>
        Array.from({ length: columns }, (_, col) =>
          (col + row) % 2
            ? `<rect x="${x + col * unit}" y="${y + row * unit}" width="${unit}" height="${unit}"/>`
            : '',
        ).join(''),
      ).join('');
    }
    case 'Grid': {
      const { unit, columns, rows, x, y } = squareGrid(width, height, count);
      const stroke = unit / 8;
      const innerX = x + stroke / 2,
        innerY = y + stroke / 2;
      const gridW = columns * unit - stroke,
        gridH = rows * unit - stroke;
      const vertical = Array.from({ length: columns + 1 }, (_, i) => {
        const px = i === columns ? innerX + gridW : Math.max(innerX, x + i * unit);
        return `<path d="M${px} ${innerY}v${gridH}"/>`;
      });
      const horizontal = Array.from({ length: rows + 1 }, (_, i) => {
        const py = i === rows ? innerY + gridH : Math.max(innerY, y + i * unit);
        return `<path d="M${innerX} ${py}h${gridW}"/>`;
      });
      return `<g fill="none" stroke="${ink}" stroke-width="${stroke}">${vertical.join('')}${horizontal.join('')}</g>`;
    }
    case 'Steps': {
      // A stepped silhouette in a centered square, with equal risers and treads.
      const n = count;
      const unit = size / n;
      const x = (width - size) / 2,
        y = (height - size) / 2;
      let d = `M${x} ${y + size}V${y + size - unit}`;
      for (let i = 0; i < n; i++) {
        d += `H${x + (i + 1) * unit}`;
        if (i < n - 1) d += `V${y + size - (i + 2) * unit}`;
      }
      d += `V${y + size}Z`;
      const transform = turn % 2 ? ` transform="rotate(180 ${cx} ${cy})"` : '';
      return `<path d="${d}"${transform}/>`;
    }
    case 'Waves': {
      const { unit, columns, rows, x, y } = squareGrid(width, height, count);
      const amplitude = unit * 0.7;
      const stroke = unit / 8;
      return Array.from({ length: rows }, (_, row) => {
        const baseline = y + (row + 0.5) * unit;
        let d = `M${x} ${baseline}`;
        for (let col = 0; col < columns; col++) {
          const left = x + col * unit;
          d += ` Q${left + unit / 4} ${baseline - amplitude} ${left + unit / 2} ${baseline}`;
          d += ` Q${left + (3 * unit) / 4} ${baseline + amplitude} ${left + unit} ${baseline}`;
        }
        return `<path d="${d}" fill="none" stroke="${ink}" stroke-width="${stroke}" stroke-linecap="butt"/>`;
      }).join('');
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
  const art = tiles.map(({ x, y, w, h }) => {
    const motif = settings.motifs[Math.floor(random() * settings.motifs.length)];
    const accent = colors[Math.floor(random() * colors.length)];
    const light = random() * 100 < settings.coverage ? accent : paper;
    const reverse = random() < 0.4;
    const [background, foreground] = reverse ? [ink, light] : [light, ink];
    const tileW = w * cellW - gap;
    const tileH = h * cellH - gap;
    const turn = Math.floor(random() * 4);
    const steps = 2 + Math.floor(random() * 3);
    const mark = drawMotif(motif, tileW, tileH, foreground, turn, steps);
    return `<svg x="${margin + x * cellW + gap / 2}" y="${margin + y * cellH + gap / 2}" width="${tileW}" height="${tileH}" overflow="hidden"><rect width="100%" height="100%" fill="${background}"/><g fill="${foreground}">${mark}</g></svg>`;
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="Memphis flat composition, seed ${flatSeed}"><rect width="100%" height="100%" fill="${paper}"/>${art.join('')}</svg>`;
}
