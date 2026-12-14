import test from 'node:test';
import assert from 'node:assert/strict';
import { partition, stripeLayout, renderFlat, motifs } from '../flat.mjs';
import { baseColors } from '../palette.mjs';

test('stripe bands have equal widths and gaps and fit exactly at both edges', () => {
  for (const length of [50, 143.2, 1000]) {
    for (const count of [3, 5, 8, 13]) {
      const bands = stripeLayout(length, count);
      const unit = length / (2 * count + 1);
      for (let i = 0; i < bands.length; i++) {
        assert.ok(Math.abs(bands[i].width - unit) < 1e-8);
        assert.ok(Math.abs(bands[i].start - (2 * i + 1) * unit) < 1e-8);
      }
      assert.ok(Math.abs(length - bands.at(-1).start - bands.at(-1).width - unit) < 1e-8);
    }
  }
});

test('all pattern choices render and the partition covers every cell once', () => {
  for (const seed of [0, 1, 60518, 4294967295]) {
    for (let columns = 3; columns <= 14; columns++) {
      const rows = Math.round(columns * 0.75);
      const cells = new Uint8Array(columns * rows);
      for (const tile of partition(columns, rows, 5, seed)) {
        for (let y = tile.y; y < tile.y + tile.h; y++)
          for (let x = tile.x; x < tile.x + tile.w; x++) cells[y * columns + x]++;
      }
      assert.ok(cells.every((count) => count === 1));
    }
    for (const motif of motifs) {
      const print = renderFlat(
        {
          format: 'Landscape',
          columns: 6,
          span: 3,
          gutter: 4,
          flatSeed: seed,
          ink: '#000000',
          paper: '#FFFFFF',
          coverage: 36,
          motifs: [motif],
        },
        ['#FF0000', '#00FF00'],
      );
      assert.ok(!/NaN|undefined|Infinity/.test(print), motif);
      assert.match(print, /<svg/);
    }
  }
});

test('light and dark options pick from the current palette reproducibly', () => {
  const colors = ['#7F7F7F', '#0000FF', '#FFFFFF', '#000000'];
  const settings = { mode: 'flat', flatSeed: 123, seed: 34, ink: '#222222', paper: '#EEEEEE' };
  assert.deepEqual(baseColors({ ...settings, colorMode: 'pure' }, colors), {
    ink: '#000000',
    paper: '#FFFFFF',
  });
  assert.deepEqual(baseColors({ ...settings, colorMode: 'endpoints' }, colors), {
    ink: colors[0],
    paper: colors.at(-1),
  });
  assert.deepEqual(baseColors({ ...settings, colorMode: 'luminance' }, colors), {
    ink: '#000000',
    paper: '#FFFFFF',
  });
  const random = baseColors({ ...settings, colorMode: 'random' }, colors);
  assert.ok(
    colors.includes(random.ink) && colors.includes(random.paper) && random.ink !== random.paper,
  );
  assert.deepEqual(random, baseColors({ ...settings, colorMode: 'random' }, colors));
  assert.deepEqual(baseColors({ ...settings, colorMode: 'custom' }, colors), {
    ink: settings.ink,
    paper: settings.paper,
  });
});
