import test from 'node:test';
import assert from 'node:assert/strict';
import { readSnapshot, selectProduct } from '../compositions.mjs';
import { motifs, weightLevels } from '../flat.mjs';
import { products, selectionFor } from '../products.mjs';
import { example } from '../print-study/materials.mjs';
import { shuffleSetting } from '../variation.mjs';

const roll = (state, key, seed = 4323) => shuffleSetting(state, key, seed);
test('single sliders and curve points change independently and respect their pins', () => {
  const s = readSnapshot(example());
  for (const key of [
    'columns',
    'gutter',
    'span',
    'shapeSize',
    'scatter',
    'count',
    'shift',
    'coverage',
    'shape',
    'placement',
    'edgeStyle',
    'solidFrame',
    'edgeToEdge',
    'space',
    'colorMode',
    'frameIndex',
  ]) {
    const patch = roll(s, key);
    assert.deepEqual(Object.keys(patch), [key]);
    assert.notEqual(patch[key], s[key]);
    readSnapshot({ ...s, ...patch });
    assert.deepEqual(roll({ ...s, pins: [key] }, key), {});
  }
  for (let i = 0; i < 4; i++) {
    const patch = roll(s, 'stop:' + i);
    for (let j = 0; j < 4; j++) assert.equal(patch.stops[j] !== s.stops[j], i === j);
    assert.deepEqual(roll({ ...s, pins: ['palette'] }, 'stop:' + i), {});
  }
});
test('palette shuffle leaves the layout and pinned colors and coverage alone', () => {
  const s = readSnapshot({ ...example(), pins: ['stop:0', 'coverage', 'space'] });
  for (let seed = 1; seed <= 20; seed++) {
    const next = readSnapshot({ ...s, ...roll(s, 'palette', seed) });
    assert.equal(next.stops[0], s.stops[0]);
    assert.notDeepEqual(next.stops, s.stops);
    for (const key of [
      'coverage',
      'space',
      'flatSeed',
      'columns',
      'weights',
      'motifs',
      'frameIndex',
      'solidFrame',
      'gutter',
    ])
      assert.deepEqual(next[key], s[key]);
  }
});
test('individual and group shuffles preserve enabled and disabled pins and a nonempty selection', () => {
  for (const [group, items] of [
    ['weights', weightLevels],
    ['motifs', motifs],
  ]) {
    const key = (i) => group + ':' + items[i];
    const s = readSnapshot({ ...example(), [group]: items.slice(0, 2), pins: [key(0), key(2)] });
    for (const name of [group, key(1), key(3)]) {
      const next = readSnapshot({ ...s, ...roll(s, name) });
      assert.notDeepEqual(next[group], s[group]);
      assert.ok(next[group].includes(items[0]) && !next[group].includes(items[2]));
      assert.equal(next.flatSeed, s.flatSeed);
      assert.deepEqual(roll({ ...s, pins: [group] }, name), {});
    }
    assert.deepEqual(roll(s, key(0)), {});
    const only = { ...s, [group]: [items[0]], pins: items.slice(1).map((i) => group + ':' + i) };
    assert.deepEqual(roll(only, key(0)), {});
  }
});
test('a print area shuffle applies the corresponding dimensions while respecting product locks', () => {
  const p = products.get('pro_YT1A19SGSt2ODfVZBqjKlA');
  const s = selectProduct(readSnapshot({ ...example(), pins: [] }), selectionFor(p));
  const patch = roll(s, 'productArea');
  assert.notEqual(patch.product.area, s.product.area);
  assert.equal(patch.product.color, s.product.color);
  assert.equal(patch.product.size, s.product.size);
  readSnapshot(selectProduct(s, patch.product));
  assert.deepEqual(roll({ ...s, pins: ['output'] }, 'productArea'), {});
});
