import { knitGuides } from './knit-guides.mjs';
import { suggestedInset } from './artboard.mjs';

// Inner edges of the red dashed boxes in the manufacturer's PNGs, in native
// file pixels [left, top, right, bottom]. The month grid occupies the bottom
// half of a wall calendar. Its cover has a separate, full-height box.
// https://help.fourthwall.com/create-and-sell-products/best-practices/calendar-artwork-guide
const calendar = {
  'calendar-2027-printed': {
    '10.8" x 8.4"': [
      [3454, 2725],
      [148, 243, 3307, 2580],
      [147, 145, 3306, 2482],
    ],
  },
  'wall-calendar-2027-printed': {
    '8.26" x 11.69"': [
      [3772, 5250],
      [295, 291, 3473, 5084],
      [296, 289, 3476, 2481],
    ],
    '11" x 17"': [
      [3772, 5250],
      [296, 289, 3476, 5088],
      [297, 289, 3476, 2481],
    ],
  },
};

// The public placement names don't supply coordinates. Keep these separate
// from measured guides even if a "Safe area" placement exists in Designer.
const placementNotes = {
  'set-of-business-cards-printed': 'Check Safe area on both sides before trimming.',
  'flyers-printed': 'Check Safe area on each side before trimming.',
  'indoor-outdoor-vinyl-banner-printed':
    'Check Safe area and leave clearance for the banner edges.',
  'plastic-yard-sign-printed': 'Check Safe area on each side of the sign.',
  'foam-core-sign-printed': 'Check Safe area before trimming the sign.',
  'coozie-can-cooler-sublimation': 'Designer’s Safe area is slightly raised. Check both sides.',
  'area-rug-sublimation': 'Check Safe area inside the hem.',
  'pet-feeding-mat-sublimation': 'Check Designer’s shaped Safe area for the selected mat.',
  'pet-bowl-sublimation': 'Check Safe area on the curved bowl.',
  'enamel-camp-mug-sublimation': 'Fourthwall support supplies the enamel mug template on request.',
  'knitted-beanie': 'Check the folded cuff and crown in the beanie template.',
};

function checkInDesigner(slug, method) {
  if (placementNotes[slug]) return placementNotes[slug];
  if (/case-for-(iphone|samsung)/.test(slug))
    return 'Check the camera cutout and wrapped edges in Designer.';
  if (slug.includes('kiss-cut'))
    return 'Check the cut around each shape. Leave ¼ in between separate elements.';
  if (/all-over-print/.test(slug) || method === 'ALL_OVER_PRINT')
    return 'Check panel outlines and seams in Designer.';
  if (method === 'EMBROIDERY') return 'Check the stitching boundary in Designer.';
  if (method === 'DRINKWARE') return 'Check the wrap and handle clearance in Designer.';
  return 'Confirm the final boundary in Fourthwall Designer.';
}

// Bounds always refer to trim coordinates. Custom bleed only translates
// the overlay. Never infer a safe zone from a placeholder aspect ratio.
export function safeGuide(detail, size) {
  if (!detail) return null;
  const {
    item: { slug },
    area,
    dimensions,
    method,
  } = detail;
  const note = checkInDesigner(slug, method);
  if (!dimensions)
    return { kind: 'unknown', label: 'No guide', note: 'No published print dimensions. ' + note };
  const { width: w, height: h, ppi } = dimensions;
  const knit = knitGuides[slug]?.[size];
  if (knit && area.key === 'default' && knit[0] === w && knit[1] === h)
    return {
      kind: 'panels',
      label: 'Knit panels',
      path: knit[2],
      note: 'Working panels traced from the manufacturer’s size template. Keep details away from seams and trim.',
    };
  const record = calendar[slug]?.[size];
  if (record && record[0][0] === w && record[0][1] === h) {
    const cover = area.key === 'cover';
    return {
      kind: 'template',
      label: 'Safe area',
      bounds: record[cover ? 1 : 2],
      note:
        'Measured from the manufacturer’s ' +
        (cover ? 'cover' : 'month') +
        ' template. ' +
        (cover
          ? 'Keep important details clear of the binding.'
          : 'Keep important details clear of the date grid and binding.'),
    };
  }
  if (slug === 'die-cut-stickers-sticker' || slug === 'die-cut-magnets-sublimation') {
    const sticker = method === 'STICKER';
    return {
      kind: 'contour',
      label: sticker ? '⅛″ inset' : 'Est. inset',
      distance: ppi / 8,
      estimated: !sticker,
      note:
        (sticker
          ? 'Fourthwall recommends at least ⅛ in inside the artwork edge.'
          : 'Suggested ⅛ in inset. Fourthwall specifies no exact magnet margin.') +
        ' Shading follows the visible artwork. Check the final cut in Designer.',
    };
  }
  // No rectangular approximation represents cutouts or shaped panels.
  if (
    slug === 'pet-feeding-mat-sublimation' ||
    /case-for-(iphone|samsung)/.test(slug) ||
    slug.includes('kiss-cut') ||
    method === 'KNITTING'
  )
    return { kind: 'unknown', label: 'Check shape', note };
  const inset = suggestedInset(w, h);
  return {
    kind: 'estimate',
    label: 'Est. inset',
    estimated: true,
    bounds: [inset, inset, w - inset, h - inset],
    note:
      'Compusitor suggests 5% of the short side (' +
      Number(inset.toFixed(1)) +
      ' px). Fourthwall gives no exact margin. ' +
      note,
  };
}
