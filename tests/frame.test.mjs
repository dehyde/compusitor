import assert from 'node:assert/strict';
import test from 'node:test';
import { formats } from '../geometry.mjs';
import { renderFlat, partition } from '../flat.mjs';

const settings = {
  format: 'Landscape',
  columns: 6,
  span: 5,
  flatSeed: 60518,
  gutter: 12,
  solidFrame: true,
  frameIndex: 0,
  ink: '#111111',
  paper: '#FFFFFF',
  motifs: ['Rings'],
  coverage: 100,
};
const colors = ['#E06070', '#54A5ED'];
const close = (actual, expected) =>
  assert.ok(Math.abs(actual - expected) < 1e-8, actual + ' vs ' + expected);
const bounds = /<(rect|svg) x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)"/g;

test('one backing field leaves exactly one gutter around and between whole tiles', () => {
  for (const [format, [width, height]] of Object.entries(formats)) {
    for (let columns = 3; columns <= 14; columns++) {
      for (const gutter of [1, 4, 14, 30]) {
        for (const span of [1, 5]) {
          const rows = Math.round((columns * height) / width);
          const svg = renderFlat({ ...settings, format, columns, gutter, span }, colors);
          const [frame, ...tiles] = Array.from(svg.matchAll(bounds));
          assert.equal(frame[1], 'rect');
          const [left, top, w, h] = frame.slice(2).map(Number);
          assert.ok(left > 0 && top > 0);
          close(left * 2 + w, width);
          close(top * 2 + h, height);
          // N cells occupy N pitches plus one extra gutter at the perimeter.
          const pitch = w / (columns + gutter / 100);
          const gap = (pitch * gutter) / 100;
          close(rows * pitch + gap, h);
          const cells = partition(columns, rows, span, settings.flatSeed);
          assert.equal(tiles.length, cells.length);
          tiles.forEach((tile, i) => {
            assert.equal(tile[1], 'svg');
            const [x, y, tw, th] = tile.slice(2).map(Number);
            const cell = cells[i];
            close(x - left - cell.x * pitch, gap);
            close(y - top - cell.y * pitch, gap);
            close(x + tw, left + (cell.x + cell.w) * pitch);
            close(y + th, top + (cell.y + cell.h) * pitch);
          });
        }
      }
    }
  }
});

test('ink and palette frames stay visible as samples and paper change', () => {
  const ink = renderFlat(settings, colors);
  assert.match(ink, /<rect x="[^>]+fill="#111111"/);
  assert.doesNotMatch(ink, /<rect width="100%" height="100%" fill="#111111"/);
  const tinted = renderFlat({ ...settings, frameIndex: 2 }, colors);
  assert.match(tinted, /<rect x="[^>]+fill="#54A5ED"/);
  assert.doesNotMatch(tinted, /<rect width="100%" height="100%" fill="#54A5ED"/);
  assert.deepEqual(ink.match(bounds), tinted.match(bounds));
  const palette = [settings.ink, settings.paper.toLowerCase()];
  assert.equal(renderFlat({ ...settings, frameIndex: 2 }, palette), renderFlat(settings, palette));
  assert.doesNotMatch(
    renderFlat({ ...settings, frameIndex: 1 }, palette),
    /<rect width="100%" height="100%" fill="#111111"/,
  );
});

test('turning off the frame or setting the gutter to zero retains the unframed print', () => {
  const { solidFrame, frameIndex, ...original } = settings;
  assert.equal(
    renderFlat({ ...original, solidFrame: false, frameIndex: 1 }, colors),
    renderFlat(original, colors),
  );
  assert.equal(
    renderFlat({ ...settings, gutter: 0 }, colors),
    renderFlat({ ...original, gutter: 0 }, colors),
  );
});
