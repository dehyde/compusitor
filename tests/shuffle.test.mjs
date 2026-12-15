import test from 'node:test';
import assert from 'node:assert/strict';
import { readSnapshot } from '../compositions.mjs';
import { motifs, weightLevels } from '../flat.mjs';
import { example } from '../print-study/materials.mjs';
import { shuffleGroup } from '../variation.mjs';

const roll = (state, key, seed = 4323) => shuffleGroup(state, key, seed);
test('shuffle is only available for the three unpinned groups', () => {
  const s = readSnapshot(example());
  for (const key of [
    'columns',
    'gutter',
    'fillMode',
    'productArea',
    'stop:1',
    'motifs:Dots',
    'weights:1',
  ])
    assert.deepEqual(roll(s, key), {});
  for (const group of ['palette', 'weights', 'motifs'])
    assert.deepEqual(roll({ ...s, pins: [group] }, group), {});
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
      'fillMode',
      'gutter',
    ])
      assert.deepEqual(next[key], s[key]);
  }
});
test('group shuffles preserve enabled and disabled pins and a nonempty selection', () => {
  for (const [group, items] of [
    ['weights', weightLevels],
    ['motifs', motifs],
  ]) {
    const key = (i) => group + ':' + items[i];
    const s = readSnapshot({ ...example(), [group]: items.slice(0, 2), pins: [key(0), key(2)] });
    for (let seed = 1; seed <= 60; seed++) {
      const patch = roll(s, group, seed);
      const next = readSnapshot({ ...s, ...patch });
      assert.notDeepEqual(next[group], s[group]);
      assert.ok(next[group].includes(items[0]) && !next[group].includes(items[2]));
      assert.equal(next.flatSeed, s.flatSeed);
      assert.deepEqual(next.stops, s.stops);
      const other = group === 'weights' ? 'motifs' : 'weights';
      assert.deepEqual(next[other], s[other]);
    }
    const only = { ...s, [group]: [items[0]], pins: items.slice(1).map((i) => group + ':' + i) };
    assert.deepEqual(roll(only, group)[group], only[group]);
  }
});
