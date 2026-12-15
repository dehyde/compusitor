import assert from 'node:assert/strict';
import test from 'node:test';
import { fitSwatches, threads, yarns, matchMaterials, inReference } from '../print-colors.mjs';
import { outputPalette, curvePlot } from '../palette.mjs';
import { snapshot, readSnapshot } from '../compositions.mjs';
import { homeCamera } from '../vendor/color-coordinates/camera.mjs';
import { artwork, example, printSize, recolor } from '../print-study/materials.mjs';

const paints = ({ colors, base }) => [base.ink, ...colors, base.paper];

test('native print limits preserve the original curve, handles and legacy files', () => {
  const state = example();
  const raw = structuredClone(state);
  const screen = outputPalette(state);
  for (const colorTarget of ['print', 'thread', 'knit']) {
    const settings = { ...state, colorTarget };
    const loaded = readSnapshot(JSON.parse(JSON.stringify(snapshot(settings))));
    const output = outputPalette(loaded);
    assert.equal(loaded.colorTarget, colorTarget);
    assert.deepEqual(paints(outputPalette(settings)), paints(output));
    assert.deepEqual(curvePlot(loaded, homeCamera()).handles, curvePlot(raw, homeCamera()).handles);
    assert.deepEqual(paints(outputPalette({ ...loaded, colorTarget: 'screen' })), paints(screen));
    assert.deepEqual(paints(outputPalette({ ...loaded, mode: 'cube' })), paints(screen));
  }
  assert.deepEqual(state, raw);
  assert.equal(readSnapshot(raw).colorTarget, 'screen');
  for (const colorTarget of ['constructor', '__proto__', 'ink', null, {}, []]) {
    assert.throws(() => readSnapshot({ ...raw, colorTarget }));
  }
});

test('material budgets include base colors, frame and all plotted samples across spaces', () => {
  for (const space of ['rgb', 'lab', 'hsl'])
    for (const colorMode of ['pure', 'endpoints', 'luminance', 'random', 'custom']) {
      for (const [colorTarget, limit, swatches] of [
        ['thread', 6, Object.values(threads)],
        ['knit', 4, yarns],
      ]) {
        const state = {
          ...example(2),
          colorTarget,
          colorMode,
          space,
          coverage: 100,
          count: 12,
          frameIndex: 8,
        };
        const colors = new Set(paints(outputPalette(state)));
        assert.ok(colors.size <= limit);
        assert.ok([...colors].every((c) => swatches.includes(c)));
        const { svg } = artwork(state);
        assert.ok(
          Array.from(svg.matchAll(/(?:fill|stroke)="(#[\dA-F]+)"/gi), (m) => m[1]).every((c) =>
            colors.has(c),
          ),
        );
      }
    }
});

test('exact input swatches pass and duplicates do not consume extra thread or yarn slots', () => {
  const swatches = Object.values(threads);
  const full = matchMaterials([...swatches.slice(0, 6), swatches[0].toLowerCase()]);
  assert.equal(full.counts.thread, 6);
  assert.equal(full.wanted.length, 6);
  assert.deepEqual([...full.thread.values()], swatches.slice(0, 6));
  assert.equal(matchMaterials(yarns.slice(0, 4)).counts.knit, 4);
  const match = fitSwatches(['#BCF557', '#7EDD8B'], swatches, 6);
  assert.deepEqual([...match.values()], [threads['Kiwi Green'], threads['Kiwi Green']]);
});

test('a near-white sample can use white fabric while six other threads remain available', () => {
  const threadsInUse = Object.values(threads).slice(1, 7);
  const colors = ['#FEFEFE', ...threadsInUse];
  const onFabric = matchMaterials(colors, '#FFFFFF');
  assert.deepEqual([...onFabric.thread.values()], ['#FFFFFF', ...threadsInUse]);
  assert.equal(new Set(matchMaterials(colors).thread.values()).size, 6);
  const more = matchMaterials([...colors, threads.Maroon], '#FFFFFF');
  assert.equal(new Set([...more.thread.values()].filter((c) => c !== '#FFFFFF')).size, 6);
});

test('coated offset reference is conservative, neutral and idempotent', () => {
  assert.ok(inReference('#FFFFFF') && inReference('#777777'));
  assert.ok(!inReference('#00FF00') && !inReference('#BCF557'));
  for (let i = 0; i < 6; i++) {
    const state = { ...example(i), colorTarget: 'print', count: 12 };
    const colors = paints(outputPalette(state));
    assert.ok(colors.every(inReference));
    assert.match(colors[0], /^#(..)\1\1$/);
    const again = matchMaterials(colors);
    assert.equal(again.counts.print, again.wanted.length);
    assert.ok(colors.every((c) => again.print.get(c) === c));
  }
});

test('test sheets respect real print areas and only sample paints used in the art', () => {
  assert.deepEqual(printSize('shirt', 'Landscape'), { width: 1800, height: 2400, dpi: 150 });
  assert.deepEqual(printSize('poster', 'Portrait'), { width: 3600, height: 4800, dpi: 300 });
  assert.equal(printSize('knit', 'Square'), undefined);
  const { colors, svg } = artwork({ ...example(), coverage: 0, solidFrame: false });
  assert.deepEqual(colors, ['#000000', '#FFFFFF']);
  const invert = new Map(colors.map((c, i) => [c, colors[1 - i]]));
  assert.equal(recolor(recolor(svg, invert), invert), svg);
});
