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
        fillMode: solidFrame ? 'frame' : 'none',
      };
      const { colors, base } = outputPalette(settings);
      const clean = renderFlat({ ...settings, ...base }, colors);
      const file = renderFlat({ ...settings, ...base, bleedMm: 3.175 }, colors);
      assert.match(file, /width="3675" height="4875" viewBox="-37.5 -37.5 3675 4875"/);
      assert.ok(file.includes(clean.slice(clean.indexOf('>') + 1, -6)));
      assert.doesNotMatch(file, /<use |trim-art|safe-overlay/);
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

test('background fills all margins and bleed without changing or clipping the tiles', () => {
  for (const [shape, edgeStyle] of [
    ['grid', 'clean'],
    ['circle', 'clean'],
    ['square', 'tiled'],
    ['circle', 'scatter'],
  ]) {
    for (const gutter of [0, 14]) {
      const s = readSnapshot({
        ...example(),
        shape,
        edgeStyle,
        gutter,
        trim: { width: 1800, height: 2400, ppi: 300 },
        bleedMm: 3.175,
        fillMode: 'background',
        frameIndex: -1,
      });
      assert.deepEqual(readSnapshot(JSON.parse(JSON.stringify(s))), s);
      const { base, colors } = outputPalette(s);
      const print = (fillMode) => renderFlat({ ...s, ...base, fillMode }, colors);
      const rect =
        '<rect x="-37.5" y="-37.5" width="1875" height="2475" fill="' + base.paper + '"/>';
      assert.ok(print('background').includes(rect));
      assert.equal(print('background').replace(rect, ''), print('none'));
      assert.ok(!print('frame').includes(rect));
    }
  }
});
