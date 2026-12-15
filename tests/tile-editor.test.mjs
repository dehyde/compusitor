import test from 'node:test';
import assert from 'node:assert/strict';
import { readSnapshot, selectProduct, snapshot } from '../compositions.mjs';
import { renderFlat, motifs } from '../flat.mjs';
import { outputPalette } from '../palette.mjs';
import { products, selectionFor } from '../products.mjs';
import { printSVG } from '../save-panel.mjs';
import { example } from '../print-study/materials.mjs';

function render(state) {
  const { base, colors } = outputPalette(state);
  const tiles = [];
  const svg = renderFlat({ ...state, ...base }, colors, tiles);
  return { svg, tiles, colors };
}
const pieces = (svg) => svg.match(/<svg x="[^"]+"[\s\S]*?<\/svg>/g);

test('editing a single tile leaves the seeded sequence and other tiles unchanged', () => {
  const state = example();
  const before = render(state);
  const chosen = before.tiles[1];
  const edit = { motif: 'Grid', level: 1, foreground: 2, background: 3 };
  state.tileEdits[chosen.id] = edit;
  const after = render(state);
  assert.equal(after.tiles.length, before.tiles.length);
  const original = pieces(before.svg),
    edited = pieces(after.svg);
  for (const [i, tile] of after.tiles.entries()) {
    if (i === 1) {
      assert.deepEqual(tile, { ...chosen, ...edit, edited: true });
      assert.notEqual(edited[i], original[i]);
      assert.ok(edited[i].includes(after.colors[1]) && edited[i].includes(after.colors[2]));
    } else {
      assert.deepEqual(tile, before.tiles[i]);
      assert.equal(edited[i], original[i]);
    }
  }
  assert.equal(printSVG(readSnapshot(JSON.parse(JSON.stringify(snapshot(state))))), after.svg);
  assert.doesNotMatch(after.svg, /tile-map|data-tile|aria-pressed/);
  delete state.tileEdits[chosen.id];
  assert.equal(render(state).svg, before.svg);
});

test('solid tiles follow their palette slot, including when the curve shrinks or changes', () => {
  const state = { ...example(), fillMode: 'none' };
  const tile = render(state).tiles[0];
  state.tileEdits[tile.id] = { solid: true, background: 5 };
  for (const count of [5, 2, 8]) {
    const current = { ...state, count, shift: count * 7, gutter: count, bleedMm: 3 };
    const { tiles, colors, svg } = render(current);
    assert.equal(tiles[0].solid, true);
    assert.equal(tiles[0].id, tile.id);
    assert.ok(
      svg.includes(
        `<rect x="${tiles[0].left}" y="${tiles[0].top}" width="${tiles[0].width}" height="${tiles[0].height}" fill="${colors[Math.min(5, count) - 1]}"/>`,
      ),
    );
    assert.doesNotMatch(svg, /undefined|NaN/);
  }
  for (const patch of [{ flatSeed: 2026 }, { columns: 7 }]) {
    assert.equal(printSVG({ ...state, ...patch }), printSVG({ ...state, ...patch, tileEdits: {} }));
  }
});

test('scattered fragments and split tiles can be edited independently and follow placement', () => {
  const state = {
    ...example(),
    shape: 'circle',
    edgeStyle: 'scatter',
    scatter: 95,
    columns: 12,
    span: 4,
  };
  const { tiles } = render(state);
  assert.equal(new Set(tiles.map((t) => t.id)).size, tiles.length);
  const fragment = tiles.find((t) => t.solid);
  const pattern = tiles.find((t) => !t.solid);
  state.tileEdits[fragment.id] = { solid: false, level: 5, foreground: 2, background: 0 };
  state.tileEdits[pattern.id] = { solid: true, background: 3 };
  state.placement = [0.46, 0.52];
  for (const motif of motifs) {
    state.tileEdits[fragment.id].motif = motif;
    const next = render(readSnapshot(state));
    assert.doesNotMatch(next.svg, /undefined|NaN|Infinity/);
    assert.equal(next.tiles.filter((t) => t.edited).length, 2);
    assert.equal(next.tiles.find((t) => t.id === fragment.id).solid, false);
    assert.equal(next.tiles.find((t) => t.id === pattern.id).solid, true);
  }
});

test('product surfaces still knock out, and edits belong to the active print area', () => {
  const cap = products.get('pro_YT1A19SGSt2ODfVZBqjKlA');
  const front = selectProduct(example(), selectionFor(cap, { color: 'Moss' }));
  const first = render(front).tiles[0];
  front.tileEdits[first.id] = { solid: true, background: -1 };
  const { svg } = render(front);
  assert.match(svg, /id="substrate"/);
  assert.ok(
    svg.includes(
      `<rect x="${first.left}" y="${first.top}" width="${first.width}" height="${first.height}" fill="none"/>`,
    ),
  );
  const back = selectProduct(front, { ...front.product, area: 'embroidery_back' });
  assert.deepEqual(back.tileEdits, {});
  const restored = selectProduct(readSnapshot(JSON.parse(JSON.stringify(back))), front.product);
  assert.equal(printSVG(restored), svg);
  assert.deepEqual(restored.tileEdits, front.tileEdits);
});

test('legacy settings restore and imported style overrides cannot inject markup or free colors', () => {
  const old = example();
  delete old.tileEdits;
  assert.deepEqual(readSnapshot(old).tileEdits, {});
  const { id } = render(old).tiles[0];
  for (const value of [
    null,
    [],
    'x',
    { other: 1 },
    { solid: 'false' },
    { motif: ['Rings'] },
    { level: 6 },
    { level: 1.5 },
    { background: 13 },
    { foreground: '#123456' },
    { motif: '<script>' },
  ]) {
    assert.throws(() => readSnapshot({ ...old, tileEdits: { [id]: value } }));
  }
  for (const value of [null, [], { invalid: { level: 1 } }])
    assert.throws(() => readSnapshot({ ...old, tileEdits: value }));
});
