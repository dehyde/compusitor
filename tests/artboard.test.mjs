import assert from 'node:assert/strict';
import test from 'node:test';
import { artboardSize, presets, trimPatch } from '../artboard.mjs';
import { example, artwork } from '../print-study/materials.mjs';
import { readSnapshot, snapshot } from '../compositions.mjs';
import { renderFlat } from '../flat.mjs';
import { outputPalette } from '../palette.mjs';

test('preset sizes and pixel density survive editable artwork, without affecting cube dimensions', () => {
  for (const preset of presets) {
    const state = readSnapshot({ ...example(), ...trimPatch(preset), bleedMm: 3 });
    const { w, h, ppi, inset } = artboardSize(state);
    assert.deepEqual([w, h, ppi], [preset.width, preset.height, preset.ppi]);
    assert.equal(inset, Math.round((6 * ppi) / 25.4) / 2);
    assert.deepEqual(readSnapshot(JSON.parse(JSON.stringify(snapshot(state)))), state);
    assert.equal(artboardSize({ ...state, mode: 'cube' }).inset, 0);
  }
});
test('bleed surrounds identical trim geometry and never adds guides to the SVG', () => {
  for (const edgeToEdge of [false, true])
    for (const solidFrame of [false, true]) {
      const settings = {
        ...example(),
        trim: { width: 3600, height: 4800, ppi: 300 },
        edgeToEdge,
        solidFrame,
      };
      const { colors, base } = outputPalette(settings);
      const clean = renderFlat({ ...settings, ...base }, colors);
      const file = renderFlat({ ...settings, ...base, bleedMm: 3.175 }, colors);
      assert.match(file, /width="3675" height="4875" viewBox="-37.5 -37.5 3675 4875"/);
      assert.ok(file.includes(clean.slice(clean.indexOf('>') + 1, -6)));
      assert.equal((file.match(/<use /g) || []).length, edgeToEdge && !solidFrame ? 8 : 0);
      assert.doesNotMatch(file, /cut-guide|stroke-dasharray/);
      assert.equal(artwork({ ...settings, bleedMm: 3.175 }).svg, clean);
    }
});
test('old designs retain their dimensions and bad sizes cannot enter the renderer', () => {
  assert.deepEqual(artboardSize(readSnapshot(example())), {
    w: 1400,
    h: 1400,
    ppi: 300,
    width: 1400,
    height: 1400,
    inset: 0,
  });
  for (const patch of [
    { bleedMm: -1 },
    { bleedMm: Infinity },
    { edgeToEdge: 'true' },
    { trim: { width: 0, height: 1, ppi: 300 } },
    { trim: { width: 1, height: 3500, ppi: 300 } },
    { trim: { width: 1600, height: 1500, ppi: '300' } },
  ])
    assert.throws(() => readSnapshot({ ...example(), ...patch }));
});
