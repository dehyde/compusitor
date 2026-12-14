import {
  fromHex,
  hex,
  spaces,
  palettePositions,
  samplePaletteCurve,
  editableColor,
  presets,
} from './vendor/color-coordinates/model.mjs';

export const palettes = [
  { name: 'Electric mint', stops: ['#BCF557', '#16D199', '#F8C3F1', '#B188F5'] },
  ...presets,
  { name: 'Graphite', stops: ['#242321', '#575653', '#918C81', '#D6CEC0'] },
];

export function sampleColors(settings, count = settings.count) {
  return samplePaletteCurve(
    settings.stops.map(fromHex),
    spaces[settings.space],
    count,
    palettePositions(count, settings.shift),
  ).map((point) => hex(point.rgb));
}

// Orthographic projection shared by the space boundary, curve and its controls.
function project([x, y, z]) {
  return [155 + 51 * (0.82 * x - 0.57 * z), 87 - 51 * (0.88 * y - 0.28 * x - 0.4 * z)];
}
function path(points) {
  return points
    .map(
      (p, i) =>
        (i ? 'L' : 'M') +
        project(p)
          .map((v) => v.toFixed(2))
          .join(' '),
    )
    .join(' ');
}

export function curvePlot(settings) {
  const space = spaces[settings.space],
    rgbs = settings.stops.map(fromHex);
  const anchors = rgbs.map((c) => space.position(space.coords(c)));
  const points = samplePaletteCurve(rgbs, space, 80);
  const dots = samplePaletteCurve(
    rgbs,
    space,
    settings.count,
    palettePositions(settings.count, settings.shift),
  );
  const frame = space.frame.map((edge) => '<path d="' + path(edge) + '"/>').join('');
  const curve = points
    .slice(1)
    .map(
      (p, i) =>
        '<path d="' + path([points[i].position, p.position]) + '" stroke="' + hex(p.rgb) + '"/>',
    )
    .join('');
  const samples = dots
    .map((p) => {
      const [x, y] = project(p.position);
      return '<circle cx="' + x + '" cy="' + y + '" r="3.3" fill="' + hex(p.rgb) + '"/>';
    })
    .join('');
  return (
    '<svg aria-label="Palette curve in ' +
    space.label +
    ' color space" role="img" viewBox="0 0 310 174"><g fill="none" stroke="#cecac1" stroke-width=".8">' +
    frame +
    '</g><path d="' +
    path(anchors) +
    '" stroke="#77756d" stroke-dasharray="2 3" fill="none"/><g fill="none" stroke-width="4" stroke-linecap="round">' +
    curve +
    '</g><g stroke="#fff" stroke-width="1.25">' +
    samples +
    '</g></svg>'
  );
}

export function handleLocations(settings) {
  const space = spaces[settings.space];
  return settings.stops.map((color) => project(space.position(space.coords(fromHex(color)))));
}

// Lift screen displacement into the plot plane, retaining the point's depth.
export function moveHandle(color, spaceKey, dx, dy) {
  const space = spaces[spaceKey];
  const origin = space.position(space.coords(fromHex(color)));
  const u = [0.82, 0, -0.57],
    v = [0.28, -0.88, 0.4];
  const dot = (a, b) => a.reduce((n, x, i) => n + x * b[i], 0);
  const uu = dot(u, u),
    uv = dot(u, v),
    vv = dot(v, v);
  const det = uu * vv - uv * uv;
  const a = (vv * dx - uv * dy) / (51 * det),
    b = (uu * dy - uv * dx) / (51 * det);
  const position = origin.map((n, i) => n + a * u[i] + b * v[i]);
  return hex(editableColor(space, space.unproject(position)).rgb);
}
