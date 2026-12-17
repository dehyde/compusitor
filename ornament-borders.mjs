import { cell, chevronLayout, drawMotif, motifGroups, strokeWidth } from './flat.mjs';

// Both the border and its two thin edge strips use the tile library.
export const borderGroups = { Bands: motifGroups.Bands, Shapes: motifGroups.Shapes };
export const borderMotifs = Object.values(borderGroups).flat();

// The widest visible layer always carries a band. Favor bands elsewhere but
// leave room for a row of symbols. Use the same seed stream as Generate.
export function borderVariation(layers, random, count = 5) {
  const pick = (xs) => xs[Math.floor(random() * xs.length)];
  const main = layers === 1 ? 0 : 1;
  const bands = [];
  for (let i = 0; i < count; i++) {
    const pool = i === main || random() < 0.65 ? borderGroups.Bands : borderGroups.Shapes;
    const remaining = pool.filter((name) => !bands.includes(name));
    bands.push(pick(remaining.length ? remaining : pool));
  }
  const bandTrim = bands.map((name, i) => {
    if (i !== main || random() < 0.4) return 'None';
    const pool = random() < 0.7 ? borderGroups.Bands : borderGroups.Shapes;
    return pick(pool.filter((option) => option !== name));
  });
  return { bands, bandTrim };
}

const tau = Math.PI * 2;
const num = (n) => Math.round(n * 1e6) / 1e6;
const point = (x, y) => num(x) + ' ' + num(y);
const repeat = (count, draw) => Array.from({ length: count }, (_, i) => draw(i)).join('');

// Symbols use the exact same paths, square proportions and optical weights as
// the tile editor. Rotate a square about its center, never bend the artwork.
function stamp(style, x, y, angle, size, level, color, mirror = false) {
  const art = drawMotif(style, cell, cell, color, 0, level);
  return (
    '<g fill="' +
    color +
    '" transform="translate(' +
    point(x, y) +
    ') rotate(' +
    num(angle) +
    ') scale(' +
    point(((mirror ? -1 : 1) * size) / cell, size / cell) +
    ') translate(' +
    point(-cell / 2, -cell / 2) +
    ')">' +
    art +
    '</g>'
  );
}

// d measures distance along the strip and v offsets across it. On a circle
// d = 0 and d = length are the same location at twelve o'clock.
function run(style, length, height, level, rhythm, color, round = false, mirror = false) {
  const radius = length / tau;
  const at = (d, v) =>
    round ? [(radius - v) * Math.sin(d / radius), -(radius - v) * Math.cos(d / radius)] : [d, v];
  const p = (d, v) => point(...at(d, v));
  const periods = (target) => {
    const m = round ? 4 : 2;
    return m * Math.max(1, Math.min(48, Math.round((length * rhythm) / (10 * target * m))));
  };

  if (borderGroups.Shapes.includes(style)) {
    const count = periods(height);
    const pitch = length / count;
    // The inner corners of each rotated square stay inside its angular sector.
    const slope = Math.tan(Math.PI / count);
    const size = round
      ? Math.min(
          height,
          (2 * radius * slope) / (1 + slope),
          Math.sqrt(2 * (radius + height / 2) ** 2 - radius ** 2) - radius,
        )
      : Math.min(height, pitch);
    return repeat(count, (i) => {
      const d = (i + 0.5) * pitch;
      return stamp(
        style,
        ...at(d, 0),
        round ? (d * 360) / length : 0,
        size,
        level,
        color(i, count),
        mirror && i >= count / 2,
      );
    });
  }

  if (style === 'Pills') {
    const count = periods(height * 2.5);
    const pitch = length / count;
    const size = Math.min(height, pitch / 1.45);
    const inset = size / 2;
    return repeat(count, (i) => {
      const start = i * pitch,
        end = start + pitch;
      if (!round)
        return (
          '<g fill="' +
          color(i, count) +
          '" transform="translate(' +
          point(start, -inset) +
          ')">' +
          drawMotif(style, pitch, size, color(i, count), 0, level) +
          '</g>'
        );
      // The centerline follows the ring and retains the tile pill's 1/13 inset.
      const arc =
        'M' + p(start + inset, 0) + 'A' + point(radius, radius) + ' 0 0 1 ' + p(end - inset, 0);
      return (
        '<path d="' +
        arc +
        '" fill="none" stroke="' +
        color(i, count) +
        '" stroke-width="' +
        num((size * 11) / 13) +
        '" stroke-linecap="round"/>'
      );
    });
  }

  if (style === 'Chevron strip' || style === 'Full chevrons') {
    const { rise, band, gap } = chevronLayout(height * 2, height, level, style);
    // Leave room for a complete fold at each end of a mirrored pair.
    // A unidirectional ring instead divides the whole circumference evenly.
    const count = periods(band + gap);
    const repeats = mirror ? count / 2 : count;
    const span = mirror ? length / 2 : length;
    const fold = Math.min(rise, span * 0.36);
    const loop = round && !mirror;
    const pitch = (span - (loop ? 0 : fold)) / repeats;
    const weight = pitch * 0.6;
    return repeat(count, (i) => {
      const reflected = mirror && i >= repeats;
      const d = pitch * ((reflected ? count - 1 - i : i) + 0.2);
      const atFold = (x, v) => p(reflected ? length - d - x : d + x, v);
      const path =
        'M' +
        atFold(0, -fold) +
        'L' +
        atFold(fold, 0) +
        ' ' +
        atFold(0, fold) +
        ' ' +
        atFold(weight, fold) +
        ' ' +
        atFold(weight + fold, 0) +
        ' ' +
        atFold(weight, -fold) +
        'Z';
      return '<path d="' + path + '" fill="' + color(i, count) + '"/>';
    });
  }

  // A whole run shares one wave path per row. Project the tangent as well
  // as the point so the last bend meets the first smoothly around a circle.
  const shallow = style === 'Round waves';
  const count = periods(height * (shallow ? 1.7 : 1.35));
  const rows = shallow ? [2, 3, 4, 5, 6][level - 1] : 1;
  const pitch = length / count;
  const rise = Math.min(height * (shallow ? 0.24 : 0.56), pitch * (shallow ? 0.22 : 0.7));
  const stroke = shallow
    ? (height - rise) / (2 * rows + 1)
    : Math.min(height * 0.28, pitch * 0.25) * Math.sqrt(strokeWidth(level) / 8);
  const quarter = pitch / 4;
  const control = (d, v, dv, sign) => {
    const step = (quarter * sign) / 3;
    const a = d / radius;
    const [x, y] = at(d, v);
    return round
      ? point(
          x + step * ((1 - v / radius) * Math.cos(a) - dv * Math.sin(a)),
          y + step * ((1 - v / radius) * Math.sin(a) + dv * Math.cos(a)),
        )
      : point(x + step, y + step * dv);
  };
  return repeat(rows, (row) => {
    const baseline = (2 * row - rows + 1) * stroke;
    const y = [baseline - rise / 2, baseline, baseline + rise / 2, baseline];
    const slope = [0, rise / quarter, 0, -rise / quarter];
    let path = 'M' + p(0, y[0]);
    for (let i = 0; i < count * 4; i++) {
      const a = i % 4,
        b = (i + 1) % 4,
        d = i * quarter;
      path +=
        'C' +
        control(d, y[a], slope[a], 1) +
        ' ' +
        control(d + quarter, y[b], slope[b], -1) +
        ' ' +
        p(d + quarter, y[b]);
    }
    return (
      '<path d="' +
      path +
      (round ? 'Z' : '') +
      '" fill="none" stroke="' +
      color(row, rows) +
      '" stroke-width="' +
      num(stroke) +
      '"/>'
    );
  });
}

export function tileBorder(b, level, rhythm, color, mirror) {
  const { style, x, y, w, h, thickness: t, round } = b;
  const mid = t / 2;
  const body = t * 0.88;
  const place = (x, y, angle, art) =>
    '<g transform="translate(' + point(x, y) + ') rotate(' + angle + ')">' + art + '</g>';
  if (round)
    return place(
      x + w / 2,
      y + h / 2,
      0,
      run(style, tau * (w / 2 - mid), body, level, rhythm, color(0), true, mirror),
    );
  const side = (length, key) =>
    run(style, length - 2 * t, body, level, rhythm, color(key), false, mirror);
  const corner = borderGroups.Shapes.includes(style)
    ? style
    : ['Full chevrons', 'Chevron strip'].includes(style)
      ? 'Solid diamond'
      : 'Rings';
  const square = stamp(corner, 0, 0, 0, body, level, color(4)(0, 1));
  return (
    place(x + t, y + mid, 0, side(w, 0)) +
    place(x + w - mid, y + t, 90, side(h, 1)) +
    place(x + w - t, y + h - mid, 180, side(w, 2)) +
    place(x + mid, y + h - t, 270, side(h, 3)) +
    place(x + mid, y + mid, 0, square) +
    place(x + w - mid, y + mid, 0, square) +
    place(x + mid, y + h - mid, 180, square) +
    place(x + w - mid, y + h - mid, 180, square)
  );
}

export function bandSample(style) {
  if (!borderMotifs.includes(style)) return '';
  const sample = borderGroups.Shapes.includes(style)
    ? stamp(style, 0, 0, 0, 32, 2, 'currentColor')
    : run(style, 48, 21, 2, 8, () => 'currentColor');
  const box = borderGroups.Shapes.includes(style) ? '-16 -16 32 32' : '-1 -14 50 28';
  return '<svg aria-hidden="true" viewBox="' + box + '">' + sample + '</svg>';
}
