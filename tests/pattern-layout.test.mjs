import test from 'node:test';
import assert from 'node:assert/strict';
import { partition, stripeLayout, renderFlat, motifs, squareGrid, drawMotif } from '../flat.mjs';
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

test('square motifs keep their dimensions in wide, tall and irregular tiles', () => {
  for (const [width, height] of [
    [320, 90],
    [90, 320],
    [200, 200],
    [147.4, 291.3],
  ]) {
    for (const steps of [2, 3, 4]) {
      const count = [3, 5, 8][steps - 2];
      const grid = squareGrid(width, height, count);
      assert.ok(grid.x >= -1e-8 && grid.y >= -1e-8);
      assert.ok(Math.abs(grid.x - (width - grid.columns * grid.unit) / 2) < 1e-8);
      assert.ok(Math.abs(grid.y - (height - grid.rows * grid.unit) / 2) < 1e-8);
      const checker = drawMotif('Checker', width, height, '#000000', 0, steps);
      const squares = [...checker.matchAll(/width="([^"]+)" height="([^"]+)"/g)];
      assert.ok(squares.length);
      for (const [, w, h] of squares) assert.equal(Number(w), Number(h));
      const waves = drawMotif('Waves', width, height, '#000000', 0, steps);
      const paths = [...waves.matchAll(/<path d="([^"]+)"[^>]*stroke-width="([^"]+)"/g)];
      assert.equal(paths.length, grid.rows);
      for (const [, d, thickness] of paths) {
        assert.ok(Math.abs(Number(thickness) - grid.unit / 8) < 1e-8);
        assert.equal((d.match(/ Q/g) || []).length, 2 * grid.columns);
        const [startX, startY, controlX, controlY] = [
          ...d.matchAll(/-?\d+(?:\.\d+)?(?:e[+-]?\d+)?/gi),
        ]
          .slice(0, 4)
          .map((v) => Number(v[0]));
        assert.ok(Math.abs(controlX - startX - grid.unit / 4) < 1e-8);
        assert.ok(Math.abs(startY - controlY - grid.unit * 0.7) < 1e-8);
      }
      const stepsShape = drawMotif('Steps', width, height, '#000000', 0, steps);
      const commands = [...stepsShape.matchAll(/([HV])(-?\d+(?:\.\d+)?(?:e[+-]?\d+)?)/gi)];
      const horizontal = commands.filter(([_, c]) => c === 'H').map(([, _, v]) => Number(v));
      for (let i = 1; i < horizontal.length; i++)
        assert.ok(Math.abs(horizontal[i] - horizontal[i - 1] - grid.unit) < 1e-8);
    }
  }
});
