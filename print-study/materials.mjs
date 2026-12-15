import { artboardSize, posterSizes } from '../artboard.mjs';
import { motifs, renderFlat } from '../flat.mjs';
import { palettes, outputPalette } from '../palette.mjs';
import { shapeDefaults } from '../silhouette.mjs';

// A selection of garment colors from the Bella+Canvas 3001 DTG template.
// A blank's catalog hex represents the fabric, never ink printed onto it.
export const fabrics = {
  Black: '#151515',
  Navy: '#2F2E3E',
  Forest: '#2D413E',
  'True Royal': '#104184',
  Red: '#A22432',
  Mauve: '#ED9EA3',
  Natural: '#FEF1D1',
  White: '#F4F4F4',
};

export function example(index = 0) {
  return {
    ...shapeDefaults,
    flatSeed: 60529,
    tileEdits: {},
    format: 'Square',
    columns: 6,
    span: 3,
    gutter: 6,
    fillMode: 'frame',
    frameIndex: 1,
    motifs: motifs.filter((m) => !['Waves', '1:1 waves', 'Grid'].includes(m)),
    weights: [3, 4, 5],
    roundWaveStyle: 'symmetric',
    stops: palettes[index].stops,
    space: 'rgb',
    count: 5,
    shift: 0,
    coverage: 75,
    paper: '#FFFFFF',
    ink: '#000000',
    freeHandles: Array(4).fill(null),
    colorMode: 'pure',
  };
}

const pigment = /((?:fill|stroke)=")(#[0-9a-f]{6})"/gi;
export function artwork(settings) {
  const { colors, base } = outputPalette(settings);
  const svg = renderFlat({ ...settings, ...base, bleedMm: 0 }, colors);
  const used = new Set(Array.from(svg.matchAll(pigment), (m) => m[2].toUpperCase()));
  // The actual paints, not curve handles, unused samples or anti-aliased pixels.
  const order = [base.ink, ...colors, base.paper].map((c) => c.toUpperCase());
  return {
    svg,
    colors: [...new Set(order)].filter((c) => used.has(c)),
    paper: base.paper.toUpperCase(),
  };
}

export function recolor(svg, mapping) {
  // Replace paints simultaneously. Re-running the generator with different
  // colors could change tile inversions and which color gets the frame.
  return svg.replace(pigment, (_, start, c) => start + (mapping.get(c.toUpperCase()) ?? c) + '"');
}

export function printSize(product, format) {
  if (product === 'shirt') return { width: 1800, height: 2400, dpi: 150 };
  if (product === 'poster') {
    const { w, h } = artboardSize(typeof format === 'string' ? { format } : format);
    // Use a matching proof sheet where possible. Keep the art proportional
    // on a standard sheet when the custom ratio has no poster equivalent.
    const ratio = Math.min(w, h) / Math.max(w, h);
    const [short, long] = posterSizes.find(([x, y]) => x / y === ratio) ?? [12, 16];
    return { width: (w > h ? long : short) * 300, height: (w > h ? short : long) * 300, dpi: 300 };
  }
}
