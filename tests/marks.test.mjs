import test from 'node:test';
import assert from 'node:assert/strict';
import { motifs, motifGroups, drawMotif, weightLevels, chevronLayout } from '../flat.mjs';
import { readSnapshot, snapshot } from '../compositions.mjs';
import { example } from '../print-study/materials.mjs';
import { shuffleGroup } from '../variation.mjs';

const symbols = ['Diamond', 'Plus', 'Smiley', 'Peace', 'Heart', 'Sun'];
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-8, a + ' != ' + b);

test('both motif pickers expose each generator choice exactly once', () => {
  assert.deepEqual(Object.values(motifGroups).flat().sort(), [...motifs].sort());
  for (const name of symbols) assert.ok(motifGroups.Shapes.includes(name));
  assert.ok(motifGroups.Bands.includes('Chevrons'));
});

test('symbols use five weights, stay upright and fit a square on the shorter side', () => {
  for (const name of symbols) {
    let previous = Infinity;
    for (const level of weightLevels) {
      const sample = drawMotif(name, 130, 130, '#112233', 0, level);
      const pen = Number(sample.match(/stroke-width="([^"]+)"/)[1]);
      assert.ok(pen > 0 && pen < previous);
      previous = pen;
      for (const [w, h] of [[390, 130], [23, 520], [120, 120], [110.4, 1082.4]]) {
        const art = drawMotif(name, w, h, '#112233', 3, level);
        assert.equal(art, sample.replace('translate(65 65) scale(10)',
          'translate(' + w / 2 + ' ' + h / 2 + ') scale(' + Math.min(w, h) / 13 + ')'));
        assert.doesNotMatch(art, /NaN|undefined|Infinity/);
      }
    }
  }
});

test('stacked chevrons have complete equal bands, 45 degree folds and identical margins', () => {
  for (const [width, height] of [[120,120], [192,96], [110.4,350.4], [1680,95.5]]) {
    let last = Infinity;
    for (const level of weightLevels) {
      const { rows, rise, inset, band } = chevronLayout(width, height, level);
      assert.ok(Number.isInteger(rows) && rows >= 2);
      assert.ok(band > 0 && band < last);
      last = band;
      close(2 * (inset + rise), Math.min(width, height));
      close(2 * inset + rise + (2 * rows - 1) * band, Math.max(width, height));
      const path = drawMotif('Chevrons', width, height, '#000000', 0, level);
      const folds = [...path.matchAll(/M([\d.]+) ([\d.]+)l([\d.]+) -([\d.]+) [^v]+v([\d.]+)/g)];
      assert.equal(folds.length, rows);
      for (const [i, fold] of folds.entries()) {
        close(+fold[1], inset);
        close(+fold[2], inset + rise + 2 * i * band);
        close(+fold[3], +fold[4]);
        close(+fold[5], band);
      }
    }
  }
});

test('all new motifs survive saving and their pins are honored by variations', () => {
  for (const name of [...symbols, 'Chevrons']) {
    const state = readSnapshot({ ...example(), motifs: [name], pins: ['motifs:' + name] });
    const restored = readSnapshot(JSON.parse(JSON.stringify(snapshot(state))));
    assert.deepEqual(restored.motifs, [name]);
    assert.ok(shuffleGroup(restored, 'motifs', 9485).motifs.includes(name));
  }
});
