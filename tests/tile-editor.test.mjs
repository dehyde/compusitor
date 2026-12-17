import test from 'node:test';
import assert from 'node:assert/strict';
import { readSnapshot, selectProduct, snapshot, syncAreaPins } from '../compositions.mjs';
import { renderFlat, motifs, motifGroups } from '../flat.mjs';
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

test('square-only shapes keep all square sizes without reshuffling other tiles', () => {
  const state = { ...example(), columns: 12, span: 5, flatSeed: 70, motifs: ['Heart', 'Pills'] };
  const before = render(state);
  const limited = render({ ...state, singleCellShapes: true });
  for (const n of [1, 2, 3, 4])
    assert.ok(limited.tiles.some((t) => t.id.endsWith(`:${8 * n}:${8 * n}`) && t.shapesAllowed));
  assert.ok(limited.tiles.some((t) => t.motif === 'Heart'));
  assert.ok(limited.tiles.some((t) => t.width !== t.height && t.motif === 'Pills'));
  for (const [i, tile] of limited.tiles.entries()) {
    const square = tile.width === tile.height;
    const original = before.tiles[i];
    assert.deepEqual(tile, {
      ...original,
      shapesAllowed: square,
      motif: square ? original.motif : 'Pills',
    });
  }
  assert.equal(render({ ...state, singleCellShapes: false }).svg, before.svg);
});

test('chevrons and 1:1 waves follow square rules at every span, corner arcs stay eligible elsewhere', () => {
  for (const shape of ['Chevrons', '1:1 waves']) {
    const state = {
      ...example(), columns: 12, span: 5, flatSeed: 70,
      singleCellShapes: true, requireSquareShapes: true,
      motifs: [shape, 'Arcs'], motifBalance: [75, 0, 0, 25],
    };
    const { tiles } = render(state);
    assert.ok(tiles.some((t) => t.id.endsWith(':32:32')));
    assert.ok(tiles.some((t) => t.width !== t.height));
    for (const t of tiles) assert.equal(t.motif, t.width === t.height ? shape : 'Arcs');
  }
});

test('a shape-only mix fills merged squares and leaves only non-square tiles solid', () => {
  const state = {
    ...example(),
    columns: 12,
    span: 5,
    flatSeed: 70,
    singleCellShapes: true,
    motifs: motifGroups.Shapes,
  };
  const { tiles, svg } = render(state);
  for (const t of tiles) assert.equal(t.solid, t.width !== t.height);
  assert.doesNotMatch(svg, /null|undefined|NaN/);
  const merged = tiles.find((t) => t.solid);
  state.tileEdits[merged.id] = { motif: 'Pills' };
  const edited = render(state).tiles.find((t) => t.id === merged.id);
  assert.equal(edited.solid, false);
  assert.equal(edited.motif, 'Pills');
});

test('requiring shapes on squares works independently of restricting them to squares', () => {
  const state = { ...example(), columns: 12, span: 5, flatSeed: 70, motifs: ['Heart', 'Pills'] };
  const original = render(state);
  const forced = render({ ...state, requireSquareShapes: true });
  const both = render({ ...state, requireSquareShapes: true, singleCellShapes: true });
  assert.ok(original.tiles.some((t) => t.width === t.height && t.motif === 'Pills'));
  assert.ok(original.tiles.some((t) => t.width !== t.height && t.motif === 'Heart'));
  for (const [i, t] of original.tiles.entries()) {
    const square = t.width === t.height;
    assert.equal(forced.tiles[i].shapeRequired, square);
    if (square) assert.equal(forced.tiles[i].motif, 'Heart');
    else assert.deepEqual(forced.tiles[i], t);
    assert.equal(both.tiles[i].motif, square ? 'Heart' : 'Pills');
  }
  const noShapes = { ...state, motifs: ['Pills', 'Grid'] };
  assert.deepEqual(render({ ...noShapes, requireSquareShapes: true }), render(noShapes));
});

test('required shapes cover square scatter fragments and temporarily override incompatible edits', () => {
  const state = {
    ...example(),
    shape: 'circle',
    edgeStyle: 'scatter',
    columns: 12,
    scatter: 95,
    motifs: ['Smiley', 'Plus', 'Pills'],
    pins: ['motifs'],
  };
  const square = render(state).tiles.find((t) => t.width === t.height && !t.solid);
  state.tileEdits[square.id] = { motif: 'Grid', solid: true };
  const before = render(state);
  const saved = readSnapshot(
    JSON.parse(JSON.stringify(snapshot({ ...state, requireSquareShapes: true }))),
  );
  const after = render(saved);
  for (const [i, t] of after.tiles.entries()) {
    if (t.width !== t.height) assert.deepEqual(t, before.tiles[i]);
    else {
      assert.equal(t.solid, false);
      assert.ok(['Smiley', 'Plus'].includes(t.motif));
    }
  }
  assert.equal(printSVG(saved), after.svg);
  assert.equal(render({ ...saved, requireSquareShapes: false }).svg, before.svg);
  const other = readSnapshot(example());
  assert.equal(other.requireSquareShapes, false);
  syncAreaPins(saved, [other]);
  assert.equal(other.requireSquareShapes, true);
  assert.throws(() => readSnapshot({ ...saved, requireSquareShapes: 'true' }));
});

test('the rule applies after splitting, preserves overrides and round-trips through saved prints', () => {
  const state = {
    ...example(),
    shape: 'circle',
    edgeStyle: 'scatter',
    columns: 12,
    scatter: 95,
    motifs: ['Checker'],
    pins: ['motifs'],
  };
  const { tiles } = render(state);
  assert.ok(tiles.some((t) => t.solid && t.width === t.height));
  for (const t of tiles) state.tileEdits[t.id] = { motif: 'Plus', solid: false };
  const before = render(state);
  const saved = readSnapshot(
    JSON.parse(JSON.stringify(snapshot({ ...state, singleCellShapes: true }))),
  );
  const after = render(saved);
  for (const t of after.tiles) {
    assert.equal(t.motif === 'Plus', t.width === t.height);
    assert.equal(t.solid, false);
  }
  assert.equal(printSVG(saved), after.svg);
  assert.equal(render({ ...saved, singleCellShapes: false }).svg, before.svg);
  const other = readSnapshot(example());
  assert.equal(other.singleCellShapes, false);
  syncAreaPins(saved, [other]);
  assert.equal(other.singleCellShapes, true);
  assert.throws(() => readSnapshot({ ...saved, singleCellShapes: 'false' }));
});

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
