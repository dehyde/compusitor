import { formats, randomStream } from './geometry.mjs';

export const motifs = ['Arcs', 'Rings', 'Stripes', 'Pills', 'Crosses', 'Dots'];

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

function drawMotif(name, width, height, ink, turn, steps, id) {
  const size = Math.min(width, height);
  const cx = width / 2;
  const cy = height / 2;
  const circle = (x, y, r) => `<circle cx="${x}" cy="${y}" r="${r}"/>`;
  switch (name) {
    case 'Arcs': {
      const step = size / steps;
      const x = turn % 2 ? width : 0;
      const y = turn < 2 ? height : 0;
      const rings = Array.from({ length: Math.ceil(Math.hypot(width, height) / step) }, (_, i) =>
        circle(x, y, (i + 0.5) * step),
      );
      return `<g stroke="${ink}" fill="none" stroke-width="${step * 0.52}">${rings.join('')}</g>`;
    }
    case 'Rings':
      return `<circle cx="${cx}" cy="${cy}" r="${size * 0.325}" stroke="${ink}" stroke-width="${size * 0.18}" fill="none"/>`;
    case 'Pills': {
      const inset = size * 0.085;
      return `<rect x="${inset}" y="${inset}" width="${width - 2 * inset}" height="${height - 2 * inset}" rx="${size / 2 - inset}"/>`;
    }
    case 'Crosses': {
      const arm = size * 0.29;
      return `<path d="M${cx - arm} ${cy - arm}l${2 * arm} ${2 * arm}m0 ${-2 * arm}l${-2 * arm} ${2 * arm}" fill="none" stroke="${ink}" stroke-width="${size * 0.18}"/>`;
    }
    case 'Stripes':
    case 'Dots': {
      const stripes = name === 'Stripes';
      const pitch = size / (steps + (stripes ? 0 : 2));
      const mark = stripes
        ? `<rect width="${pitch * 0.46}" height="${pitch}"/>`
        : circle(pitch / 2, pitch / 2, pitch * 0.22);
      const angle = stripes ? [45, -45, 0, 90][turn] : 0;
      return `<defs><pattern id="pattern-${id}" width="${pitch}" height="${pitch}" patternUnits="userSpaceOnUse" patternTransform="rotate(${angle})" fill="${ink}">${mark}</pattern></defs><rect width="100%" height="100%" fill="url(#pattern-${id})"/>`;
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
