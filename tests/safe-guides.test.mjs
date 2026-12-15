import test from 'node:test';
import assert from 'node:assert/strict';
import { products, details, selectionFor, productPatch } from '../products.mjs';
import { safeGuide } from '../safe-guides.mjs';
import { contourDistances } from '../guide-overlay.mjs';
import { printSVG } from '../save-panel.mjs';
import { example } from '../print-study/materials.mjs';

const item = (slug) => [...products.values()].find((i) => i.slug === slug);
const guide = (product) => safeGuide(details(product), product.size);

test('every product, area and size resolves to a bounded guide or an explicit unknown', () => {
  let panels = 0,
    calendar = 0;
  for (const p of products.values()) {
    const uniqueSizes = new Map();
    for (const c of p.colors) for (const size of c.sizes) uniqueSizes.set(size, c.name);
    if (!uniqueSizes.size) uniqueSizes.set('', '');
    for (const [size, color] of uniqueSizes)
      for (const a of p.areas.length ? p.areas : [null]) {
        const selection = selectionFor(p, { size, color, area: a?.key });
        const g = guide(selection);
        const { dimensions } = details(selection);
        assert.ok(g.note && g.label);
        if (!dimensions) assert.equal(g.kind, 'unknown');
        if (g.kind === 'estimate') assert.ok(g.estimated);
        if (g.kind === 'panels') {
          panels++;
          const points = g.path.match(/\d+/g).map(Number);
          assert.ok(
            points.every((v, i) => v >= 0 && v < (i % 2 ? dimensions.height : dimensions.width)),
          );
        }
        if (g.kind === 'template') calendar++;
        if (g.bounds) {
          const [x, y, right, bottom] = g.bounds;
          assert.ok(
            x > 0 &&
              x < right &&
              right < dimensions.width &&
              y > 0 &&
              y < bottom &&
              bottom < dimensions.height,
            p.slug,
          );
        }
      }
  }
  assert.equal(panels, 88);
  assert.equal(calendar, 39);
  assert.equal(safeGuide(null), null);
});
test('cover and month artwork use separate measured areas and never export guides', () => {
  const wall = item('wall-calendar-2027-printed');
  const april = selectionFor(wall, { area: 'april', size: '11" x 17"' });
  const cover = selectionFor(wall, { area: 'cover', size: april.size });
  assert.deepEqual(guide(april).bounds, [297, 289, 3476, 2481]);
  assert.deepEqual(guide(cover).bounds, [296, 289, 3476, 5088]);
  assert.deepEqual(productPatch(april).trim, { width: 3772, height: 5250, ppi: 300 });
  const svg = printSVG({ ...example(), ...productPatch(april) });
  assert.doesNotMatch(svg, /safe-overlay|stroke-dasharray|show-safe/);
});
test('knit grids vary by size, and shaped products are not treated as rectangles', () => {
  const garment = item('knitted-unisex-hoodie');
  const small = selectionFor(garment, { size: 'S' }),
    large = selectionFor(garment, { size: 'XL' });
  assert.equal(productPatch(small).trim.width, 1300);
  assert.equal(productPatch(large).trim.width, 1400);
  assert.notEqual(guide(small).path, guide(large).path);
  assert.equal(guide(selectionFor(item('pet-feeding-mat-sublimation'))).kind, 'unknown');
  const cap = guide(selectionFor(item('comfort-colors-sunwashed-cap-dtfx')));
  assert.equal(cap.estimated, true);
  assert.deepEqual(cap.bounds, [37.5, 37.5, 1612.5, 712.5]);
});
test('die cuts are measured from transparency and holes, not the sheet rectangle', () => {
  const sticker = guide(selectionFor(item('die-cut-stickers-sticker')));
  assert.equal(sticker.kind, 'contour');
  assert.equal(sticker.distance, 37.5);
  assert.equal(sticker.estimated, false);
  const pixels = new Uint8Array(9 * 9 * 4).fill(255);
  pixels[(4 * 9 + 4) * 4 + 3] = 0;
  const d = contourDistances(pixels, 9, 9);
  assert.equal(d[5 * 11 + 5], 0);
  assert.equal(d[5 * 11 + 4], 1);
  assert.equal(d[3 * 11 + 5], 2);
  assert.equal(d[1 * 11 + 1], 1);
  assert.ok(Math.abs(d[6 * 11 + 6] - Math.SQRT2) < 1e-6);
});
