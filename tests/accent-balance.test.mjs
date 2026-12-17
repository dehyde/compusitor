import test from 'node:test';
import assert from 'node:assert/strict';
import { example } from '../print-study/materials.mjs';
import { chooseAccent, contrastModes } from '../accent.mjs';
import { balanceStops } from '../motif-balance.mjs';
import { readSnapshot, syncAreaPins } from '../compositions.mjs';
import { renderFlat, motifGroups } from '../flat.mjs';
import { outputPalette } from '../palette.mjs';
import { variation, shuffleGroup } from '../variation.mjs';

const original = readSnapshot(example());
const square = { ...original, columns: 10, span: 1, motifs: ['Rings', 'Pills', 'Stripes', 'Arcs'] };
function tiles(state) {
  const map = [];
  const { base, colors } = outputPalette(state);
  renderFlat({ ...state, ...base }, colors, map);
  return map;
}

test('a single distant sample stands out even with repeated material colors', () => {
  const base = { ink: '#000000', paper: '#FFFFFF' };
  assert.equal(chooseAccent(['#004282', '#004282', '#FF9944', '#135496'], base, 'hue').slot, 3);
  assert.equal(chooseAccent(['#232323', '#232323'], base), null);
  assert.equal(chooseAccent(['#000000', '#FFFFFF'], base), null);
});
test('seeded variation prefers one distinct color across the available contrast axes', () => {
  for (const contrastMode of contrastModes) {
    const state = { ...original, contrastMode };
    let strong = 0;
    for (let i = 1; i <= 30; i++) {
      const roll = variation(state, i);
      assert.equal(roll.accentContrast, true);
      const { colors, base } = outputPalette({ ...state, ...roll });
      if (chooseAccent(colors, base, contrastMode)?.score >= 1) strong++;
    }
    assert.ok(strong >= (contrastMode === 'auto' ? 27 : 17), contrastMode + ' ' + strong);
    assert.deepEqual(variation(state, 1), variation(state, 1));
  }
});
test('accent rollout preserves old art, geometry, disabled settings and pins', () => {
  assert.equal(original.accentContrast, null);
  assert.deepEqual(tiles(original), tiles({ ...original, accentContrast: false }));
  const disabled = { ...original, accentContrast: false };
  const off = variation(disabled, 42);
  assert.equal({ ...disabled, ...off }.accentContrast, false);
  const on = variation(original, 42);
  for (const key of ['columns', 'gutter', 'span', 'flatSeed', 'motifs', 'weights'])
    assert.deepEqual(on[key], off[key]);
  const pinned = { ...original, pins: ['palette', 'output', 'shape'] };
  assert.deepEqual(shuffleGroup(pinned, 'palette', 50), {});
  assert.equal(variation(pinned, 50).stops, undefined);
  const edits = shuffleGroup({ ...original, pins: ['stop:0', 'count'] }, 'palette', 50);
  assert.equal(edits.stops[0], original.stops[0]);
  assert.equal(edits.count, undefined);
  assert.equal(edits.accentContrast, true);
});
test('the chosen accent appears on small prints with nonzero coverage', () => {
  const { base, colors } = outputPalette(square);
  const { slot } = chooseAccent(colors, base);
  const usesAccent = (t) => t.background === slot || t.foreground === slot;
  const state = { ...square, accentContrast: true, coverage: 1 };
  assert.equal(tiles(state).filter(usesAccent).length, 1);
  assert.equal(tiles({ ...state, coverage: 0 }).filter(usesAccent).length, 0);
});
test('balance chooses proportions by tile count without changing geometry or weight', () => {
  const state = { ...square, motifBalance: [20, 30, 40, 10] };
  const map = tiles(state);
  const counts = Object.values(motifGroups).map(
    (group) => map.filter((t) => group.includes(t.motif)).length,
  );
  assert.deepEqual(counts, [20, 30, 40, 10]);
  const layout = ({ id, level }) => [id, level];
  assert.deepEqual(map.map(layout), tiles(square).map(layout));
  const allBands = tiles({ ...state, motifBalance: [0, 100, 0, 0] });
  assert.ok(allBands.every((t) => t.motif === 'Pills'));
  const allCorner = tiles({ ...state, motifBalance: [0, 0, 0, 100] });
  assert.ok(allCorner.every((t) => t.motif === 'Arcs'));
  const mixed = tiles({ ...state, span: 4, singleCellShapes: true, requireSquareShapes: true });
  assert.ok(mixed.every((t) => (t.width === t.height) === (t.motif === 'Rings')));
});
test('missing groups redistribute balance, even when all weight was on the missing one', () => {
  const data = { ...square, motifs: ['Rings', 'Dots'], motifBalance: [40, 50, 10, 0] };
  assert.deepEqual(balanceStops(data), { active: [0, 2], shares: [80, 0, 20, 0] });
  assert.deepEqual(balanceStops({ ...data, motifBalance: [0, 100, 0, 0] }).shares, [50, 0, 50, 0]);
  assert.deepEqual(balanceStops({ ...data, motifBalance: [5, 60, 35, 0] }).shares, [13, 0, 87, 0]);
  assert.ok(
    tiles({ ...data, motifBalance: [0, 100, 0, 0] }).every((t) => data.motifs.includes(t.motif)),
  );
});
test('old balances retain seeded group choices and report the four new shares', () => {
  const legacy = readSnapshot({
    ...square,
    motifs: ['Rings', 'Stripes', 'Chevrons', '1:1 waves', 'Pills', 'Arcs', 'Dots'],
    motifBalance: [20, 40, 40],
  });
  const map = tiles(legacy);
  assert.equal(map.filter((t) => t.motif === 'Rings').length, 20);
  assert.equal(map.filter((t) => ['Arcs', 'Dots'].includes(t.motif)).length, 40);
  assert.deepEqual(balanceStops(legacy), { active: [0, 1, 2, 3], shares: [40, 10, 30, 20] });
  assert.deepEqual(balanceStops({ ...legacy, motifs: ['Arcs'] }).shares, [0, 0, 0, 100]);
});
test('saved balance and accent mode validate and follow group pins across areas', () => {
  const data = readSnapshot({
    ...square,
    accentContrast: true,
    contrastMode: 'a',
    motifBalance: [40, 30, 10, 20],
    pins: ['motifs', 'palette'],
  });
  const copy = structuredClone(original);
  syncAreaPins(data, [copy]);
  assert.deepEqual(copy.motifBalance, data.motifBalance);
  assert.equal(copy.accentContrast, true);
  assert.equal(copy.contrastMode, 'a');
  assert.throws(() => readSnapshot({ ...data, contrastMode: 'invalid' }));
  for (const motifBalance of [
    [0, 0, 0],
    [-10, 10, 100],
    [50, 50],
    [20, 20, 20, 20, 20],
    [40, 30, 10, 21],
    ['10', 10, 80],
  ])
    assert.throws(() => readSnapshot({ ...data, motifBalance }));
});
