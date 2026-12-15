import test from 'node:test';
import assert from 'node:assert/strict';
import { outputPalette } from '../palette.mjs';
import { variation } from '../variation.mjs';
import { readSnapshot, selectProduct, snapshot, syncAreaPins } from '../compositions.mjs';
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

test('a pinned palette follows the whole product, including edits and random neutrals', () => {
  const front = select(example(), cap);
  front.otherAreas[0].flatSeed = 11;
  front.otherAreas[0].frameIndex = 5;
  Object.assign(front, {
    pins: ['output', 'palette', 'gutter'],
    gutter: 9,
    colorMode: 'random',
    coverage: 27,
    shift: -37,
    count: 3,
    space: 'lab',
    stops: ['#804050', '#158056', '#189321', '#446653'],
    freeHandles: [null, { space: 'lab', position: [1.5, 0.1, -1.2] }, null, null],
  });
  const key = front.otherAreas[0].product.area;
  const back = area(front, key);
  assert.equal(back.flatSeed, 11);
  assert.equal(back.frameIndex, 3);
  assert.equal(back.coverage, 27);
  assert.deepEqual(outputPalette(back), outputPalette(front));
  assert.deepEqual(back.pins, front.pins);
  back.stops[0] = '#CD7E88';
  back.freeHandles[1].position[0] = 1.87;
  back.coverage = 61;
  back.gutter = 11;
  assert.equal(front.freeHandles[1].position[0], 1.5);
  const next = readSnapshot(area(back, front.product.area));
  for (const side of [next, ...next.otherAreas]) {
    assert.deepEqual(side.stops, back.stops);
    assert.equal(side.gutter, 11);
    assert.equal(side.coverage, 61);
    assert.equal(variation(side, 71).coverage ?? side.coverage, 61);
    assert.deepEqual(outputPalette({ ...side, ...variation(side, 71) }), outputPalette(back));
  }
  next.pins = ['output'];
  const unlocked = area(next, key);
  assert.deepEqual(unlocked.pins, ['output']);
  assert.notDeepEqual(variation(unlocked, 81).stops, next.stops);
  unlocked.stops[0] = '#AAAAAA';
  assert.equal(area(unlocked, next.product.area).stops[0], '#CD7E88');
});

test('point, motif and weight pins copy only their selected members, including off states', () => {
  const s = select(example(), sign);
  s.pins = ['output', 'stop:1', 'motifs:Arcs', 'motifs:Waves', 'weights:1', 'weights:2'];
  s.weights = [1, 4];
  s.stops[1] = '#6789AC';
  s.freeHandles[1] = { space: 'rgb', position: [1.4, 0, 0.1] };
  Object.assign(s.otherAreas[0], { weights: [2, 5], motifs: ['Waves', 'Dots'] });
  s.otherAreas[0].stops[0] = '#ABAFAB';
  const back = area(s, 'back');
  assert.deepEqual(back.weights, [1, 5]);
  assert.deepEqual(new Set(back.motifs), new Set(['Arcs', 'Dots']));
  assert.deepEqual(back.freeHandles[1], s.freeHandles[1]);
  assert.equal(back.stops[1], s.stops[1]);
  assert.equal(back.stops[0], '#ABAFAB');
  s.otherAreas[0].weights = [2];
  s.otherAreas[0].motifs = ['Waves'];
  s.pins = ['weights:2', 'motifs:Waves'];
  const clean = readSnapshot(area(s, 'back'));
  assert.ok(!clean.weights.includes(2));
  assert.ok(!clean.motifs.includes('Waves'));
});

test('shared curve uses each area’s own production profile and template', () => {
  const item = [...products.values()].find(
    (p) =>
      p.areas.some((a) => a.method === 'EMBROIDERY') && p.areas.some((a) => a.method === 'DTG'),
  );
  const front = select(example(), item, { area: item.areas.find((a) => a.method === 'DTG').key });
  front.pins = ['palette', 'output', 'columns'];
  front.columns = 11;
  front.stops[0] = '#457689';
  front.bleedMm = 2;
  const stitched = readSnapshot(area(front, item.areas.find((a) => a.method === 'EMBROIDERY').key));
  assert.equal(stitched.colorTarget, 'thread');
  assert.equal(stitched.columns, 11);
  assert.deepEqual(stitched.stops, front.stops);
  assert.equal(stitched.bleedMm, 0);
  assert.equal(area(stitched, front.product.area).colorTarget, 'print');
});

test('live edits reach inactive artwork before switching or saving without disturbing unpinned controls', () => {
  const s = select(example(), cap);
  const other = s.otherAreas[0];
  other.flatSeed = 55;
  other.motifs = ['Dots', 'Arcs', 'Stripes'];
  other.weights = [1, 3];
  s.pins = ['output', 'motifs:Arcs', 'weights', 'shape', 'placement', 'edgeStyle', 'count'];
  s.shape = 'square';
  s.placement = [0.2, 0.23];
  s.count = 4;
  syncAreaPins(s);
  assert.equal(other.flatSeed, 55);
  assert.deepEqual(other.motifs, ['Dots', 'Arcs', 'Stripes']);
  assert.deepEqual(other.weights, s.weights);
  assert.equal(other.shape, 'square');
  assert.deepEqual(other.placement, s.placement);
  assert.equal(other.count, 4);
  s.placement[0] = 0.7;
  assert.equal(other.placement[0], 0.2);
  s.pins = ['output', 'placement', 'motifs'];
  s.count = 3;
  syncAreaPins(s);
  const saved = readSnapshot(s);
  for (const side of saved.otherAreas) {
    assert.deepEqual(side.pins, s.pins);
    assert.deepEqual(side.motifs, s.motifs);
    assert.equal(side.placement[0], 0.7);
    assert.equal(side.count, 4);
  }
});
