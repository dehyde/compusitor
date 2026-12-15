import { knitGuides } from './knit-guides.mjs';
import { cylinders, hatFronts, torso, legs } from './photo-placements.mjs';

// Template photos are 3:4. Both layers share this viewport at every zoom.
// Coordinates describe an estimate on a particular pose, never an export transform.
const layer = (body) =>
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 160">' + body + '</svg>';

const zip = 'lane-seven-premium-full-zip-hoodie-';
const sleeve = { sleeve_left: [73, 45, 1.56, 9, 3], sleeve_right: [69, 45, 1.56, -7, 2] };
const frontOnly = {
  'corzo-copper-vacuum-insulated-cup-laser-etched': [60, 56, 3.25],
  'insulated-tumbler-with-a-straw-laser-etched': [60, 61, 2.65],
  'pinnacle-vacuum-insulated-travel-tumbler-with-straw-laser-etched': [60, 50, 2.65],
  'soy-wax-candle-in-a-clear-glass-jar': [60, 70, 11],
  'bagbase-everyday-crossbody-bag-dtfx': [60, 100, 7],
  'bagbase-urban-crossbody-bag-dtfx': [59, 99, 7.5],
};

export function photoPlacement({ item, area, dimensions }) {
  if (!dimensions || !area) return null;
  const { slug } = item,
    side = area.key;
  const back = side.includes('back');
  const zipUp = slug.startsWith(zip);
  let anchor;
  if (legs[slug]) {
    const pose = legs[slug][Number(back)];
    if (!pose) return null;
    const right = Number(!side.includes('right') !== back);
    anchor = [pose[right], pose[2], pose[3], pose[5 + right], pose[4]];
  } else if (side.includes('sleeve') || side.includes('wrist')) {
    if (zipUp) anchor = sleeve[side];
  } else if (hatFronts[slug]) {
    if (side.includes('front')) anchor = hatFronts[slug];
    else if (back && slug === 'comfort-colors-rope-cap-embroidery') anchor = [60, 63, 11, 0, 1];
  } else if (frontOnly[slug]) anchor = frontOnly[slug];
  else anchor = torso[slug]?.[Number(back)];
  if (!anchor) return null;
  const [cx, top, scale, tilt = 0, photo = Number(back)] = anchor;
  const width = (dimensions.width / dimensions.ppi) * scale;
  const height = (dimensions.height / dimensions.ppi) * scale;
  // Left chest means the wearer's left (viewer right).
  const chest = side.includes('chest') || side === 'pocket';
  const offset = side.includes('left') || side === 'pocket' ? 1 : side.includes('right') ? -1 : 0;
  const x = cx + (chest ? offset * scale * 4.25 : 0);
  const y = top + (chest ? scale * 1.45 : 0);
  return { x, y, width, height, photo, tilt, zipper: zipUp && !back && !photo };
}

function garment(art, placement) {
  const { x, y, width, height, tilt, zipper } = placement;
  const placed = art.replace(
    /width="\d+" height="\d+"/,
    `x="${x - width / 2}" y="${y}" width="${width}" height="${height}"`,
  );
  const mask = zipper
    ? `<mask id="hardware" maskUnits="userSpaceOnUse" x="0" y="0" width="120" height="160">
    <rect width="120" height="160" fill="white"/>
    <path d="M57 50H64V91H57Z"/>
    <path d="M52 51Q52 63 50 74M69 51Q69 64 70.5 74" stroke="black" stroke-width=".95" fill="none"/>
    </mask>`
    : '';
  return layer(
    `${mask}<g opacity=".93" ${zipper ? 'mask="url(#hardware)"' : ''} transform="rotate(${tilt} ${x} ${y})">${placed}</g>`,
  );
}

// A knit upload is a stitch map, not a single chest print. Select the
// manufacturer's front/back piece for the current size, then fit that
// part of the artwork to the garment, leaving ribbing and arm openings clear.
const knits = {
  'knitted-v-neck-vest': [
    [
      36.5,
      52,
      51.5,
      81,
      'M41 57L49 54Q53 69 60 74Q67 68 70 52L80 54Q80 73 82 81Q82 103 88 132L38 133Q35 92 37 75Z',
    ],
    [
      23,
      54,
      53,
      82,
      'M48 55L54 55Q64 58 73 55L84 62Q84 79 82 87L78 141L24 135L26 81Q39 84 48 55Z',
      10,
    ],
  ],
  'knitted-unisex-plus-size-crewneck-sweater': [
    [23, 26, 74, 101, 'M24 35L46 27Q60 44 74 27L96 35L95 127H25Z'],
    [23, 26, 74, 101, 'M24 35L46 27Q60 33 74 27L96 35L95 127H25Z'],
  ],
};
export function knitPanel(slug, size, photo) {
  const guide = knitGuides[slug]?.[size];
  if (!guide || !knits[slug]?.[photo]) return null;
  // The outlines in the manufacturer's BMPs are ordered back, sleeves
  // (if present), front, independent of the physical position on the map.
  const panels = guide[2].match(/M[^Z]+Z/g);
  const path = photo ? panels[0] : panels.at(-1);
  const coords = path.slice(1, -1).split(' ').map(Number);
  const xs = coords.filter((_, i) => i % 2 === 0),
    ys = coords.filter((_, i) => i % 2);
  const x = Math.min(...xs),
    y = Math.min(...ys);
  return [x, y, Math.max(...xs) - x, Math.max(...ys) - y];
}

function sweater(art, slug, size, photo) {
  const source = knitPanel(slug, size, photo);
  const [x, y, w, h, outline, angle = 0] = knits[slug][photo];
  const piece = `<svg x="${x}" y="${y}" width="${w}" height="${h}" viewBox="${source.join(' ')}" preserveAspectRatio="none" overflow="hidden">${art}</svg>`;
  return layer(`<clipPath id="body"><path d="${outline}"/></clipPath><g clip-path="url(#body)" opacity=".88">
    <g transform="rotate(${angle} ${x + w / 2} ${y + h / 2})">${piece}</g></g>`);
}

// Project an unrolled print onto the visible half of a cylinder. Use a
// single SVG source so editing a dense design doesn't duplicate its paths.
function wrap(art, [cx, y, r, h], center, dimensions) {
  const width = (h * dimensions.width) / dimensions.height;
  const strips = [];
  const steps = 40;
  for (let i = 0; i < steps; i++) {
    const theta = Math.PI * (i / steps - 0.5),
      next = theta + Math.PI / steps;
    const x = cx + r * Math.sin(theta),
      right = cx + r * Math.sin(next);
    const start = center * width + r * theta;
    const end = center * width + r * next;
    strips.push(
      `<svg x="${x}" y="${y}" width="${right - x + 0.04}" height="${h}" viewBox="${start} 0 ${end - start} ${h}" preserveAspectRatio="none" overflow="hidden"><use href="#wrap"/></svg>`,
    );
  }
  const source = art.replace(/width="\d+" height="\d+"/, `width="${width}" height="${h}"`);
  return layer(`<defs><g id="wrap">${source}</g></defs><g opacity=".93">${strips.join('')}</g>`);
}

export function photoViews(d, size) {
  const slug = d.item.slug;
  if (!d.color || !d.dimensions) return [];
  if (knits[slug] && knitGuides[slug]?.[size])
    return ['Front', 'Back'].map((name, photo) => ({
      photo,
      name,
      draw: (art) => sweater(art, slug, size, photo),
    }));
  if (cylinders[slug]) {
    const mug = d.item.category.endsWith('/Coffee Mugs');
    const centers = mug ? [0.25, 0.75] : [0.5, 0.83, 0.17];
    return centers.map((center, index) => ({
      photo: 0,
      mirror: mug && index === 1,
      name: (mug ? ['Handle right', 'Handle left'] : ['Center', 'Right', 'Left'])[index],
      draw: (art) => wrap(art, cylinders[slug], center, d.dimensions),
    }));
  }
  const place = photoPlacement(d);
  if (!place) return [];
  const { photo, x, y, width, height } = place;
  const draw = (art) => garment(art, place);
  // A close-up uses the same placement and the same photo, never an
  // enlarged print relative to the garment.
  const zoom = Math.min(3, 92 / width, 124 / height);
  const view = { photo, name: d.area.name, draw };
  if (zoom < 1.35) return [view];
  return [view, { ...view, name: d.area.name + ' detail', focus: [x, y + height / 2, zoom] }];
}
