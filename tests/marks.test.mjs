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
  assert.ok(motifGroups.Bands.includes('Pills'));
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

test('stacked chevrons have complete bold bands, 45 degree folds and identical margins', () => {
  for (const [width, height] of [[120,120], [192,96], [110.4,350.4], [1680,95.5]]) {
    let last = Infinity;
    for (const level of weightLevels) {
      const { rows, rise, inset, band, gap } = chevronLayout(width, height, level);
      assert.ok(Number.isInteger(rows) && rows >= 2);
      assert.ok(band > 0 && band < last);
      last = band;
      close(band / gap, 1.5);
      close(2 * (inset + rise), Math.min(width, height));
      close(2 * inset + rise + rows * band + (rows - 1) * gap, Math.max(width, height));
      const path = drawMotif('Chevrons', width, height, '#000000', 0, level);
      const folds = [...path.matchAll(/M([\d.]+) ([\d.]+)l([\d.]+) -([\d.]+) [^v]+v([\d.]+)/g)];
      assert.equal(folds.length, rows);
      for (const [i, fold] of folds.entries()) {
        close(+fold[1], inset);
        close(+fold[2], inset + rise + i * (band + gap));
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

test('solid heart and diamond have no stroke dependency and the sun grows with weight', () => {
  for (const shape of ['Solid heart', 'Solid diamond']) {
    assert.equal(drawMotif(shape, 120, 98, '#161712', 0, 1), drawMotif(shape, 120, 98, '#161712', 0, 5));
    assert.match(drawMotif(shape, 120, 98, '#161712', 0, 1), /fill="#161712" stroke="none"/);
  }
  let prev = Infinity;
  for (const level of weightLevels) {
    const r = +drawMotif('Solid sun', 120, 120, '#161712', 0, level).match(/circle r="([^"]+)"/)[1];
    assert.ok(r < prev && r < 3.4);
    prev = r;
    const face = drawMotif('Smiley', 120, 120, '#161712', 0, level);
    assert.match(face, /fill-rule="evenodd" fill="#161712" stroke="none"/);
    assert.equal(face.split('Z').length - 1, 4);
  }
});

test('full chevrons fill the rectangle, and strip and field are explicitly trimmed for SVG', () => {
  for (const level of weightLevels) {
    for (const [w, h] of [[90, 90], [82.8, 682.8], [240, 120], [1560, 92]]) {
      const length = Math.max(w, h);
      const full = chevronLayout(w, h, level, 'Full chevrons');
      close(full.inset, 0);
      close(full.rise + full.rows * full.band + (full.rows - 1) * full.gap, length);
      for (const motif of ['Chevron strip', 'Chevron field']) {
        const layout = chevronLayout(w, h, level, motif);
        assert.equal(layout.folds, motif === 'Chevron strip' ? 1 : 3);
        assert.ok(layout.start < 0);
        const path = drawMotif(motif, w, h, 'black', 0, level);
        const cuts = [...path.matchAll(/M([^MZl]+L[^MZl]+)Z/g)];
        assert.ok(cuts.length >= 2);
        const ys = cuts.flatMap((m) => m[1].split('L').map(p => +p.split(' ')[1]));
        close(Math.min(...ys), 0);
        close(Math.max(...ys), length);
      }
    }
  }
});
