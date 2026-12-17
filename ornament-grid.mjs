import { artboardSize } from './artboard.mjs';
import { artboardGrid, cell, motifGroups, partition, tilePainter } from './flat.mjs';
import { gridRim } from './grid-rim.mjs';

export const gridDefaults = {
  gridBorders: true,
  divisions: [5, 5, 5, 5, 5, 5],
  rosetteCount: 1,
};
export function gridSettings(s) {
  const { w, h } = artboardSize(s);
  const grid = artboardGrid(w, h, s.columns, s.gutter / 100, s.edgeToEdge);
  const short = Math.min(s.columns, grid.rows);
  const square = s.ornamentLayout === 'medallion';
  const cols = square ? short : s.columns,
    rows = square ? short : grid.rows;
  // Reserve at least one central cell, or one per panel. A single cell
  // can still divide into four quarters, including on very narrow products.
  const maxRows =
    s.inlay === 'open'
      ? Math.max(1, Math.floor((short - 1) / 2))
      : Math.floor(Math.min(cols - (s.ornamentLayout === 'triptych' ? 3 : 1), rows - 1) / 2);
  const layers = Math.min(Math.max(s.layers, s.inlay === 'open' ? 1 : 0), maxRows);
  const field = { x: layers, y: layers, w: cols - 2 * layers, h: rows - 2 * layers };
  return {
    cols,
    rows,
    field,
    layers,
    maxRows,
    pitch: grid.pitch,
    x: (w - cols * grid.pitch) / 2,
    y: (h - rows * grid.pitch) / 2,
  };
}

function panels(box, layout) {
  if (layout !== 'triptych') return [box];
  const side = Math.max(1, Math.round(box.w * 0.29));
  return [
    { ...box, w: side },
    { ...box, x: box.x + side, w: box.w - 2 * side },
    { ...box, x: box.x + box.w - side, w: side },
  ];
}

// Partition whole cells only once. Mirrors and repeats reuse the same source
// tile. An odd center line belongs to a single strip without overlapping copies.
function halves(n, symmetry) {
  if (symmetry === 'free' || n === 1) return [[{ at: 0, size: n }]];
  const size = Math.floor(n / 2);
  const groups = [
    [
      { at: 0, size },
      { at: n - size, size, flip: symmetry === 'mirror' },
    ],
  ];
  if (n % 2) groups.push([{ at: size, size: 1 }]);
  return groups;
}
function fields(box, s, seed) {
  const groups = [];
  for (const xs of halves(box.w, s.symmetry))
    for (const ys of halves(box.h, s.symmetry)) {
      const w = xs[0].size,
        h = ys[0].size;
      for (const t of partition(w, h, Math.min(s.span, Math.max(w, h)), seed++)) {
        const copies = [];
        for (const a of xs)
          for (const b of ys) {
            copies.push({
              ...t,
              x: box.x + a.at + (a.flip ? w - t.x - t.w : t.x),
              y: box.y + b.at + (b.flip ? h - t.y - t.h : t.y),
              flipX: a.flip,
              flipY: b.flip,
            });
          }
        groups.push(copies);
      }
    }
  return groups;
}

// Two by two is the smallest possible rim. It has just the four turns,
// making an inward-facing rosette without a separate vector illustration.
function rosettes(box, s) {
  const groups = [];
  const side = Math.min(box.w, box.h);
  const n = s.rosetteCount;
  const stride = side / n;
  const half = stride / 2;
  const left = box.x + (box.w - side) / 2,
    top = box.y + (box.h - side) / 2;
  for (let j = 0; j < n; ++j)
    for (let i = 0; i < n; ++i) {
      const copies = gridRim(2, 2).map((t) => ({
        ...t,
        x: left + i * stride + t.x * half,
        y: top + j * stride + t.y * half,
        w: half,
        h: half,
      }));
      if (s.symmetry === 'mirror') {
        for (const t of copies) {
          t.flipX = t.x > copies[0].x;
          t.flipY = t.y > copies[0].y;
          t.turn = copies[0].turn;
          t.edge = 0;
        }
      }
      if (s.symmetry === 'free') groups.push(...copies.map((t) => [t]));
      else groups.push(copies);
    }
  return groups;
}

export function gridPlan(s) {
  const grid = gridSettings(s);
  const { cols, rows, field, layers } = grid;
  const groups = [];
  const id = (code, t) =>
    'o:' +
    [
      s.flatSeed,
      code * 100 + cols,
      rows,
      ...[t.x, t.y, t.w, t.h].map((v) => Math.round(v * 24)),
    ].join(':');
  for (let i = 0; i < layers; ++i) {
    const w = cols - 2 * i,
      h = rows - 2 * i;
    const ring = gridRim(w, h);
    const linked = new Map();
    for (const t of ring) {
      const corner =
        t.corner && (s.ornamentLayout === 'medallion' || motifGroups.Bands.includes(s.bands[i]));
      const role = corner ? 'corner' : 'border';
      const piece = {
        ...t,
        x: t.x + i,
        y: t.y + i,
        role,
        row: i,
        round: corner && i === 0 && s.ornamentLayout === 'medallion',
      };
      const key =
        s.symmetry === 'free'
          ? id(1, piece)
          : s.symmetry === 'repeat'
            ? String(t.corner)
            : [Math.min(t.x, w - 1 - t.x), Math.min(t.y, h - 1 - t.y)].join(',');
      if (!linked.has(key)) linked.set(key, []);
      linked.get(key).push(piece);
    }
    for (const group of linked.values()) {
      for (const t of group) {
        t.faceId = id(1, group[0]);
        if (s.symmetry === 'mirror') {
          t.flipX = t.x !== group[0].x;
          t.flipY = t.y !== group[0].y;
          t.edge = group[0].edge;
          t.turn = group[0].turn;
        }
      }
      groups.push(group);
    }
  }
  const bodies = panels(field, s.ornamentLayout);
  for (const [index, box] of bodies.entries()) {
    if (s.inlay === 'open') break;
    if (index === 2 && s.symmetry !== 'free') break;
    const rose = s.inlay === 'rosette';
    const tiles = rose ? rosettes(box, s) : fields(box, s, s.flatSeed + index * 437);
    for (const group of tiles) {
      if (bodies.length === 3 && index === 0 && s.symmetry !== 'free') {
        const flip = s.symmetry === 'mirror';
        group.push(
          ...group.map((t) => ({
            ...t,
            x: flip ? cols - t.x - t.w : t.x + field.w - box.w,
            flipX: flip ? !t.flipX : t.flipX,
          })),
        );
      }
      for (const t of group) {
        t.faceId = id(rose ? 3 : 2, group[0]);
        if (rose) t.role = 'rosette';
      }
      groups.push(group);
    }
  }
  return { ...grid, groups };
}

export function gridArt(s, colors, tileMap, theme, frameColor) {
  const { cols, rows, pitch, x, y, groups } = gridPlan(s);
  const gap = s.gutter / 100;
  const bounds = (t) => {
    const padding = pitch * gap * Math.min(1, t.w, t.h);
    return {
      left: x + t.x * pitch + padding / 2,
      top: y + t.y * pitch + padding / 2,
      width: t.w * pitch - padding,
      height: t.h * pitch - padding,
    };
  };
  const visible = groups.filter((g) => !g[0].role).map((g) => g[0]);
  const { drawTile, paintParts } = tilePainter({ ...s, shape: 'grid' }, colors, tileMap, {
    visible,
    rows,
    gap: gap * cell,
    scale: pitch / cell,
    floating: true,
  });
  let art = '',
    backing = '';
  const slot = (color) =>
    color === s.ink ? 0 : color === s.paper ? -1 : colors.indexOf(color) + 1;
  const framed = s.fillMode === 'frame' && gap;
  if (framed && s.inlay === 'tiles') {
    art += `<rect x="${x - (gap * pitch) / 2}" y="${y - (gap * pitch) / 2}" width="${(cols + gap) * pitch}" height="${(rows + gap) * pitch}" fill="${frameColor}"/>`;
  }
  for (const [i, group] of groups.entries()) {
    const source = group[0];
    if (!source.role) {
      for (const t of group.slice(1)) t.source = source;
      art += paintParts(group, bounds);
      continue;
    }
    const { row, role } = source;
    const rose = role === 'rosette',
      corner = role === 'corner';
    const motif = rose || corner ? motifGroups.Corner[0] : s.bands[row];
    const reverse = !rose && row % 2 === 0;
    const [bg, ink] = reverse ? [s.ink, s.paper] : [s.paper, s.ink];
    const key = rose ? i + 328 : row * 29 + (corner ? 8 : 0);
    const tone = theme.accent(key, bg, ink, rose || corner ? 2 : 1.2);
    const defaults = {
      motif,
      solid: false,
      background: slot(bg),
      foreground: slot(tone),
      level: theme.level(rose ? 111 : row + 14),
      border: rose ? 'None' : s.bandTrim[row],
      division: rose ? 5 : s.divisions[row],
    };
    for (const t of group) {
      if (framed && s.inlay !== 'tiles') {
        const pad = (gap * Math.min(1, t.w, t.h)) / 2;
        // A union of cell footprints leaves the open center transparent.
        backing += `<rect x="${x + (t.x - pad) * pitch}" y="${y + (t.y - pad) * pitch}" width="${(t.w + 2 * pad) * pitch}" height="${(t.h + 2 * pad) * pitch}" fill="${frameColor}"/>`;
      }
      art += drawTile(t, bounds(t), defaults, t.turn);
    }
  }
  return backing + art;
}
