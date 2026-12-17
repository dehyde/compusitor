import { test } from 'node:test';
import assert from 'node:assert/strict';
import { artboardSize } from '../artboard.mjs';
import { artboardGrid, renderFlat } from '../flat.mjs';
import { gridRim } from '../grid-rim.mjs';
import { gridPlan, gridSettings } from '../ornament-grid.mjs';
import { readSnapshot, snapshot } from '../compositions.mjs';
import { variation } from '../variation.mjs';
import { printSVG } from '../save-panel.mjs';
import { example } from '../print-study/materials.mjs';
import { outputPalette } from '../palette.mjs';
import { ornamentStudy, renderOrnament, gridUpgrade } from '../ornament.mjs';

function design(patch = {}) {
  return readSnapshot({ ...example(), ...ornamentStudy('frame'), ...patch });
}
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, a + ' vs ' + b);
function draw(s) {
  const { base, colors } = outputPalette(s);
  const tiles = [];
  const svg = (s.mode === 'ornament' ? renderOrnament : renderFlat)(
    { ...s, ...base },
    colors,
    tiles,
  );
  assert.doesNotMatch(svg, /NaN|Infinity|undefined|data-tile/);
  assert.equal(printSVG(readSnapshot(JSON.parse(JSON.stringify(snapshot(s))))), svg);
  return { tiles, svg };
}

test('a rim visits every edge coordinate once, even a two by two corner group', () => {
  for (let w = 2; w <= 14; w++)
    for (let h = 2; h <= 16; h++) {
      const rim = gridRim(w, h);
      assert.equal(rim.length, 2 * (w + h) - 4);
      assert.equal(new Set(rim.map((t) => t.x + w * t.y)).size, rim.length);
      assert.deepEqual(
        rim.filter((t) => t.corner).map((t) => t.turn),
        [1, 0, 2, 3],
      );
    }
});
test('grid fields occupy each cell exactly once across symmetry axes, aspect ratios and panels', () => {
  for (const ornamentLayout of ['frame', 'medallion', 'triptych'])
    for (const symmetry of ['free', 'mirror', 'repeat'])
      for (const columns of [3, 4, 5, 6, 9, 13, 14])
        for (const layers of [0, 1, 2, 6])
          for (const [width, height] of [
            [1200, 1200],
            [1600, 900],
            [450, 1800],
            [1800, 300],
          ]) {
            const s = design({
              columns,
              ornamentLayout,
              symmetry,
              layers,
              trim: { width, height, ppi: 300 },
            });
            const g = gridPlan(s);
            const flat = artboardGrid(width, height, columns, s.gutter / 100, s.edgeToEdge);
            near(g.pitch, flat.pitch);
            const cells = new Set();
            for (const t of g.groups.flat()) {
              assert.ok([t.x, t.y, t.w, t.h].every(Number.isInteger));
              assert.ok(
                t.x >= 0 &&
                  t.y >= 0 &&
                  t.w > 0 &&
                  t.h > 0 &&
                  t.x + t.w <= g.cols &&
                  t.y + t.h <= g.rows,
              );
              for (let y = t.y; y < t.y + t.h; y++)
                for (let x = t.x; x < t.x + t.w; x++) {
                  const k = y * g.cols + x;
                  assert.ok(!cells.has(k));
                  cells.add(k);
                  const d = Math.min(x, y, g.cols - 1 - x, g.rows - 1 - y);
                  assert.equal(t.row, d < g.layers ? d : undefined);
                }
            }
            assert.equal(cells.size, g.cols * g.rows);
          }
});
test('a rosette is four linked corner tiles. Free gives each quarter a separate edit', () => {
  for (const columns of [3, 6, 9, 14])
    for (const rosetteCount of [1, 2, 3, 4]) {
      const s = design({
        inlay: 'rosette',
        ornamentLayout: 'medallion',
        columns,
        rosetteCount,
        singleCellShapes: true,
        requireSquareShapes: true,
        motifs: ['Plus'],
      });
      const g = gridPlan(s);
      const quarters = g.groups.filter((group) => group[0].role === 'rosette');
      assert.equal(quarters.length, rosetteCount ** 2);
      for (const group of quarters) {
        assert.equal(group.length, 4);
        for (const t of group) {
          near(t.w * rosetteCount * 2, g.field.w);
          const right = !!(t.turn % 2) !== !!t.flipX;
          const bottom = t.turn < 2 !== !!t.flipY;
          near(t.x + (right ? t.w : 0), group[0].x + t.w);
          near(t.y + (bottom ? t.h : 0), group[0].y + t.h);
        }
      }
      const linked = draw(s).tiles.filter((t) => t.role === 'rosette');
      assert.ok(linked.every((t) => t.motif === 'Arcs' && !t.shapeRequired));
      assert.equal(new Set(linked.map((t) => t.id)).size, rosetteCount ** 2);
      const free = draw({ ...s, symmetry: 'free' }).tiles;
      assert.equal(new Set(free.map((t) => t.id)).size, free.length);
    }
});
test('subtile gutters scale with the parent, edits round trip at multiple levels on a frame or flat field', () => {
  for (const mode of ['flat', 'ornament'])
    for (const n of [3, 5, 7, 9]) {
      const s = design({ mode, span: 1, gutter: 13, symmetry: 'free' });
      const { tiles: original } = draw(s);
      const first = original[0];
      const edits = { [first.id]: { border: 'Heart', division: n } };
      const { tiles } = draw({ ...s, tileEdits: edits });
      const children = tiles.filter((t) => t.depth === 1);
      assert.equal(children.length, 4 * (n - 1));
      const pitch = first.width / (n - 0.13);
      near(children[0].left, first.left);
      near(children[1].left - children[0].left, pitch);
      near(children[0].width, pitch * 0.87);
      near(tiles[0].left, first.left + pitch);
      near(tiles[0].width, first.width - 2 * pitch);
      edits[children[0].id] = { motif: 'Sun', border: 'Plus', division: 3 };
      const more = draw({ ...s, tileEdits: edits }).tiles;
      assert.equal(more.filter((t) => t.depth === 2).length, 8);
      assert.equal(more.find((t) => t.id === children[0].id).motif, 'Sun');
      assert.deepEqual(
        more.filter((t) => !t.depth && t.id !== first.id),
        original.slice(1),
      );
    }
});
test('changing one row does not move the field or reset its colors, even with bleed', () => {
  const s = design({ columns: 14, layers: 6, bleedMm: 3.175 });
  const field = (t) => !t.role;
  const a = draw(s);
  const patch = { ...s, bandTrim: [...s.bandTrim.slice(0, 5), 'Rings'] };
  const b = draw(patch);
  assert.deepEqual(a.tiles.filter(field), b.tiles.filter(field));
  assert.equal(b.tiles.length - a.tiles.length, 12 * 16);
  assert.equal(gridSettings(patch).layers, 6);
  const { w, h } = artboardSize(patch);
  for (const t of b.tiles)
    assert.ok(t.left >= 0 && t.top >= 0 && t.left + t.width <= w && t.top + t.height <= h);
});
test('grid variation respects pins, open centers and row capacity', () => {
  const s = design({
    pins: ['shape', 'output', 'inlay', 'columns', 'bands', 'rosetteCount'],
    inlay: 'rosette',
  });
  for (let seed = 1; seed <= 25; seed++) {
    const patch = variation(s, seed);
    for (const key of ['columns', 'bandTrim', 'divisions', 'bands', 'rosetteCount'])
      assert.ok(!(key in patch));
    const next = readSnapshot({ ...s, ...patch });
    assert.ok(next.layers <= gridSettings(next).maxRows);
    assert.ok(draw(next).tiles.length);
  }
  const small = design({ inlay: 'open', layers: 0, trim: { width: 1800, height: 200, ppi: 300 } });
  assert.ok(draw(small).tiles.length);
});
test('imports validate row and child data and preserve explicit pre-grid geometry', () => {
  const s = design();
  const prior = { ...s, bands: s.bands.slice(0, 5), bandTrim: s.bandTrim.slice(0, 5) };
  delete prior.gridBorders;
  delete prior.divisions;
  delete prior.rosetteCount;
  const old = readSnapshot(prior);
  assert.equal(old.gridBorders, false);
  assert.equal(printSVG(prior), printSVG(old));
  assert.notEqual(printSVG(old), draw({ ...old, ...gridUpgrade(old) }).svg);
  for (const patch of [
    { rosetteCount: 0 },
    { layers: 7 },
    { gridBorders: 'true' },
    { divisions: [1, 3, 5, 7, 9, 2] },
    { tileEdits: { 'o:123:110:10:12:12:12:12/5.2': { border: '<path/>' } } },
    { tileEdits: { '123:10:10:0:0:1:1': { division: 4 } } },
  ]) {
    assert.throws(() => design(patch));
  }
});
