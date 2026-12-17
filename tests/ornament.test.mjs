import { artboardSize } from '../artboard.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { motifGroups, weightLevels, drawMotif, cell } from '../flat.mjs';
import { borderGroups, borderMotifs, bandSample, tileBorder } from '../ornament-borders.mjs';
import { example } from '../print-study/materials.mjs';
import { readSnapshot, snapshot, selectProduct, syncAreaPins } from '../compositions.mjs';
import { products, selectionFor } from '../products.mjs';
import { printSVG } from '../save-panel.mjs';
import { outputPalette } from '../palette.mjs';
import { variation, shuffleGroup } from '../variation.mjs';
import { isFloating } from '../silhouette.mjs';
import {
  ornamentChoices,
  ornamentDefaults,
  ornamentRanges,
  ornamentStudy,
  upgradeDraftBorders,
  ornamentSpanLimit,
  renderOrnament,
  borderPlan,
  strips,
} from '../ornament.mjs';

const start = readSnapshot({
  ...example(),
  ...ornamentDefaults,
  gridBorders:false, layers:3, bands:ornamentDefaults.bands.slice(0,5),
  mode: 'ornament',
  accentContrast: true,
  columns: 4,
  span: 2,
  bandTrim: ['None', 'Plait', 'None', 'Diamonds', 'Key'],
});
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, a + ' ≠ ' + b);
function render(s) {
  const tiles = [];
  const { base, colors } = outputPalette(s);
  const svg = renderOrnament({ ...s, ...base }, colors, tiles);
  assert.ok(!/NaN|undefined|Infinity|data-tile/.test(svg));
  return { tiles, svg };
}

test('outer and inner strips consume the exact border budget and leave a positive field', () => {
  for (const ornamentLayout of ornamentChoices.ornamentLayout)
    for (const w of [200, 1800])
      for (const h of [200, 1800])
        for (const layers of [1, 2, 3, 4, 5])
          for (const borderWidth of [14, 70])
            for (const gutter of [0, 30]) {
              const s = { ...start, layers, borderWidth, gutter, ornamentLayout };
              const plan = borderPlan(s, w, h);
              assert.equal(plan.layers.length, layers);
              if (ornamentLayout === 'medallion') near(plan.outer.w, plan.outer.h);
              near(plan.field.x + plan.field.w / 2, w / 2);
              near(plan.field.y + plan.field.h / 2, h / 2);
              assert.ok(plan.field.w > 0 && plan.field.h > 0);
              let x = plan.outer.x,
                y = plan.outer.y;
              for (const b of plan.layers) {
                x += plan.gap;
                y += plan.gap;
                for (const part of strips(b)) {
                  near(part.x, x);
                  near(part.y, y);
                  near(part.w + 2 * x, w);
                  near(part.h + 2 * y, h);
                  assert.ok(part.thickness > 0);
                  x += part.thickness;
                  y += part.thickness;
                }
              }
              near(x - plan.outer.x, (Math.min(plan.outer.w, plan.outer.h) * borderWidth) / 200);
              near(plan.field.x, x + plan.gap);
              near(plan.field.y, y + plan.gap);
            }
});

test('all layouts, centers and symmetry choices support editable print round trips', () => {
  for (const ornamentLayout of ornamentChoices.ornamentLayout)
    for (const inlay of ornamentChoices.inlay)
      for (const symmetry of ornamentChoices.symmetry) {
        const s = {
          ...start,
          ornamentLayout,
          inlay,
          symmetry,
          bleedMm: 3.175,
          trim: { width: 1200, height: 1500, ppi: 300 },
        };
        const { svg, tiles } = render(s);
        assert.ok(svg.includes('viewBox="-37.5 -37.5 1275 1575"'));
        assert.equal(tiles.length > 0, inlay === 'tiles');
        assert.equal(printSVG(readSnapshot(JSON.parse(JSON.stringify(snapshot(s))))) === svg, true);
        for (const t of tiles) {
          assert.ok(
            t.left >= 0 && t.top >= 0 && t.left + t.width <= 1200 && t.top + t.height <= 1500,
          );
          if (ornamentLayout === 'medallion') {
            const r = borderPlan(s, 1200, 1500).field.w / 2;
            assert.ok(
              Math.hypot(
                Math.abs(t.left + t.width / 2 - 600) + t.width / 2,
                Math.abs(t.top + t.height / 2 - 750) + t.height / 2,
              ) <=
                r + 1e-5,
            );
          }
        }
      }
});

test('a tile edit follows its physical copies in mirrors, repeats and triptychs', () => {
  for (const ornamentLayout of ornamentChoices.ornamentLayout)
    for (const symmetry of ornamentChoices.symmetry) {
      const s = { ...start, ornamentLayout, symmetry, inlay: 'tiles' };
      const { tiles, svg } = render(s);
      if (symmetry === 'mirror')
        for (const t of tiles) {
          const x = artboardSize(s).w - t.left - t.width;
          assert.ok(
            tiles.some(
              (copy) =>
                copy.id === t.id &&
                Math.abs(copy.top - t.top) < 1e-6 &&
                Math.abs(copy.left - x) < 1e-6,
            ),
          );
        }
      const id = tiles[0].id;
      const expected =
        symmetry === 'free'
          ? 1
          : ornamentLayout === 'triptych'
            ? symmetry === 'mirror'
              ? 2
              : 3
            : 4;
      const edited = readSnapshot({ ...s, tileEdits: { [id]: { solid: true, background: 2 } } });
      const after = render(edited);
      assert.ok(after.svg !== svg);
      const group = after.tiles.filter((t) => t.edited);
      assert.equal(group.length, expected);
      assert.ok(group.every((t) => t.solid && t.background === 2 && t.id === id));
      if (symmetry === 'mirror') {
        near(group[0].left + group[0].width + group.at(-1).left, artboardSize(s).w);
      }
    }
});
test('tile fields use regular spacing across joins and the real inside span', () => {
  const s = { ...start, inlay: 'tiles', ornamentLayout: 'frame', span: 1, columns: 3, gutter: 20 };
  const { tiles } = render(s);
  const row = tiles.filter((t) => t.top === tiles[0].top).sort((a, b) => a.left - b.left);
  assert.equal(row.length, 6);
  for (let i = 1; i < row.length; i++)
    near(row[i].left - row[i - 1].left, row[1].left - row[0].left);
  assert.equal(ornamentSpanLimit(s), 3);
  assert.ok(ornamentSpanLimit({ ...s, ornamentLayout: 'triptych' }) > 3);
  assert.equal(isFloating({ ...s, shape: 'circle' }), false);
});
test('open centers omit the inlay, changes in edge trim keep tile positions and whole frames intact', () => {
  for (const ornamentLayout of ornamentChoices.ornamentLayout) {
    const s = { ...start, ornamentLayout, inlay: 'tiles', fillMode: 'none' };
    const { tiles, svg } = render(s);
    const plain = render({ ...s, bandTrim: ornamentDefaults.bandTrim.slice(0,5) });
    assert.deepEqual(plain.tiles, tiles);
    assert.ok(plain.svg !== svg);
    const open = render({ ...s, inlay: 'open' });
    assert.equal(open.tiles.length, 0);
    // Borders may contain pills (rectangles) and scaled symbols. Test the
    // actual field backing and central rosette independently of those marks.
    const { w, h } = artboardSize(s);
    const { field } = borderPlan(s, w, h);
    const { paper } = outputPalette(s).base;
    const backing =
      '<rect x="' +
      field.x +
      '" y="' +
      field.y +
      '" width="' +
      field.w +
      '" height="' +
      field.h +
      '" fill="' +
      paper +
      '"';
    assert.ok(!open.svg.includes(backing));
    const rosette = '<circle cx="0" cy="0" r="100"';
    assert.ok(!open.svg.includes(rosette));
    assert.ok(render({ ...s, inlay: 'rosette' }).svg.includes(rosette));
  }
});
test('variations honor pins, leave unused flat settings alone and still shuffle tile motifs', () => {
  const pins = ['shape', 'output', 'bands', 'symmetry', 'inlay', ...Object.keys(ornamentRanges)];
  const state = { ...start, pins };
  const patch = variation(state, 301);
  for (const key of [
    ...pins,
    'bandTrim',
    'ornamentLayout',
    'motifs',
    'columns',
    'span',
    'placement',
    'scatter',
  ])
    assert.ok(!(key in patch), key);
  const s = { ...start, inlay: 'tiles', pins: ['shape', 'output'] };
  assert.ok(shuffleGroup(s, 'motifs', 49).motifs.length);
  const styles = new Set();
  for (let i = 1; i <= 35; i++) {
    const next = readSnapshot({ ...s, ...variation(s, i) });
    styles.add(next.bands[0]);
    assert.equal(next.ornamentLayout, s.ornamentLayout);
  }
  assert.ok(styles.size > 2);
});
test('pinned borders carry to other ornament areas and the product print uses the substrate', () => {
  const item = products.get('pro_YT1A19SGSt2ODfVZBqjKlA');
  const project = selectProduct(start, selectionFor(item, { color: 'Moss' }));
  const s = selectProduct(project, { ...project.product, area: 'embroidery_back' });
  Object.assign(s, {
    pins: ['shape', 'layers', 'bands'],
    layers: 4,
    ornamentLayout: 'frame',
    bands: ['Key', 'Pearls', 'Fans', 'Lotus', 'Plait'],
    bandTrim: ['Pearls', 'Key', 'None', 'None', 'None'],
  });
  syncAreaPins(s);
  const restored = readSnapshot(JSON.parse(JSON.stringify(s)));
  assert.ok(restored.otherAreas.length);
  for (const side of restored.otherAreas) {
    assert.equal(side.layers, 4);
    assert.deepEqual(side.bands, s.bands);
    assert.deepEqual(side.bandTrim, s.bandTrim);
    assert.equal(side.ornamentLayout, 'frame');
    assert.ok(printSVG(side).includes('mask id="substrate"'));
  }
});
test('invalid geometry, choices and tile edit identifiers are rejected on import', () => {
  for (const patch of [
    { layers: 0 },
    { layers: 6 },
    { rhythm: 6.5 },
    { borderWidth: 92 },
    { curvature: -1 },
    { inlay: 'bad' },
    { symmetry: 'odd' },
    { ornamentLayout: 'grid' },
    { bands: ['Pearls'] },
    { bandTrim: ['<svg>', ...start.bandTrim.slice(1)] },
    { tileEdits: { 'o:bad': { solid: true } } },
  ])
    assert.throws(() => readSnapshot({ ...start, ...patch }));
});

test('each one-click study opens as a fresh editable design with its own controls', () => {
  for (const layout of ornamentChoices.ornamentLayout) {
    const a = ornamentStudy(layout);
    assert.equal(a.ornamentLayout, layout);
    const s = readSnapshot({ ...example(), ...a });
    const next = { ...s, columns: s.columns - 1 };
    assert.ok(printSVG(s) !== printSVG(next));
    a.bands[0] = 'not a band';
    assert.deepEqual(ornamentStudy(layout).bands, s.bands);
  }
  assert.equal(ornamentStudy('__proto__'), null);
});

test('the border menus and studies use the same bands and standalone shapes as tile editing', () => {
  assert.deepEqual(Object.keys(borderGroups), ['Bands', 'Shapes']);
  assert.deepEqual(borderMotifs, [...motifGroups.Bands, ...motifGroups.Shapes]);
  for (const style of borderMotifs) assert.match(bandSample(style), /^<svg /);
  for (const previous of ['Lotus', 'Fans', 'Plait', 'Key', 'Diamonds', 'Pearls'])
    assert.equal(bandSample(previous), '');
  for (const layout of ornamentChoices.ornamentLayout) {
    const study = ornamentStudy(layout);
    assert.ok(study.bands.every((style) => borderMotifs.includes(style)));
    assert.ok(study.bandTrim.every((style) => style === 'None' || borderMotifs.includes(style)));
  }
});

test('variation favors bands, always puts one on the widest layer and also draws from shapes', () => {
  const visible = [];
  const seen = new Set();
  for (let seed = 1; seed <= 150; seed++) {
    const patch = variation({ ...start, pins: ['output'] }, seed);
    const { layers, bands, bandTrim } = patch;
    assert.ok(motifGroups.Bands.includes(bands[layers === 1 ? 0 : 1]));
    assert.equal(new Set(bands).size, bands.length);
    assert.ok(bandTrim.every((name) => name === 'None' || borderMotifs.includes(name)));
    visible.push(...bands.slice(0, layers));
    for (const style of bands) seen.add(style);
  }
  assert.deepEqual(seen, new Set(borderMotifs));
  assert.ok(
    visible.filter((name) => motifGroups.Bands.includes(name)).length > visible.length * 0.65,
  );
});

test('round and straight borders preserve the tile symbol paths at every stroke weight', () => {
  const color = () => () => '#192C32';
  for (const style of borderMotifs)
    for (const level of weightLevels)
      for (const round of [true, false]) {
        const b = { style, x: 0, y: 0, thickness: 70, w: 200, h: 200, round };
        for (const rhythm of [4, 18]) {
          const art = tileBorder(b, level, rhythm, color, true);
          assert.ok(art.length > 0 && !/undefined|NaN|Infinity/.test(art));
          if (motifGroups.Shapes.includes(style)) {
            assert.ok(art.includes(drawMotif(style, cell, cell, '#192C32', 0, level)));
            const scales = [...art.matchAll(/scale\(([-.0-9]+) ([-.0-9]+)\)/g)];
            assert.ok(scales.length > 1);
            for (const [, sx, sy] of scales) near(Math.abs(+sx), +sy);
          }
          if (round && ['Round waves', 'Waves'].includes(style))
            assert.match(art, /Z" fill="none"/);
        }
      }
});

test('old gallery files keep their exact settings and only working copies upgrade', () => {
  const old = readSnapshot({
    ...start,
    bands: ['Pearls', 'Lotus', 'Diamonds', 'Plait', 'Fans'],
    bandTrim: ['None', 'Key', 'None', 'None', 'None'],
  });
  const draft = structuredClone(old);
  const svg = printSVG(old);
  upgradeDraftBorders(draft);
  assert.deepEqual(draft.bands, [
    'Rings',
    'Round waves',
    'Solid diamond',
    'Waves',
    'Chevron strip',
  ]);
  assert.equal(draft.bandTrim[1], 'Full chevrons');
  assert.equal(draft.flatSeed, old.flatSeed);
  assert.ok(readSnapshot(draft));
  assert.ok(printSVG(draft) !== svg);
  assert.ok(printSVG(readSnapshot(snapshot(old))) === svg);
});
