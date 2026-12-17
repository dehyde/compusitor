import { lattice, project, texture } from './geometry.mjs';
import { cell, partition, tilePainter, printLayers, frameSwatches } from './flat.mjs';
import { artboardSize, suggestedInset, svgSheet } from './artboard.mjs';
import { isFloating, shapeGrid } from './silhouette.mjs';
import { details } from './products.mjs';

const round = (x) => Number(x.toFixed(6));
const projectPoint = ([a, b, c, d, x, y], u, v) => [x + a * u + c * v, y + b * u + d * v];

// Keep the face list in lattice order while distributing colors and motifs.
// Only the final paint order changes with the camera. Local "down" always
// points down the side of a cube, even when the opposite side rotates into view.
function facesFor(settings, size) {
  const { seed, angle, cubes, spacing, shape } = settings;
  const yaw = angle * Math.PI / 180;
  const normals = [Math.sin(yaw), 1, Math.cos(yaw)];
  const faces = [];
  const points = [];
  for (const cube of lattice(seed, shape === 'circle').slice(0, cubes)) {
    const center = cube.center.map((v) => v * (1 + spacing / 100));
    const depth = project(center, yaw)[2];
    for (const [axis, normal] of normals.entries()) {
      const sign = normal < 0 ? -1 : 1;
      const u = axis === 0 ? [0, 0, -sign] : [sign, 0, 0];
      const v = axis === 1 ? [0, 0, 1] : [0, -1, 0];
      const origin = center.map((x, i) => x + ((i === axis ? sign : 0) - u[i] - v[i]) / 2);
      const [x, y] = project(origin, yaw);
      const [a, b] = project(u, yaw), [c, d] = project(v, yaw);
      const matrix = [a, b, c, d, x, y];
      const side = axis * 2 + (sign < 0 ? 1 : 0);
      const visible = Math.abs(normal) > 1e-8;
      faces.push({ cube, axis, side, matrix, depth, visible });
      if (visible) {
        for (const i of [0, 1]) for (const j of [0, 1]) points.push(projectPoint(matrix, i, j));
      }
    }
  }
  const { w, h } = size;
  const margin = settings.edgeToEdge ? 0 : suggestedInset(w, h);
  const floating = isFloating(settings);
  const { left, top, side } = shapeGrid(w, h, settings);
  const width = floating ? side : w - 2 * margin;
  const height = floating ? side : h - 2 * margin;
  const xs = points.map(([x]) => x), ys = points.map(([, y]) => y);
  const dx = Math.max(...xs) - Math.min(...xs), dy = Math.max(...ys) - Math.min(...ys);
  // Leave room for the outside stroke at any rotation, including zero spacing.
  const scale = Math.min(width / (dx + 0.022), height / (dy + 0.022));
  const tx = (floating ? left : margin) + (width - scale * dx) / 2 - scale * Math.min(...xs);
  const ty = (floating ? top : margin) + (height - scale * dy) / 2 - scale * Math.min(...ys);
  for (const face of faces) {
    face.matrix = face.matrix.map((v, i) => round(v * scale + (i === 4 ? tx : i === 5 ? ty : 0)));
  }
  return faces;
}

function classicFace({ cube, axis, side }, settings, colors) {
  const { tint, color, turn } = cube.faces[axis];
  const opposite = cube.style === 'Dot' ? 'Solid' : 'Dot';
  let type = axis === cube.specialAxis ? (side % 2 ? opposite : cube.style) : 'Arcs';
  const { textures, ink, paper, coverage } = settings;
  if (!textures.includes(type)) type = textures[(cube.id + axis) % textures.length];
  const base = tint < coverage / 100 ? colors[Math.floor(color * colors.length)] :
    type === 'Solid' ? ink : paper;
  return '<g clip-path="url(#cube-face)">' + texture(type, ink, base, turn) + '</g>';
}

function projectTile(tile, matrix) {
  const { left: x, top: y, width: w, height: h } = tile;
  const points = [[x, y], [x + w, y], [x + w, y + h], [x, y + h]]
    .map(([u, v]) => projectPoint(matrix, u, v));
  const xs = points.map(([x]) => x), ys = points.map(([, y]) => y);
  const left = Math.min(...xs), top = Math.min(...ys);
  return {
    ...tile, left, top, width: Math.max(...xs) - left, height: Math.max(...ys) - top,
    polygon: points.map((p) => p.map(round).join(',')).join(' '),
  };
}

export function renderMatrix(settings, colors, tileMap) {
  const size = artboardSize(settings);
  const faces = facesFor(settings, size);
  const { seed, ink, paper, faceGrid: n, faceSpan, fillMode, gutter } = settings;
  const surface = details(settings.product)?.background;
  const color = frameSwatches(settings, colors, surface).get(settings.frameIndex) ?? ink;
  const classic = settings.cubeStyle === 'classic';
  const gap = cell * gutter / 100;
  const scale = 1 / (n * cell + gap);
  const frame = fillMode === 'none' ? 'transparent' : color;
  const backing = gap ? '<rect width="1" height="1" fill="' + frame + '"/>' : '';
  // On screen every tile is opaque. Mask only its bounds instead of duplicating
  // thousands of paths to hide the rear cubes through transparent face gutters.
  // Printed substrates need the full ink-aware knockout in printLayers.
  const cutGutters = !surface && gap > 0 && fillMode === 'none';
  const tileRect = ({ left, top, width, height }) =>
    `<rect x="${left}" y="${top}" width="${width}" height="${height}" fill="white"/>`;
  if (classic) {
    const inset = gap / (cell + gap);
    for (const face of faces) {
      face.art = backing + '<g transform="translate(' + inset + ' ' + inset + ') scale(' +
        (1 - 2 * inset) + ')">' + classicFace(face, settings, colors) + '</g>';
      if (cutGutters) face.stencil = tileRect({
        left: inset, top: inset, width: 1 - 2 * inset, height: 1 - 2 * inset,
      });
    }
  } else {
    for (const face of faces) {
      const slot = face.cube.id * 3 + face.axis;
      face.pieces = partition(n, n, Math.min(n, faceSpan), seed ^ Math.imul(slot + 1, 0x9e3779b9));
      for (const piece of face.pieces) {
        const { x, y, w, h } = piece;
        piece.faceId = ['m', seed, face.cube.id, face.side, n, x, y, w, h].join(':');
      }
    }
    const visible = faces.flatMap((f) => f.pieces);
    const map = tileMap ? [] : null;
    const { paintParts } = tilePainter(
      { ...settings, flatSeed: seed, columns: n, shape: 'square' }, colors, map,
      { visible, rows: n, gap, scale, floating: true },
    );
    const bounds = (p) => ({
      left: (p.x * cell + gap) * scale,
      top: (p.y * cell + gap) * scale,
      width: (p.w * cell - gap) * scale,
      height: (p.h * cell - gap) * scale,
    });
    for (const face of faces) {
      face.art = backing + face.pieces.map((piece) => paintParts([piece], bounds)).join('');
      if (cutGutters) face.stencil = face.pieces.map((p) => tileRect(bounds(p))).join('');
      if (map) {
        face.tiles = map.splice(0).map((t) => projectTile(t, face.matrix));
        if (gap) face.tiles[0].plane =
          projectTile({ left: 0, top: 0, width: 1, height: 1 }, face.matrix).polygon;
      }
    }
  }
  const outline = '<rect width="1" height="1" fill="none" stroke="' + ink +
    '" stroke-width=".012" stroke-linejoin="round"/>';
  const ordered = faces.filter((face) => face.visible).sort((a, b) => a.depth - b.depth);
  const projectFace = (face, body) => '<g transform="matrix(' + face.matrix.join(' ') + ')">' + body + '</g>';
  const art = ordered
    .map((face) => {
      if (tileMap && face.tiles) tileMap.push(...face.tiles);
      return projectFace(face, face.art + outline);
    }).join('');
  const defs = classic ? '<defs><clipPath id="cube-face"><rect width="1" height="1"/></clipPath></defs>' : '';
  let drawing = printLayers(size, art, fillMode, color, surface, paper);
  if (cutGutters) {
    const edge = outline.replace(ink, 'white');
    const mask = ordered.map((face) => projectFace(face,
      '<rect width="1" height="1" fill="black"/>' + face.stencil + edge)).join('');
    drawing = '<defs><mask id="face-gaps">' + mask + '</mask></defs><g mask="url(#face-gaps)">' +
      drawing + '</g>';
  }
  return svgSheet(size, defs + drawing, 'Box Matrix composition, seed ' + seed);
}
