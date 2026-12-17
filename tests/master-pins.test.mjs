import test from 'node:test';
import assert from 'node:assert/strict';
import { example } from '../print-study/materials.mjs';
import { flatRanges, readSnapshot, selectProduct, syncAreaPins } from '../compositions.mjs';
import { masterPins, togglePin } from '../pins.mjs';
import { pinGroups, shuffleGroup, variation } from '../variation.mjs';
import { products, selectionFor } from '../products.mjs';
import { productLocks } from '../palette.mjs';

const pins = masterPins([
  ...Object.keys(flatRanges),
  'shape', 'placement', 'edgeStyle', 'flatSeed', 'fillMode', 'frameIndex', 'edgeToEdge',
  ...Object.keys(pinGroups), ...Object.values(pinGroups).flat(),
]);

test('master pins keep each group intact, including after unlocking and relocking a child', () => {
  const s = readSnapshot({ ...example(), pins });
  for (const [group, children] of Object.entries(pinGroups)) {
    assert.ok(s.pins.includes(group));
    assert.ok(children.every((key) => !s.pins.includes(key)));
    const [first, ...rest] = children;
    const partial = togglePin(s.pins, first);
    assert.ok(!partial.includes(group) && !partial.includes(first));
    assert.ok(rest.every((key) => partial.includes(key)));
    assert.deepEqual(new Set(togglePin(partial, first)), new Set(s.pins));
  }
  for (const group of ['motifs', 'weights', 'palette']) assert.deepEqual(shuffleGroup(s, group, 35), {});
  assert.deepEqual(Object.keys(variation(s, 123)), ['paletteSeed']);
  assert.equal(variation({ ...s, pins: togglePin(pins, 'flatSeed') }, 123).flatSeed, 123);
});

test('unlock all across print areas keeps the physical product locks and releases the layout', () => {
  const item = products.get('pro_YT1A19SGSt2ODfVZBqjKlA');
  const selected = selectionFor(item, { color: 'Moss' });
  const state = selectProduct({ ...example(), pins }, selected);
  syncAreaPins(state);
  assert.ok(state.otherAreas.length);
  for (const side of state.otherAreas) assert.deepEqual(side.pins, pins);
  state.pins = [];
  syncAreaPins(state);
  for (const side of [state, ...state.otherAreas]) {
    assert.deepEqual(side.pins, []);
    assert.ok(productLocks(side, 'productColor') && productLocks(side, 'stop:3'));
    assert.equal(variation(side, 314).flatSeed, 314);
  }
});
