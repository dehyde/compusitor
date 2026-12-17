import test from 'node:test';
import assert from 'node:assert/strict';
import { example } from '../print-study/materials.mjs';
import { readSnapshot, selectProduct } from '../compositions.mjs';
import { productArtwork, products, selectionFor } from '../products.mjs';
import { renderFlat } from '../flat.mjs';
import { variation } from '../variation.mjs';
import { outputPalette } from '../palette.mjs';

const selection = selectionFor(products.get('pro_31c16a7cd0334603a3'));
const postcard = readSnapshot(selectProduct(example(), selection));
const { colors, base } = outputPalette(postcard);
const close = (actual, expected) =>
  assert.ok(Math.abs(actual - expected) < 1e-7, actual + ' vs ' + expected);

test('Standard Postcard uses the complete 1842 × 1240 template without extra strips', () => {
  assert.equal(postcard.edgeToEdge, true);
  const { width, height, ppi, reason } = productArtwork(postcard);
  assert.deepEqual([width, height, ppi, reason], [1842, 1240, 300, '']);
  for (let columns = 3; columns <= 14; columns++) {
    for (const gutter of [0, 4, 20, 30]) {
      const tiles = [];
      const svg = renderFlat(
        { ...postcard, ...base, columns, gutter, span: 1, fillMode: 'none' },
        colors,
        tiles,
      );
      assert.doesNotMatch(svg, /NaN|Infinity/);
      assert.match(svg, /viewBox="0 0 1842 1240"/);
      const first = tiles.find((t) => t.id.endsWith(':0:0:8:8'));
      const frame = first.left;
      close(first.top, frame);
      if (!gutter) close(frame, 0);
      else assert.ok(frame > 0);
      close(Math.max(...tiles.map((t) => t.left + t.width)), width - frame);
      close(Math.max(...tiles.map((t) => t.top + t.height)), height - frame);
      const next = tiles.find((t) => t.id.endsWith(':8:0:8:8'));
      const down = tiles.find((t) => t.id.endsWith(':0:8:8:8'));
      close(next.left - first.left - first.width, frame);
      close(down.top - first.top - first.height, frame);
      const boxes = [
        ...svg.matchAll(
          /<svg x="[^"]+" y="[^"]+" width="([^"]+)" height="([^"]+)" viewBox="0 0 ([^ ]+) ([^"]+)"/g,
        ),
      ];
      assert.equal(boxes.length, tiles.length);
      for (const [, w, h, vw, vh] of boxes) close(w / vw, h / vh);
    }
  }
});

test('merged postcard tiles retain their frame and manual padding stays optional', () => {
  const svg = renderFlat({ ...postcard, ...base, columns: 7, gutter: 20, span: 4 }, colors);
  assert.match(svg, /<rect x="0" y="0" width="1842" height="1240"/);
  const withPadding = selectProduct(
    { ...example(), edgeToEdge: false, pins: ['edgeToEdge'] },
    selection,
  );
  assert.equal(withPadding.edgeToEdge, false);
  const padded = renderFlat({ ...withPadding, ...base, columns: 7, gutter: 20 }, colors);
  assert.match(padded, /<rect x="62" y="62" width="1718" height="1116"/);
  for (let i = 1; i <= 25; i++) {
    assert.equal({ ...postcard, ...variation(postcard, i) }.edgeToEdge, true);
  }
});

test('floating art and other notebook templates retain their own grid fit', () => {
  const floating = { ...postcard, ...base, shape: 'square', span: 1 };
  const tiles = [];
  renderFlat(floating, colors, tiles);
  assert.ok(tiles.every((t) => t.width === t.height));
  const item = [...products.values()].find(
    (item) =>
      item.category.endsWith('/Notebooks') &&
      item.id !== selection.id &&
      item.colors.length &&
      item.areas.length,
  );
  const other = selectProduct({ ...example(), edgeToEdge: false }, selectionFor(item));
  assert.equal(other.edgeToEdge, false);
});
