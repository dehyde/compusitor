import { details } from './products.mjs';
import { fitReference, matchMaterials, materialDots } from './print-colors.mjs';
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

// A black or white blank still shows through the artwork, but it doesn't
// steer the curve. Catalog Black and White often have tinted swatch values.
// A mug's interior guides the curve, while its white exterior remains
// printable. Only an actual substrate color can knock ink out of the art.
function productColor(settings) {
  if (settings.mode === 'cube') return null;
  const product = details(settings.product);
  return (product?.background ?? product?.interior)?.toUpperCase() ?? null;
}
export function productAnchor(settings) {
  const color = productColor(settings);
  if (!color || color === '#000000' || color === '#FFFFFF') return null;
  return /^(black|white)$/i.test(settings.product.color) ? null : color;
}
export function productLocks(settings, key) {
  if (key === 'productColor') return !!productColor(settings);
  return key === 'stop:3' && !!productAnchor(settings);
}
export function curveStops(settings) {
  const anchor = productAnchor(settings);
  return anchor ? [...settings.stops.slice(0, 3), anchor] : settings.stops;
}
function samples(settings, count, positions) {
  return samplePaletteCurve(
    curveStops(settings).map(fromHex),
    spaces[settings.space],
    count,
    positions,
    settings.freeHandles,
  );
}
function swatchSamples(settings, count) {
  // An anchored material already occupies the last swatch. Keep the requested number
  // of printable samples before it, including an interior sample at count 2.
  const positions = palettePositions(count + (productAnchor(settings) ? 1 : 0), settings.shift);
  return samples(settings, count, positions.slice(0, count));
}
export function sampleColors(settings, count = settings.count) {
  return swatchSamples(settings, count).map((p) => hex(p.rgb));
}
// Preserve the curve and its handles. Only the sampled output colors change.
// Print targets belong to flat art. Box Matrix keeps its original palette.
export function outputPalette(settings, compare = false) {
  const colors = sampleColors(settings);
  const base = baseColors({ ...settings, mode: settings.mode ?? 'flat' }, colors);
  const product = settings.mode === 'cube' ? null : details(settings.product);
  const target =
    settings.mode === 'cube' ? 'screen' : (product?.target ?? settings.colorTarget ?? 'screen');
  const surface = product?.background?.toUpperCase() ?? null;
  const anchor = productAnchor(settings);
  if (surface) {
    const light = luminance(surface) + 0.05;
    const contrast = (c) => {
      const ink = luminance(c) + 0.05;
      return Math.max(ink, light) / Math.min(ink, light);
    };
    if (
      ['pure', 'luminance'].includes(settings.colorMode) &&
      contrast(base.paper) > contrast(base.ink)
    )
      base.ink = base.paper;
    if (base.ink.toUpperCase() === surface)
      base.ink = contrast('#FFFFFF') > contrast('#000000') ? '#FFFFFF' : '#000000';
    base.paper = surface;
  }
  if (target === 'etch') colors.fill(base.ink);
  const requested = [base.ink, ...colors, base.paper];
  const inks = surface ? requested.filter((c) => c.toUpperCase() !== surface) : requested;
  const matches = compare || target !== 'screen' ? matchMaterials(inks, surface) : null;
  if (target === 'screen' || target === 'etch')
    return { colors, base, target, requested, matches, surface, anchor };
  const fit = (c) => {
    const key = c.toUpperCase();
    if (key === surface) return surface;
    const paint = matches[target].get(key);
    // The holographic backing shows through white areas in Fourthwall's process.
    return product?.method === 'HOLO_STICKER' && surface && paint === '#FFFFFF' ? surface : paint;
  };
  const mapped = colors.map(fit);
  const fitted = { ink: fit(base.ink), paper: fit(base.paper) };
  // A tiny gamut can merge the two anchors, erasing a whole composition.
  // Retain the snapped colors, using a contrasting material within the budget.
  if (product && fitted.ink === fitted.paper) {
    const chosen = new Set([...mapped, fitted.paper]);
    if (surface) chosen.delete(surface);
    const bank =
      target === 'print'
        ? (product.method === 'HOLO_STICKER' ? ['#000000'] : ['#000000', '#FFFFFF']).map(
            fitReference,
          )
        : chosen.size < (target === 'knit' ? 4 : 6)
          ? materialDots[target]
          : [...chosen];
    const contrast = (c) => Math.abs(luminance(c) - luminance(product.background ?? fitted.paper));
    const candidates = bank.filter((c) => c !== fitted.paper);
    fitted.ink = candidates.sort((a, b) => contrast(b) - contrast(a))[0] ?? fitted.ink;
  }
  return {
    colors: mapped,
    base: fitted,
    target,
    requested,
    matches,
    surface,
    anchor,
  };
}

function plotTransform(camera) {
  return cameraTransform(
    camera,
    plotSize.width / 2 + (camera.x ?? 0),
    plotSize.height / 2 + (camera.y ?? 0),
    53,
  );
}
function positions(settings) {
  const space = spaces[settings.space];
  return curveStops(settings).map((color, i) =>
    controlPosition(space, fromHex(color), settings.freeHandles[i]),
  );
}

export function curvePlot(settings, camera, output = outputPalette(settings)) {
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
  const dots = swatchSamples(settings, settings.count);
  const frame = space.frame.map((edge) => `<path d="${path(edge)}"/>`).join('');
  const curve = points
    .slice(1)
    .map((p, i) => `<path d="${path([points[i].position, p.position])}" stroke="${hex(p.rgb)}"/>`)
    .join('');
  const constrained = output.target !== 'screen';
  const location = (color) => controlPosition(space, fromHex(color));
  const cloud = (materialDots[output.target] ?? [])
    .map((color) => {
      const [x, y] = project(location(color));
      return `<circle cx="${x}" cy="${y}" r="${output.target === 'print' ? 1.6 : 3.5}" fill="${color}"/>`;
    })
    .join('');
  const swatches = dots
    .map((p, i) => {
      const color = output.colors[i];
      const moved = constrained && color !== hex(p.rgb);
      const actual = moved ? location(color) : p.position;
      const [x, y] = project(actual);
      const guide = moved
        ? `<path d="${path([p.position, actual])}" fill="none" stroke="#53574e" stroke-width=".9" stroke-dasharray="2 2"/>`
        : '';
      return guide + `<circle cx="${x}" cy="${y}" r="${constrained ? 4.7 : 3.3}" fill="${color}"/>`;
    })
    .join('');
  return {
    svg: `<svg role="img" aria-label="Palette curve in ${space.label} color space" viewBox="0 0 ${plotSize.width} ${plotSize.height}"><g fill="none" stroke="#b7bbaf" stroke-width=".9">${frame}</g><g opacity=".68" stroke="#6665" stroke-width=".6">${cloud}</g><path d="${path(handles)}" stroke="#77756d" stroke-dasharray="2 3" fill="none"/><g fill="none" stroke-width="4" stroke-linecap="round">${curve}</g><g stroke="#fff" stroke-width="1.25">${swatches}</g></svg>`,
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
    const seed =
      settings.mode === 'flat' ? (settings.paletteSeed ?? settings.flatSeed) : settings.seed;
    const first = (Math.imul(seed ^ (seed >>> 16), 2654435761) >>> 0) % colors.length;
    const second = (first + 1 + ((seed >>> 3) % (colors.length - 1))) % colors.length;
    return { ink: colors[first], paper: colors[second] };
  }
  const sorted = [...colors].sort((a, b) => luminance(a) - luminance(b));
  return { ink: sorted[0], paper: sorted.at(-1) };
}

export function luminance(color) {
  const [r, g, b] = fromHex(color).map((c) =>
    c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4,
  );
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
