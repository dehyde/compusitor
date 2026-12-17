import assert from 'node:assert/strict';
import test from 'node:test';
import {
  snapshot,
  readSnapshot,
  saveComposition,
  savedCompositions,
  removeComposition,
} from '../compositions.mjs';
import { renderFlat } from '../flat.mjs';
import { sampleColors, baseColors } from '../palette.mjs';

const makeState = () => ({
  mode: 'flat',
  flatSeed: 4294967295,
  seed: 827,
  angle: 0,
  columns: 7,
  span: 4,
  format: 'Square',
  gutter: 13,
  solidFrame: true,
  frameIndex: 3,
  motifs: ['Checker', 'Round waves', 'Spread arcs', 'Cropped waves'],
  weights: [1, 3, 5],
  roundWaveStyle: 'symmetric',
  ink: '#000000',
  paper: '#FFFFFF',
  space: 'rgb',
  colorMode: 'random',
  shift: -17,
  coverage: 45,
  count: 6,
  stops: ['#DB8745', '#C2106E', '#03BBA5', '#703CA5'],
  freeHandles: [null, { space: 'rgb', position: [2.4, -1, 0.2] }, null, null],
});
function artwork(settings) {
  const colors = sampleColors(settings);
  return renderFlat({ ...settings, ...baseColors({ ...settings, mode: 'flat' }, colors) }, colors);
}
function memory() {
  const entries = new Map();
  return { getItem: (key) => entries.get(key), setItem: (key, value) => entries.set(key, value) };
}

test('flat settings survive serialization including frame, free handles and seed-based ink', () => {
  const original = makeState();
  const settings = readSnapshot(JSON.parse(JSON.stringify(snapshot(original))));
  assert.equal(artwork(settings), artwork(original));
  assert.deepEqual(settings.freeHandles, original.freeHandles);
  assert.ok(!('seed' in settings || 'mode' in settings || 'angle' in settings));
});

test('named saves are independent snapshots, newest first, and individually removable', () => {
  const state = makeState();
  const store = memory();
  const first = saveComposition(store, '  Print A ', state);
  assert.equal(first.name, 'Print A');
  const before = artwork(first.settings);
  state.motifs.pop();
  state.freeHandles[1].position[0] = 0.7;
  state.frameIndex = 0;
  const second = saveComposition(store, 'Print A', state);
  const third = saveComposition(store, ' ', state);
  assert.equal(third.name, 'Memphis 4294967295');
  assert.deepEqual(savedCompositions(store), [third, second, first]);
  assert.equal(artwork(first.settings), before);
  assert.notEqual(artwork(second.settings), before);
  removeComposition(store, second.id);
  assert.deepEqual(savedCompositions(store), [third, first]);
});

test('invalid imported settings are rejected before they reach the artwork or gallery', () => {
  const state = makeState();
  const store = memory();
  const first = saveComposition(store, 'Original', state);
  for (const bad of [
    { motifs: [] },
    { weights: [] },
    { weights: [5, 5] },
    { weights: [0] },
    { weights: [6] },
    { weights: [1.5] },
    { weights: 'bold' },
    { motifs: ['Steps'] },
    { roundWaveStyle: 'unknown' },
    { motifs: ['Dots', 'Dots'] },
    { columns: 100000 },
    { format: 'constructor' },
    { frameIndex: 7 },
    { solidFrame: 'true' },
    { gutter: -4 },
    { ink: 'url(example)' },
    { shift: 1.25 },
    { flatSeed: 4294967296 },
    { freeHandles: [null, { space: 'lab', position: [Infinity, 0, 0] }, null, null] },
  ]) {
    assert.throws(() => saveComposition(store, 'Invalid', { ...state, ...bad }));
  }
  assert.deepEqual(savedCompositions(store), [first]);
  assert.throws(() => readSnapshot({ ...state, mode: 'cube' }), /Box Matrix/);
  const safe = readSnapshot({ ...state, html: 'ignored' });
  assert.deepEqual(safe, snapshot(state));
});

test('a failed storage write leaves previously saved results intact', () => {
  const store = memory();
  const first = saveComposition(store, 'Print A', makeState());
  store.setItem = () => {
    throw new Error('Storage full');
  };
  assert.throws(() => saveComposition(store, 'Print B', makeState()), /Storage full/);
  assert.deepEqual(savedCompositions(store), [first]);
});

test('gallery and SVG settings retain each generation of Round waves', () => {
  const state = { ...makeState(), motifs: ['Round waves'] };
  const before = snapshot(state);
  delete before.roundWaveStyle;
  const loaded = readSnapshot(before);
  assert.equal(loaded.roundWaveStyle, 'semicircles');
  assert.match(artwork(loaded), /stroke-linecap="round"/);
  const previous = readSnapshot({ ...state, roundWaveStyle: 'bands' });
  assert.equal(previous.roundWaveStyle, 'concentric');
  assert.match(artwork(previous), /stroke-width=/);
  assert.doesNotMatch(artwork(state), /stroke-width=/);
  assert.equal(artwork(readSnapshot(snapshot(previous))), artwork(previous));
  assert.equal(artwork(readSnapshot(snapshot(loaded))), artwork(loaded));
  assert.equal(artwork(readSnapshot(snapshot(state))), artwork(state));
});

test('selected weights change only the ink in each seeded tile and survive a gallery save', () => {
  const settings = { ...makeState(), motifs: ['Cropped waves'], span: 1, weights: [1, 5] };
  const mixed = artwork(settings);
  const store = memory();
  saveComposition(store, 'Two weights', settings);
  assert.equal(artwork(savedCompositions(store)[0].settings), mixed);
  const onlyFine = artwork({ ...settings, weights: [5] });
  const onlyHeavy = artwork({ ...settings, weights: [1] });
  const stripPaths = (svg) => svg.replace(/<path [^>]+>/g, '');
  assert.equal(stripPaths(mixed), stripPaths(onlyHeavy));
  assert.equal(stripPaths(mixed), stripPaths(onlyFine));
  const widths = (svg) =>
    new Set([...svg.matchAll(/<path d="[^"]*?v([.0-9]+)a/g)].map((m) => m[1]));
  assert.equal(widths(onlyFine).size, 1);
  assert.equal(widths(onlyHeavy).size, 1);
  assert.equal(widths(mixed).size, 2);
  assert.deepEqual(widths(mixed), new Set([...widths(onlyFine), ...widths(onlyHeavy)]));
});

test('prints without weight settings preserve the original ring thickness', () => {
  const state = { ...makeState(), span: 1, motifs: ['Rings'] };
  delete state.weights;
  const before = readSnapshot(state);
  assert.equal(before.weights, null);
  assert.equal(artwork(before), artwork({ ...before, weights: [3] }));
  assert.equal(artwork(readSnapshot(snapshot(before))), artwork(before));
});

test('legacy browser gallery recovers older prints without writing or discarding a damaged original', async () => {
  const { previousGallery } = await import('../compositions.mjs');
  const old = makeState();
  delete old.roundWaveStyle;
  delete old.weights;
  let reads = 0;
  const result = previousGallery({
    getItem(key) {
      assert.equal(key, 'compusitor-gallery-v1');
      reads++;
      return JSON.stringify([null, { name: 'Previous print', id: 'legacy', settings: old }]);
    },
  });
  assert.equal(reads, 1);
  assert.equal(result.entries[0].settings.roundWaveStyle, 'semicircles');
  assert.equal(result.entries[0].settings.weights, null);
  assert.equal(result.unavailable, 1);
});

test('legacy frame settings migrate with their pins and fresh designs pin the composition', () => {
  const s = makeState();
  assert.equal(readSnapshot(s).fillMode, 'frame');
  assert.ok(readSnapshot(s).pins.includes('shape'));
  assert.deepEqual(readSnapshot({ ...s, pins: [] }).pins, []);
  const plain = readSnapshot({ ...s, solidFrame: false, pins: ['solidFrame', 'frameIndex'] });
  assert.equal(plain.fillMode, 'none');
  assert.deepEqual(plain.pins, ['fillMode', 'frameIndex']);
  assert.throws(() => readSnapshot({ ...s, fillMode: 'unknown' }));
  assert.throws(() => readSnapshot({ ...s, frameIndex: -2 }));
});
