import { randomStream } from './geometry.mjs';

export const shapeDefaults = {
  shape: 'grid',
  placement: 'center',
  shapeSize: 72,
  edgeStyle: 'clean',
  scatter: 60,
};
export const shapes = ['grid', 'square', 'circle'];
const placements = ['left', 'center', 'right'];
export const edges = ['clean', 'tiled', 'scatter'];

export function validPlacement(value) {
  return (
    placements.includes(value) ||
    (Array.isArray(value) &&
      value.length === 2 &&
      value.every((v) => Number.isFinite(v) && v >= 0 && v <= 1))
  );
}

export function isFloating(settings) {
  return settings.mode !== 'ornament' && (settings.shape === 'circle' || settings.shape === 'square');
}

// Size measures the entire silhouette including its border, relative to the
// short trim dimension. Bleed does not move the art. Left/right face the viewer.
export function shapeGrid(width, height, settings) {
  const { columns, gutter, shapeSize, placement } = settings;
  const short = Math.min(width, height);
  const side = (short * shapeSize) / 100;
  const inset = Math.min(short * 0.065, (short - side) / 2);
  // Normalized centers keep a manual placement portable across print sizes.
  // Leave a small transparent margin even after a resize or format change.
  const origin = (length, center) =>
    Math.max(short * 0.01, Math.min(length - side - short * 0.01, center * length - side / 2));
  const manual = Array.isArray(placement);
  const left = manual
    ? origin(width, placement[0])
    : placement === 'center'
      ? (width - side) / 2
      : placement === 'left'
        ? inset
        : width - side - inset;
  const top = manual
    ? origin(height, placement[1])
    : placement === 'center'
      ? (height - side) / 2
      : inset;
  // Reserve the outer gutter even when it has no color.
  const extra = gutter / 100;
  const pitch = side / (columns + extra);
  const offset = (extra * pitch) / 2;
  return { rows: columns, x: left + offset, y: top + offset, pitch, left, top, side };
}

export function moveShape(settings, { w, h }, dx, dy) {
  const { left, top, side } = shapeGrid(w, h, settings);
  const limit = side / 2 + Math.min(w, h) * 0.01;
  const center = (p, length) => Math.max(limit, Math.min(length - limit, p + side / 2)) / length;
  return [center(left + dx, w), center(top + dy, h)];
}

// Each cell has a stable rank independent of the motif, scale and palette.
// A seed-specific direction makes one side of the cloud break up sooner.
// The smaller pieces occupy exact subdivisions and use fully opaque fills.
export function contour(settings) {
  const { columns: n, shape, flatSeed, scatter, edgeStyle } = settings;
  const wind = randomStream(flatSeed ^ 0xc9a87061)() * Math.PI * 2;
  const mainDiagonal = wind > Math.PI;
  const strength = scatter / 100;
  const circular = shape === 'circle';
  const radius = (x, y) => (circular ? Math.hypot(x, y) : Math.max(Math.abs(x), Math.abs(y)));
  const cells = [];
  const chips = [];
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const random = randomStream(flatSeed ^ Math.imul(1 + x + y * n, 0x7f4a7c15));
      const u = (2 * x + 1 - n) / n,
        v = (2 * y + 1 - n) / n;
      const r = radius(u, v);
      const corner = Math.abs(u) === (n - 1) / n && Math.abs(v) === (n - 1) / n;
      if (edgeStyle === 'tiled') {
        // A pixel circle follows cell centers. A stepped square has notches
        // along its perimeter, leaving the inner square intact.
        const edge = r === (n - 1) / n;
        const notch = corner
          ? (x === y) === mainDiagonal
          : Math.min(Math.abs(u), Math.abs(v)) > 1 / n && random() < 0.32;
        cells.push(circular ? r <= 1 && !corner : !edge || !notch);
        continue;
      }
      const drift = (u * Math.cos(wind) + v * Math.sin(wind)) * 0.23;
      const core = r <= Math.max(Math.SQRT2 / n, 0.74 - 0.5 * strength);
      const distance = r + drift + (random() - 0.5) * 0.24;
      const fade = (distance - (0.85 - 0.62 * strength)) / 0.56 - Math.max(0, 1 - strength * 4);
      const outside = circular && (corner || r > 1);
      // On a 3×3 square there are just eight rim cells. Give the downwind
      // corner a head start so a small grid can still produce loose tiles.
      const leading = n === 3 && corner && drift > 0.14 && strength > 0.2;
      const intact = core || (!outside && (strength === 0 || (!leading && random() > fade)));
      cells.push(intact);
      if (intact || (outside && strength === 0)) continue;
      // Sample the falloff at four half-cell centers. Farther out, some
      // survivors shrink once more to leave more air between isolated tiles.
      for (let i = 0; i < 4; i++) {
        const cx = x + 0.25 + (i % 2) * 0.5,
          cy = y + 0.25 + Math.floor(i / 2) * 0.5;
        const d = radius((2 * cx) / n - 1, (2 * cy) / n - 1) + drift * 0.45;
        const innerCorner = Math.abs(cx - n / 2) < 1 && Math.abs(cy - n / 2) < 1;
        const keep =
          random() <= Math.min(outside ? strength * 3 : 1, (1.22 - 0.13 * strength - d) * 1.55) ||
          (leading && innerCorner);
        const size = random() < (d - 0.53) * 1.2 ? 0.25 : 0.5;
        if (keep) chips.push({ x: cx - size / 2, y: cy - size / 2, w: size, h: size });
      }
    }
  return { cells, chips };
}

// Cut only along cell boundaries, coalescing equal runs on successive rows.
// Unaffected tiles keep their original bounds, motif, rotation and color.
export function survivingTiles(tile, columns, cells) {
  const pieces = [];
  const right = tile.x + tile.w;
  for (let y = tile.y; y < tile.y + tile.h; y++) {
    let x = tile.x;
    while (x < right) {
      if (!cells[y * columns + x]) {
        x++;
        continue;
      }
      const start = x;
      while (x < right && cells[y * columns + x]) x++;
      const w = x - start;
      const above = pieces.find((t) => t.x === start && t.w === w && t.y + t.h === y);
      if (above) above.h++;
      else pieces.push({ x: start, y, w, h: 1 });
    }
  }
  return pieces;
}
