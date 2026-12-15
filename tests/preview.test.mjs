import assert from 'node:assert/strict';
import test from 'node:test';
import { knitPanel, photoPlacement, photoViews } from '../mockup-layer.mjs';
import { getPhoto, orderedMockups, placementStudy } from '../product-preview.mjs';
import { catalogOptions, defaultTiers } from '../product-picker.mjs';
import { details, products, selectionFor } from '../products.mjs';
import { selectProduct } from '../compositions.mjs';
import { printSVG } from '../save-panel.mjs';
import { example } from '../print-study/materials.mjs';

const zip = products.get('pro_RqkX3NcxTcaflqbVdCaH7g');
const forArea = (area) => details(selectionFor(zip, { area, color: 'Black', size: 'M' }));
test('zip hoodie uses the chest, back and two separate sleeve poses at print aspect', () => {
  const sides = ['front', 'back_large', 'sleeve_left', 'sleeve_right'];
  const placements = sides.map((side) => photoPlacement(forArea(side)));
  assert.deepEqual(
    placements.map((p) => p.photo),
    [0, 1, 3, 2],
  );
  assert.equal(placements[0].width, 24.5);
  for (const [index, side] of sides.entries()) {
    const d = forArea(side);
    const { width, height } = placements[index];
    assert.ok(Math.abs(width / height - d.dimensions.width / d.dimensions.height) < 1e-6);
    const [view, detail] = photoViews(d, 'M');
    const art = printSVG(example());
    assert.equal(view.draw(art), detail.draw(art));
    assert.equal(view.draw(art).includes('mask="url(#hardware)"'), side === 'front');
  }
});
test('vest previews read the correct halves of each manufacturer stitch map', () => {
  const vest = [...products.values()].find((p) => p.slug === 'knitted-v-neck-vest');
  for (const size of vest.colors[0].sizes) {
    const d = details(selectionFor(vest, { size }));
    const views = photoViews(d, size);
    assert.deepEqual(
      views.map((v) => v.name),
      ['Front', 'Back'],
    );
    const [x, , w] = knitPanel(vest.slug, size, 0);
    const [bx, , bw] = knitPanel(vest.slug, size, 1);
    assert.ok(x + w < bx && bx + bw <= d.dimensions.width);
    for (const view of views)
      assert.ok(view.draw('<svg/>').includes(knitPanel(vest.slug, size, view.photo).join(' ')));
  }
  assert.deepEqual(knitPanel(vest.slug, 'L', 0), [132, 185, 422, 491]);
  assert.deepEqual(knitPanel(vest.slug, 'L', 1), [579, 197, 406, 479]);
});
test('prioritize active official region, collapse duplicates and omit unrelated variants', () => {
  const front = { url: 'a', region: 'front', color: 'Black', size: 'M' };
  const back = { url: 'b', region: 'back_large' };
  const other = { url: 'c', color: 'Navy' };
  const wrongSize = { url: 'd', size: 'XL' };
  const source = [back, other, front, wrongSize, front];
  assert.deepEqual(orderedMockups(source, forArea('front'), 'M'), [front, back]);
  assert.deepEqual(orderedMockups(source, forArea('back_large'), 'M'), [back, front]);
  assert.equal(source.length, 5);
});
test('every default Full print area has a product view even before upload', () => {
  for (const item of catalogOptions('', '', defaultTiers)) {
    for (const area of item.areas) {
      const selection = selectionFor(item, { area: area.key });
      const d = details(selection);
      const local = photoViews(d, selection.size);
      if (!local.length) {
        const state = selectProduct(example(), selection);
        const study = placementStudy(state, d);
        assert.ok(study, item.name + ' ' + area.key);
        assert.doesNotMatch(study, /NaN|undefined|Infinity/);
      } else {
        for (const view of local) {
          assert.ok(view.photo >= 0 && view.photo < 6);
          const drawing = view.draw('<svg width="1800" height="2000"></svg>');
          assert.match(drawing, /viewBox="0 0 120 160"/);
          assert.doesNotMatch(drawing, /NaN|undefined|Infinity/);
        }
      }
    }
  }
});

test('photo layers resolve the right camera for each available catalog color', async () => {
  const unique = new Set();
  for (const item of catalogOptions('', '', defaultTiers)) {
    for (const color of item.colors) {
      for (const area of item.areas) {
        const selection = selectionFor(item, { color: color.name, area: area.key });
        const d = details(selection);
        for (const view of photoViews(d, selection.size)) {
          const url = await getPhoto(d, view.photo);
          assert.ok(url, [item.slug, color.name, view.photo].join(' '));
          assert.equal(new URL(url).origin, 'https://imgproxy.fourthwall.dev');
          if (item === zip) unique.add(url);
        }
      }
    }
  }
  assert.equal(unique.size, zip.colors.length * 4);
});
