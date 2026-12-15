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
          close(Math.min(left, top), Math.min(width, height) * 0.05);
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

test('changing the frame paint leaves all tile geometry, motifs and colors intact', () => {
  const plain = renderFlat({ ...settings, solidFrame: false }, colors);
  const field = /<rect x="[^>]+\/>/;
  for (const [frameIndex, color] of [settings.ink, ...colors].entries()) {
    const tinted = renderFlat({ ...settings, frameIndex }, colors);
    assert.ok(tinted.match(field)[0].includes('fill="' + color + '"'));
    assert.equal(tinted.replace(field, ''), plain);
  }
  const palette = [settings.ink, settings.paper.toLowerCase()];
  assert.equal(renderFlat({ ...settings, frameIndex: 2 }, palette), renderFlat(settings, palette));
});

test('legacy fill, wide and tall artboards fit every tile with or without a painted frame', () => {
  for (const [width, height] of [
    [1800, 2400],
    [900, 8100],
    [8100, 900],
    [1301, 777],
  ]) {
    for (const gutter of [0, 1, 10, 30])
      for (const solidFrame of [false, true]) {
        const columns = 4;
        const svg = renderFlat(
          {
            ...settings,
            trim: { width, height, ppi: 300 },
            columns,
            gutter,
            edgeToEdge: true,
            solidFrame,
          },
          colors,
        );
        const tiles = [
          ...svg.matchAll(/<svg x="([^"]+)" y="([^"]+)" width="([^"]+)" height="([^"]+)"/g),
        ].map((m) => m.slice(1).map(Number));
        const rows = Math.max(2, Math.round((columns * height) / width));
        const gap =
          (gutter / 100) *
          Math.min(width / (columns + gutter / 100), height / (rows + gutter / 100));
        assert.ok(tiles.length > 0);
        for (const [x, y, w, h] of tiles) {
          assert.ok(Math.min(x, y, width - x - w, height - y - h) >= gap - 1e-7);
        }
        close(Math.min(...tiles.flatMap(([x, y]) => [x, y])), gap);
      }
  }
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
