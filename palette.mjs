import {
  fromHex,
  hex,
  spaces,
  palettePositions,
  samplePaletteCurve,
  controlPosition,
  editableColor,
  isEditablePosition,
  presets,
} from './vendor/color-coordinates/model.mjs';
import { cameraTransform, moveProjectedPoint } from './vendor/color-coordinates/camera.mjs';

export const palettes = [
  { name: 'Electric mint', stops: ['#BCF557', '#16D199', '#F8C3F1', '#B188F5'] },
  ...presets,
  { name: 'Graphite', stops: ['#242321', '#575653', '#918C81', '#D6CEC0'] },
];

export const plotSize = { width: 340, height: 214 };
function samples(settings, count, positions) {
  return samplePaletteCurve(
    settings.stops.map(fromHex),
    spaces[settings.space],
    count,
    positions,
    settings.freeHandles,
  );
}
export function sampleColors(settings, count = settings.count) {
  return samples(settings, count, palettePositions(count, settings.shift)).map((p) => hex(p.rgb));
}
function plotTransform(camera) {
  return cameraTransform(camera, plotSize.width / 2, plotSize.height / 2, 53);
}
function positions(settings) {
  const space = spaces[settings.space];
  return settings.stops.map((color, i) =>
    controlPosition(space, fromHex(color), settings.freeHandles[i]),
  );
}

export function curvePlot(settings, camera) {
  const { project } = plotTransform(camera);
  const path = (list) =>
    list
      .map((p, i) => {
        const [x, y] = project(p);
        return (i ? 'L' : 'M') + x.toFixed(2) + ' ' + y.toFixed(2);
      })
      .join(' ');
  const space = spaces[settings.space];
  const handles = positions(settings);
  const points = samples(settings, 100, null);
  const dots = samples(settings, settings.count, palettePositions(settings.count, settings.shift));
  const frame = space.frame.map((edge) => `<path d="${path(edge)}"/>`).join('');
  const curve = points
    .slice(1)
    .map((p, i) => `<path d="${path([points[i].position, p.position])}" stroke="${hex(p.rgb)}"/>`)
    .join('');
  const swatches = dots
    .map((p) => {
      const [x, y] = project(p.position);
      return `<circle cx="${x}" cy="${y}" r="3.3" fill="${hex(p.rgb)}"/>`;
    })
    .join('');
  return {
    svg: `<svg role="img" aria-label="Palette curve in ${space.label} color space" viewBox="0 0 ${plotSize.width} ${plotSize.height}"><g fill="none" stroke="#b7bbaf" stroke-width=".9">${frame}</g><path d="${path(handles)}" stroke="#77756d" stroke-dasharray="2 3" fill="none"/><g fill="none" stroke-width="4" stroke-linecap="round">${curve}</g><g stroke="#fff" stroke-width="1.25">${swatches}</g></svg>`,
    handles: handles.map(project),
    clipped: points.some((p) => p.clipped),
  };
}

export function grabPoint(settings, camera, index) {
  const space = spaces[settings.space];
  const transform = plotTransform(camera);
  const [x, y, depth] = transform.project(positions(settings)[index]);
  return {
    index,
    space,
    spaceKey: settings.space,
    transform,
    origin: [x, y],
    depth,
    accepted: [x, y],
    projectBoundary: () => space.boundarySurface().map((face) => face.map(transform.project)),
    constrained: index === 0 || index === 3 || !settings.allowOutside,
  };
}

// Endpoints follow the displayable surface; inner handles keep their native
// coordinates beyond it. Only the rendered ink and color-picker fallback clip.
export function dragPoint(grab, dx, dy) {
  const { index, space, constrained } = grab;
  const screen = [grab.origin[0] + dx, grab.origin[1] + dy];
  const position = moveProjectedPoint(grab, space, screen, constrained);
  const { rgb } = editableColor(space, space.unproject(position));
  return {
    index,
    color: hex(rgb),
    handle:
      !constrained && !isEditablePosition(space, position)
        ? { space: grab.spaceKey, position }
        : null,
  };
}

// Relative luminance compares perceived lightness in linear sRGB.
export function baseColors(settings, colors) {
  if (settings.colorMode === 'custom') return { ink: settings.ink, paper: settings.paper };
  if (settings.colorMode === 'pure') return { ink: '#000000', paper: '#FFFFFF' };
  if (settings.colorMode === 'endpoints') return { ink: colors[0], paper: colors.at(-1) };
  if (settings.colorMode === 'random') {
    // The selected pair changes with the composition seed, never with a redraw.
    const seed = settings.mode === 'flat' ? settings.flatSeed : settings.seed;
    const first = (Math.imul(seed ^ (seed >>> 16), 2654435761) >>> 0) % colors.length;
    const second = (first + 1 + ((seed >>> 3) % (colors.length - 1))) % colors.length;
    return { ink: colors[first], paper: colors[second] };
  }
  const lightness = (color) => {
    const [r, g, b] = fromHex(color).map((c) =>
      c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4,
    );
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const sorted = [...colors].sort((a, b) => lightness(a) - lightness(b));
  return { ink: sorted[0], paper: sorted.at(-1) };
}
