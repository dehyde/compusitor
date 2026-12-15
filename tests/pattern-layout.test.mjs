import test from 'node:test';
import assert from 'node:assert/strict';
import {
  partition,
  stripeLayout,
  renderFlat,
  motifs,
  squareGrid,
  drawMotif,
  artboardGrid,
  diagonalLayout,
  weightLevels,
} from '../flat.mjs';
import { formats } from '../geometry.mjs';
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
    for (const level of [2, 3, 4]) {
      const pitch = [30, 20, 12][level - 2];
      const stroke = [5, 3, 2][level - 2];
      const grid = squareGrid(width, height, pitch, pitch + stroke);
      assert.ok(grid.x >= -1e-8 && grid.y >= -1e-8);
      assert.ok(Math.abs(grid.x - (width - grid.columns * pitch - stroke) / 2) < 1e-8);
      assert.ok(Math.abs(grid.y - (height - grid.rows * pitch - stroke) / 2) < 1e-8);
      const checker = drawMotif('Checker', width, height, '#000000', 0, level);
      const squares = [...checker.matchAll(/width="([^"]+)" height="([^"]+)"/g)];
      assert.ok(squares.length);
      for (const [, w, h] of squares) assert.equal(Number(w), Number(h));
      const waves = drawMotif('Waves', width, height, '#000000', 0, level);
      const paths = [...waves.matchAll(/<path d="([^"]+)"[^>]*stroke-width="([^"]+)"/g)];
      assert.equal(paths.length, grid.rows);
      for (const [, d, thickness] of paths) {
        assert.ok(Math.abs(Number(thickness) - stroke) < 1e-8);
        assert.equal((d.match(/ Q/g) || []).length, 2 * grid.columns);
        const [startX, startY, controlX, controlY] = [
          ...d.matchAll(/-?\d+(?:\.\d+)?(?:e[+-]?\d+)?/gi),
        ]
          .slice(0, 4)
          .map((v) => Number(v[0]));
        assert.ok(Math.abs(controlX - startX - pitch / 4) < 1e-8);
        assert.ok(Math.abs(startY - controlY - pitch * 0.7) < 1e-8);
      }
    }
  }
});

function close(value, expected) {
  assert.ok(Math.abs(value - expected) < 1e-8, `${value} ≠ ${expected}`);
}

function* tiles(levels = weightLevels) {
  // All possible 1–5 cell spans and 0–30% gutter values, in tile viewBox units.
  for (let w = 1; w <= 5; w++) {
    for (let h = 1; h <= 5; h++) {
      for (let gutter = 0; gutter <= 30; gutter++) {
        for (const level of levels) {
          yield {
            width: w * 120 - gutter * 1.2,
            height: h * 120 - gutter * 1.2,
            level,
            pitch: [40, 30, 20, 12, 10][level - 1],
            stroke: [8, 5, 3, 2, 1][level - 1],
            weight: [34, 21, 13, 8, 5][level - 1],
            side: [30, 20, 12, 8, 6][level - 1],
          };
        }
      }
    }
  }
}

test('square cells fit and center every format, with a uniform scale and the requested gutter', () => {
  for (const [format, [width, height]] of Object.entries(formats)) {
    for (let columns = 3; columns <= 14; columns++) {
      const { rows, pitch, x, y } = artboardGrid(width, height, columns, 0.17);
      close(2 * x + columns * pitch, width);
      close(2 * y + rows * pitch, height);
      assert.ok(Math.min(x, y) > 0);
      const svg = renderFlat(
        {
          format,
          columns,
          span: 5,
          gutter: 17,
          flatSeed: 60518,
          ink: '#000',
          paper: '#fff',
          coverage: 0,
          motifs: ['Grid'],
        },
        ['#fff'],
      );
      const boxes = [
        ...svg.matchAll(
          /<svg x="([^"]+)" y="([^"]+)" width="([^"]+)" height="([^"]+)" viewBox="0 0 ([^ ]+) ([^"]+)"/g,
        ),
      ];
      const expected = partition(columns, rows, 5, 60518);
      assert.equal(boxes.length, expected.length);
      boxes.forEach((box, i) => {
        const [left, top, w, h, vw, vh] = box.slice(1).map(Number);
        const tile = expected[i];
        close(w / vw, pitch / 120);
        close(h / vh, pitch / 120);
        close(left, x + (tile.x + 0.085) * pitch);
        close(top, y + (tile.y + 0.085) * pitch);
        close(w, (tile.w - 0.17) * pitch);
        close(h, (tile.h - 0.17) * pitch);
      });
    }
  }
});

test('dot edges, checks, grid outlines and wave envelopes have equal clearance on all four sides', () => {
  for (const { width, height, level, pitch, stroke, side } of tiles()) {
    const repeat = level === 1 && Math.min(width, height) < 88 ? 30 : pitch;
    for (const [unit, footprint] of [
      [pitch, 4 * stroke],
      [side, side],
      [repeat, repeat + stroke],
    ]) {
      const { x, y, rows, columns } = squareGrid(width, height, unit, footprint);
      assert.ok(columns >= 2 && rows >= 2);
      assert.ok(x >= -1e-8 && y >= -1e-8);
      close(x, y);
      close(2 * x + (columns - 1) * unit + footprint, width);
      close(2 * y + (rows - 1) * unit + footprint, height);
    }
    const dots = drawMotif('Dots', width, height, '#000', 0, level);
    const first = dots.match(/^<circle cx="([^"]+)" cy="([^"]+)" r="([^"]+)"/);
    const last = dots.match(/<circle cx="([^"]+)" cy="([^"]+)" r="([^"]+)"\/>$/);
    const [left, top, r] = first.slice(1).map(Number);
    const [right, bottom] = last.slice(1).map(Number);
    assert.equal(r, stroke);
    assert.ok(left - r >= r - 1e-8);
    close(left - r, top - r);
    close(left - r, width - right - r);
    close(left - r, height - bottom - r);
    close((right - left) / pitch, Math.round((right - left) / pitch));
    close((bottom - top) / pitch, Math.round((bottom - top) / pitch));

    for (const [name, peak] of [
      ['Waves', repeat * 0.35],
      ['Semicircles', repeat / 4],
    ]) {
      const waves = drawMotif(name, width, height, '#000', 0, level);
      const paths = [...waves.matchAll(/<path d="M([^ ]+) ([^ ]+) ([^"]+)"/g)];
      const baseline = Number(paths[0][2]);
      const start = Number(paths[0][1]);
      const end = Number(paths.at(-1)[3].split(' ').at(-2));
      close(start - stroke / 2, baseline - peak - stroke / 2);
      close(start, width - end);
      close(start, height - Number(paths.at(-1)[2]) - peak);
      assert.doesNotMatch(waves, /NaN|undefined|Infinity/);
    }
  }
});

// Measure both colors, including the pieces between each corner and the
// first/last boundary. The colored stripes alone can pass with half-size gaps.
function checkIntervals(length, boundaries, expected) {
  const cuts = boundaries.filter((x) => x > 1e-8 && x < length - 1e-8).sort((a, b) => a - b);
  const edges = [0, ...cuts, length];
  for (let i = 1; i < edges.length; i++) close(edges[i] - edges[i - 1], expected);
}

test('spreading arcs have full radial widths at the origin and opposite corner in either color', () => {
  for (const { width, height, level } of tiles()) {
    const radius = Math.hypot(width, height);
    for (let turn = 0; turn < 4; turn++) {
      for (const reversed of [false, true]) {
        const svg = drawMotif('Spread arcs', width, height, '#000', turn, level, reversed);
        const stroke = Number(svg.match(/stroke-width="([^"]+)"/)[1]);
        const circles = [...svg.matchAll(/<circle cx="([^"]+)" cy="([^"]+)" r="([^"]+)"/g)];
        const cuts = [];
        for (const [, x, y, r] of circles) {
          close(Number(x), turn % 2 ? width : 0);
          close(Number(y), turn < 2 ? height : 0);
          cuts.push(Number(r) - stroke / 2, Number(r) + stroke / 2);
        }
        checkIntervals(radius, cuts, stroke);
      }
    }
  }
});

test('diagonal bands and gaps run full width to all four corners in both directions and colors', () => {
  for (const { width, height, level, weight } of tiles()) {
    const { across, down, dx, dy } = diagonalLayout(width, height, weight);
    close(across * dx, width);
    close(down * dy, height);
    if (width === height) close(dx, dy);
    const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
    assert.ok(Math.abs(angle - 45) < 4);
    for (let turn = 0; turn < 2; turn++) {
      for (const reversed of [false, true]) {
        const svg = drawMotif('Diagonals', width, height, '#000', turn, level, reversed);
        assert.equal(svg.includes(`translate(${width} 0) scale(-1 1)`), turn === 1);
        const strips = [...svg.matchAll(/M([^ ]+) 0L0 ([^V]+)V([^L]+)L([^ ]+) 0Z/g)];
        assert.equal(strips.length, across + down);
        const top = [],
          left = [];
        for (const strip of strips) {
          const [x0, y0, y1, x1] = strip.slice(1).map(Number);
          close(x0 / dx, y0 / dy);
          close(x1 - x0, dx / 2);
          close(y1 - y0, dy / 2);
          top.push(x0, x1);
          left.push(y0, y1);
        }
        checkIntervals(width, top, dx / 2);
        checkIntervals(
          width,
          top.map((x) => x - (height * dx) / dy),
          dx / 2,
        );
        checkIntervals(height, left, dy / 2);
        checkIntervals(
          height,
          left.map((y) => y - (width * dy) / dx),
          dy / 2,
        );
      }
    }
  }
});

test('square motifs and four independently selectable wave styles remain available', () => {
  assert.ok(!motifs.includes('Steps'));
  for (const motif of ['Checker', 'Grid', 'Waves', 'Round waves', 'Cropped waves', '1:1 waves']) {
    assert.ok(motifs.includes(motif));
  }
  assert.ok(formats.Square);
});

test('legacy semicircles retain their original geometry at every density', () => {
  for (const { width, height, level, pitch } of tiles([2, 3, 4])) {
    const svg = drawMotif('Semicircles', width, height, '#000', 0, level);
    const first = svg.match(/d="M([^ ]+) ([^ ]+) ([^"]+)"/);
    const arcs = first[3].split(/ *A/).slice(1);
    assert.ok(arcs.length > 0 && arcs.length % 2 === 0);
    let x = Number(first[1]);
    for (const [i, arc] of arcs.entries()) {
      const [rx, ry, rotation, large, sweep, endX, endY] = arc.split(' ').map(Number);
      close(rx, pitch / 4);
      close(ry, rx);
      close(rotation, 0);
      close(large, 0);
      close(sweep, 1 - (i % 2));
      close(endX - x, 2 * rx);
      close(endY, Number(first[2]));
      x = endX;
    }
  }
});

test('Round waves mirror every peak and valley and alternate equal bands across the tile', () => {
  for (const { width, height, level } of tiles()) {
    const svg = drawMotif('Round waves', width, height, '#000', 0, level);
    const length = Math.max(width, height);
    const short = Math.min(width, height);
    assert.equal(svg.includes(`translate(${width} 0) rotate(90)`), height > width);
    const bands = svg
      .match(/d="([^"]+)"/)[1]
      .split('M')
      .slice(1);
    assert.ok(bands.length > 1);
    const inset = Number(bands[0].split(' ')[0]);
    assert.ok(inset > 0);
    const first = bands[0].slice(bands[0].indexOf('a'));
    // Each filled contour is a translation by exactly two band widths.
    for (const [i, band] of bands.entries()) {
      const [x, y] = band.split('a')[0].split(' ').map(Number);
      close(x, inset);
      close(y, (2 * i + 1) * inset);
      assert.equal(band.slice(band.indexOf('a')), first);
    }
    const [upper, lower] = first.slice(0, -1).split('v');
    const [thickness, ...back] = lower.split('a');
    close(Number(thickness), inset);
    const forward = upper.split('a').slice(1);
    assert.ok(forward.length >= (level === 1 ? 2 : 4) && forward.length % 2 === 0);
    assert.equal(forward.length, back.length);
    const dx = (length - 2 * inset) / forward.length;
    const dy = short / (level === 1 ? 10 : 18);
    assert.ok(2 * dy > 2 * inset);
    close(short - (2 * bands.length * inset + 2 * dy), inset);
    // Identical radii and opposite sweeps make the two turns mirror images.
    // Reversing the bottom contour must produce the same curve at every x.
    const radius = Number(forward[0].split(' ')[0]);
    close(Math.hypot(dx, radius - dy), radius);
    assert.ok(Math.atan2(dx, radius - dy) < (28 * Math.PI) / 180);
    for (const [i, arc] of forward.entries()) {
      const sweep = i % 4 === 0 || i % 4 === 3 ? 1 : 0;
      const sign = i % 4 < 2 ? 1 : -1;
      const expected = [radius, radius, 0, 0, sweep, dx, sign * dy];
      const reverse = [radius, radius, 0, 0, 1 - sweep, -dx, -sign * dy];
      const top = arc.split(' ').map(Number);
      const bottom = back
        .at(-1 - i)
        .split(' ')
        .map(Number);
      expected.forEach((value, j) => close(top[j], value));
      reverse.forEach((value, j) => close(bottom[j], value));
    }
  }
});

test('previously saved concentric waves retain radial spacing and shallow bends', () => {
  for (const { width, height, level } of tiles([2, 3, 4])) {
    const svg = drawMotif('Concentric waves', width, height, '#000', 0, level);
    const length = Math.max(width, height);
    const short = Math.min(width, height);
    assert.equal(svg.includes(`translate(${width} 0) rotate(90)`), height > width);
    const t = Number(svg.match(/stroke-width="([^"]+)"/)[1]);
    const tracks = svg
      .match(/d="([^"]+)"/)[1]
      .split('M')
      .slice(1);
    assert.ok(tracks.length >= 2 && t > 0);
    let previous;
    for (const [row, track] of tracks.entries()) {
      const [start, ...arcs] = track.split('A');
      let [x, y] = start.split(' ').map(Number);
      close(x, t);
      close(y, (1.5 + 2 * row) * t);
      assert.ok(arcs.length >= 4 && arcs.length % 2 === 0);
      const circles = [];
      for (let i = 0; i < arcs.length; i += 2) {
        const [r, ry, rot, large, sweep, jointX, jointY] = arcs[i].split(' ').map(Number);
        const [s, sy, rot2, large2, sweep2, endX, endY] = arcs[i + 1].split(' ').map(Number);
        const sign = i % 4 ? -1 : 1;
        close(ry, r);
        close(sy, s);
        assert.deepEqual(
          [rot, large, sweep, rot2, large2, sweep2],
          [0, 0, sign > 0 ? 1 : 0, 0, 0, sign > 0 ? 0 : 1],
        );
        assert.ok(Math.min(r, s) > t / 2);
        // Reconstruct both centers from the horizontal tangents at the extrema.
        // The join must be on both circles with the same tangent direction.
        const firstY = y + sign * r,
          secondY = endY - sign * s;
        close(Math.hypot(jointX - x, jointY - firstY), r);
        close(Math.hypot(endX - jointX, secondY - jointY), s);
        close(Math.hypot(endX - x, secondY - firstY), r + s);
        const angle = Math.atan2(endX - x, Math.abs(firstY - secondY));
        assert.ok(angle > 0 && angle < (28 * Math.PI) / 180);
        close(endX, t + ((i + 2) / arcs.length) * (length - 2 * t));
        assert.ok(sign * (endY - y) > 2 * t);
        circles.push({ firstY, secondY, r, s });
        if (previous) {
          const above = previous[i / 2];
          close(firstY, above.firstY);
          close(secondY, above.secondY);
          close(Math.abs(r - above.r) - t, t);
          close(Math.abs(s - above.s) - t, t);
        }
        if (row === tracks.length - 1 && i === 0) close(endY + t / 2, short - t);
        x = endX;
        y = endY;
      }
      close(length - x, t);
      previous = circles;
    }
  }
});

test('1:1 waves leave a stroke of space between concentric turns and at every edge', () => {
  for (const { width, height, level } of tiles()) {
    const svg = drawMotif('1:1 waves', width, height, '#000', 0, level);
    const length = Math.max(width, height),
      mid = Math.min(width, height) / 2;
    assert.equal(svg.includes(`translate(${width} 0) rotate(90)`), height > width);
    const stroke = Number(svg.match(/stroke-width="([^"]+)"/)[1]);
    const tracks = svg
      .match(/d="([^"]+)"/)[1]
      .split('M')
      .slice(1);
    assert.ok(tracks.length >= 3 && stroke > 0);
    let previous;
    for (const [row, track] of tracks.entries()) {
      const [start, ...arcs] = track.split('A');
      let [x, y] = start.split(' ').map(Number);
      close(x, stroke);
      close(y, (1.5 + 2 * row) * stroke);
      const radii = [];
      assert.ok(arcs.length >= 4 && arcs.length % 2 === 0);
      for (const [i, arc] of arcs.entries()) {
        const [r, ry, rotation, large, sweep, endX, endY] = arc.split(' ').map(Number);
        close(r, ry);
        assert.ok(r >= stroke / 2 - 1e-8);
        close(rotation, 0);
        close(large, 0);
        close(sweep, i % 4 === 0 || i % 4 === 3 ? 1 : 0);
        // A quarter circle joins the midline to a horizontal tangent.
        close(endX - x, r);
        close(endY - y, i % 4 < 2 ? r : -r);
        close(i % 2 === 0 ? endY : y, mid);
        if (i % 2 === 1) {
          close(endX, stroke + ((i + 1) / arcs.length) * (length - 2 * stroke));
        }
        // The centers match across tracks. Subtract the two half-strokes
        // from the radial distance to measure the clear gap along the bend.
        if (previous) close(Math.abs(previous[i] - r) - stroke, stroke);
        radii.push(r);
        x = endX;
        y = endY;
      }
      close(length - x, stroke);
      previous = radii;
    }
  }
});

test('Cropped waves extend beyond every edge, with symmetric bends and whole bands at both ends', () => {
  for (const { width, height, level } of tiles()) {
    const svg = drawMotif('Cropped waves', width, height, '#000', 0, level);
    const length = Math.max(width, height);
    const short = Math.min(width, height);
    assert.equal(svg.includes(`translate(${width} 0) rotate(90)`), height > width);
    const bands = svg
      .match(/d="([^"]+)"/)[1]
      .split('M')
      .slice(1);
    const first = bands[0];
    const [start, ...arcs] = first.split('v')[0].split('a');
    const [x, y] = start.split(' ').map(Number);
    const t = Number(first.split('v')[1].split('a')[0]);
    const [r, , , , , dx, dy] = arcs[0].split(' ').map(Number);
    assert.ok(t > 0 && x < 0 && y + 2 * dy < 0);
    close(x, -dx);
    close(x + arcs.length * dx, length + dx);
    close((y + dy) / t, Math.round((y + dy) / t));
    close(short / t, Math.round(short / t));
    assert.ok(y + (2 * bands.length - 1) * t > short);
    assert.ok(dy > t);
    close(Math.hypot(dx, r - dy), r);
    assert.ok(Math.atan2(dx, r - dy) < (28 * Math.PI) / 180);
    for (const arc of arcs) {
      const [rx, ry, , , , run, rise] = arc.split(' ').map(Number);
      close(rx, r);
      close(ry, r);
      close(run, dx);
      close(Math.abs(rise), dy);
    }
    for (const [row, band] of bands.entries()) {
      const [left, top] = band.split('a')[0].split(' ').map(Number);
      close(left, x);
      close(top, y + 2 * row * t);
      assert.equal(band.slice(band.indexOf('a')), first.slice(first.indexOf('a')));
    }
  }
});

test('five weights tune marks without moving the outer bounds of rings and crosses', () => {
  assert.deepEqual(weightLevels, [1, 2, 3, 4, 5]);
  let previous = Infinity;
  for (const level of weightLevels) {
    const ring = drawMotif('Rings', 120, 240, '#000', 0, level);
    const r = Number(ring.match(/ r="([^"]+)"/)[1]);
    const t = Number(ring.match(/stroke-width="([^"]+)"/)[1]);
    assert.ok(t > 0 && t < previous && t < 2 * r);
    close(r + t / 2, (120 * 5) / 13);
    const cross = drawMotif('Crosses', 120, 240, '#000', 0, level);
    const x = Number(cross.match(/d="M([^ ]+) /)[1]);
    close(x - t / (2 * Math.SQRT2), 60 - (120 * (3 + 1 / Math.SQRT2)) / 13);
    previous = t;
  }
});
