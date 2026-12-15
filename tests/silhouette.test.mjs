import test from 'node:test';
import assert from 'node:assert/strict';
import { shapeDefaults, shapeGrid, moveShape, contour, survivingTiles } from '../silhouette.mjs';
import { partition, tileSpanLimit } from '../flat.mjs';
import { example } from '../print-study/materials.mjs';
import { printSVG } from '../save-panel.mjs';
import { readSnapshot, selectProduct } from '../compositions.mjs';
import { products, selectionFor } from '../products.mjs';
import { variation } from '../variation.mjs';

const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-7, a + ' vs ' + b);

test('the footprint, frame and placement fit the short trim axis regardless of aspect or bleed', () => {
  for (const [w, h] of [
    [900, 900],
    [300, 2700],
    [3600, 4800],
    [1650, 750],
    [2700, 300],
  ]) {
    for (const placement of ['left', 'center', 'right', [0, 1], [0.42, 0.38]]) {
      for (const shapeSize of [12, 28, 72, 94])
        for (const solidFrame of [false, true]) {
          const s = {
            ...example(),
            shape: 'circle',
            shapeSize,
            placement,
            solidFrame,
            bleedMm: 3.175,
            gutter: 30,
          };
          const { left, top, side, pitch, x, y, rows } = shapeGrid(w, h, s);
          assert.equal(rows, s.columns);
          close(side, (Math.min(w, h) * shapeSize) / 100);
          assert.ok(left > 0 && top > 0 && left + side < w && top + side < h);
          const offset = pitch * 0.15 * (solidFrame ? 1 : -1);
          close(x, left + offset);
          close(y, top + offset);
          close(x + s.columns * pitch + offset, left + side);
          if (placement === 'center') {
            close(2 * left + side, w);
            close(2 * top + side, h);
          }
          if (placement === 'left') close(left, top);
          if (placement === 'right') close(w - left - side, top);
          const next = moveShape(s, { w, h }, 1e6, -1e6);
          const moved = shapeGrid(w, h, { ...s, placement: next });
          close(w - moved.left - side, Math.min(w, h) * 0.01);
          close(moved.top, Math.min(w, h) * 0.01);
        }
    }
  }
});

test('stepped and scattered silhouettes cover precisely the retained whole cells with disjoint fragments', () => {
  for (const shape of ['circle', 'square'])
    for (const edgeStyle of ['tiled', 'scatter'])
      for (const columns of [3, 4, 6, 9, 14])
        for (const flatSeed of [0, 22, 60518, 4294967295])
          for (const scatter of [0, 60, 100]) {
            const state = { ...example(), shape, columns, flatSeed, edgeStyle, scatter };
            const { cells, chips } = contour(state);
            assert.ok(cells.some(Boolean));
            const occupied = new Uint8Array(columns ** 2);
            const tiles = partition(columns, columns, columns, flatSeed);
            for (const t of tiles)
              for (const p of survivingTiles(t, columns, cells)) {
                assert.ok(
                  p.x >= t.x && p.y >= t.y && p.x + p.w <= t.x + t.w && p.y + p.h <= t.y + t.h,
                );
                for (let y = p.y; y < p.y + p.h; y++)
                  for (let x = p.x; x < p.x + p.w; x++) occupied[y * columns + x]++;
              }
            assert.deepEqual([...occupied], cells.map(Number));
            if (edgeStyle === 'tiled' || scatter === 0) assert.equal(chips.length, 0);
            else assert.ok(chips.length > 0);
            const taken = new Set();
            for (const chip of chips) {
              assert.ok(chip.w === chip.h && [0.25, 0.5].includes(chip.w));
              assert.ok(
                chip.x >= 0 &&
                  chip.y >= 0 &&
                  chip.x + chip.w <= columns &&
                  chip.y + chip.h <= columns,
              );
              const id = Math.floor(chip.y * 2) * 2 * columns + Math.floor(chip.x * 2);
              assert.ok(!taken.has(id));
              taken.add(id);
              assert.equal(cells[Math.floor(chip.y) * columns + Math.floor(chip.x)], false);
            }
          }
});

test('fragmentation thins the same shape deterministically and leaves the center intact', () => {
  const state = { ...example(), shape: 'circle', columns: 12, edgeStyle: 'scatter' };
  let before;
  for (let scatter = 0; scatter <= 100; scatter++) {
    const current = contour({ ...state, scatter });
    if (before) assert.ok(current.cells.every((on, i) => !on || before.cells[i]));
    assert.ok(current.cells[5 * 12 + 5]);
    before = current;
  }
  const design = contour(state);
  assert.ok(design.chips.length > 0);
  assert.notDeepEqual(design.cells, [...design.cells].reverse());
  assert.deepEqual(design, contour({ ...state, shapeSize: 23, placement: 'left', gutter: 25 }));
  assert.notDeepEqual(design, contour({ ...state, flatSeed: 1 }));
});

test('floating exports preserve dimensions, suppress bleed reflection, and keep clean clipping out of tiled motifs', () => {
  for (const shape of ['circle', 'square'])
    for (const edgeStyle of ['tiled', 'scatter', 'clean']) {
      const state = readSnapshot({
        ...example(),
        shape,
        edgeStyle,
        bleedMm: 3.175,
        edgeToEdge: true,
        placement: [0.68, 0.2],
        shapeSize: 28,
      });
      const svg = printSVG(state);
      assert.match(svg, /width="1475" height="1475" viewBox="-37.5 -37.5 1475 1475"/);
      assert.match(svg, /<rect x="-37.5" y="-37.5" width="1475" height="1475" fill="none"/);
      assert.doesNotMatch(svg, /<use |NaN|Infinity|undefined/);
      assert.equal(
        svg.includes('clip-path="url(#disc)"'),
        shape === 'circle' && edgeStyle === 'clean',
      );
      assert.equal(svg, printSVG({ ...state, edgeToEdge: false }));
      assert.equal(printSVG(readSnapshot(JSON.parse(JSON.stringify(state)))), svg);
    }
});

test('new settings are validated and legacy prints retain the entire grid', () => {
  const old = example();
  for (const key of Object.keys(shapeDefaults)) delete old[key];
  assert.equal(readSnapshot(old).shape, 'grid');
  assert.equal(printSVG(old), printSVG(readSnapshot(old)));
  for (const patch of [
    { shape: 'spiral' },
    { placement: 'unknown' },
    { placement: [0] },
    { placement: [0, null] },
    { placement: [NaN, 0] },
    { placement: [-1, 2] },
    { edgeStyle: 'unknown' },
    { scatter: 101 },
    { shapeSize: 0 },
  ])
    assert.throws(() => readSnapshot({ ...old, ...patch }));
});

test('pinned placement follows the product through area switches, randomization and saves', () => {
  const front = selectProduct(
    example(),
    selectionFor(products.get('pro_5a05131dbedf41a39b'), { area: 'front' }),
  );
  Object.assign(front, {
    shape: 'square',
    shapeSize: 28,
    placement: [0.77, 0.19],
    edgeStyle: 'scatter',
    scatter: 55,
    pins: ['shape', 'placement', 'shapeSize', 'edgeStyle', 'scatter', 'output'],
  });
  const back = selectProduct(front, { ...front.product, area: 'back' });
  assert.equal(back.shape, 'square');
  assert.deepEqual(back.placement, front.placement);
  assert.deepEqual(back.pins, front.pins);
  const reopened = readSnapshot(JSON.parse(JSON.stringify(back)));
  const restored = selectProduct(reopened, front.product);
  assert.deepEqual(restored.placement, front.placement);
  const seen = new Set();
  for (let i = 0; i < 60; i++) {
    const next = { ...restored, ...variation(restored, i) };
    for (const key of restored.pins) assert.deepEqual(next[key], restored[key]);
    assert.equal(tileSpanLimit(next), next.columns);
    const free = variation({ ...restored, pins: ['output'] }, i);
    seen.add(free.shape);
    assert.ok(free.span <= tileSpanLimit({ ...restored, ...free }));
  }
  assert.deepEqual(seen, new Set(['square', 'grid', 'circle']));
});
