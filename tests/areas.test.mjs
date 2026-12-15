import test from 'node:test';
import assert from 'node:assert/strict';
import { readSnapshot, selectProduct, snapshot } from '../compositions.mjs';
import { areaFormats, products, selectionFor, details, templateURL } from '../products.mjs';
import { example } from '../print-study/materials.mjs';
import { artboardSize } from '../artboard.mjs';
import { pngArchive } from '../png.mjs';

const cap = products.get('pro_YT1A19SGSt2ODfVZBqjKlA');
const sign = products.get('pro_AwrGFiB3RaSjm1UjhTYu_A');
const select = (state, item, options) => selectProduct(state, selectionFor(item, options));
const area = (state, key) => selectProduct(state, { ...state.product, area: key });

test('each placement retains a separate palette, seed and bleed when switching and reopening', () => {
  const front = select(example(), cap);
  const original = front.stops[0];
  front.stops[0] = '#567abc';
  front.bleedMm = 2;
  const back = area(front, 'embroidery_back');
  assert.equal(back.stops[0], original);
  assert.equal(back.bleedMm, 0);
  assert.equal(artboardSize(back).width, 600);
  back.flatSeed = 18;
  const restored = readSnapshot(JSON.parse(JSON.stringify(back)));
  assert.equal(restored.otherAreas.length, 2);
  assert.equal(snapshot(back).otherAreas, undefined);
  assert.deepEqual(area(restored, 'embroidery_front').stops, front.stops);
  assert.equal(area(restored, 'embroidery_front').bleedMm, 2);
  assert.equal(area(area(restored, 'embroidery_front'), 'embroidery_back').flatSeed, 18);
  const recolored = selectProduct(restored, { ...restored.product, color: 'Moss' });
  for (const entry of [recolored, ...recolored.otherAreas])
    assert.equal(entry.product.color, 'Moss');
  assert.equal(area(recolored, 'embroidery_front').bleedMm, 2);
  assert.equal(selectProduct(recolored, null).otherAreas.length, 0);
});

test('ratios come from the area for each available physical size, shared by both sides', () => {
  const selected = select(example(), sign);
  const { area: region, color } = details(selected.product);
  assert.deepEqual(
    areaFormats(region, color.sizes).map((x) => x.ratio),
    ['3∶4', '4∶3', '2∶3', '3∶2'],
  );
  selected.flatSeed = 551;
  const back = selectProduct(selected, { ...selected.product, area: 'back', size: '24 x 18' });
  assert.equal(back.otherAreas[0].flatSeed, 551);
  for (const surface of [back, ...back.otherAreas]) {
    assert.equal(surface.product.size, '24 x 18');
    assert.equal(artboardSize(surface).width, 7350);
    assert.equal(artboardSize(surface).height, 5550);
  }
  const unknown = areaFormats(null, ['XL', '12" x 16"']);
  assert.equal(unknown[0].ratio, null);
  assert.ok(unknown.every((entry) => entry.preview));
  assert.equal(unknown[1].ratio, '3∶4');
});

test('account projects reject mismatched variants, repeated areas and nested content', () => {
  const state = select(example(), cap);
  for (const mutate of [
    (a) => {
      a.product.area = state.product.area;
    },
    (a) => {
      a.product.color = 'Moss';
    },
    (a) => {
      a.otherAreas = [];
    },
    (a) => {
      a.stops[0] = 'bad color';
    },
    (a) => {
      a.product.id = sign.id;
    },
  ]) {
    const copy = structuredClone(state);
    mutate(copy.otherAreas[0]);
    assert.throws(() => readSnapshot(copy));
  }
});
test('the template link pins the exact slug and opts out of method substitution', () => {
  assert.equal(
    templateURL(cap),
    'https://products.fourthwall.com/comfort-colors-rope-cap-embroidery?recommendProductionMethod=false',
  );
  assert.equal(new Set([...products.values()].map(templateURL)).size, products.size);
});
test('multiple images are stored intact with one named ZIP entry per area', async () => {
  const entries = ['front', 'back', 'left'].map((name) => ({
    name: name + '.png',
    blob: new Blob([name]),
  }));
  const archive = await pngArchive(entries);
  assert.equal(archive.type, 'application/zip');
  const data = await archive.arrayBuffer();
  const view = new DataView(data);
  const text = (offset, length) => new TextDecoder().decode(new Uint8Array(data, offset, length));
  assert.equal(view.getUint32(data.byteLength - 22, true), 0x06054b50);
  assert.equal(view.getUint16(data.byteLength - 12, true), 3);
  let i = view.getUint32(data.byteLength - 6, true);
  for (const entry of entries) {
    assert.equal(view.getUint32(i, true), 0x02014b50);
    const offset = view.getUint32(i + 42, true);
    const length = view.getUint16(i + 28, true);
    assert.equal(view.getUint32(offset, true), 0x04034b50);
    assert.equal(text(i + 46, length), entry.name);
    assert.equal(
      text(offset + 30 + length, view.getUint32(offset + 18, true)),
      await entry.blob.text(),
    );
    i += 46 + length;
  }
});
