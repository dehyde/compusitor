import { safeGuide } from './safe-guides.mjs';

// Two passes approximate distance to the nearest transparent pixel, including
// internal holes. A one-pixel clear border accounts for artwork at the trim.
export function contourDistances(rgba, width, height) {
  const stride = width + 2;
  const distance = new Float32Array(stride * (height + 2));
  for (let y = 1; y <= height; y++) {
    for (let x = 1; x <= width; x++) {
      const i = y * stride + x;
      if (rgba[((y - 1) * width + x - 1) * 4 + 3] < 128) continue;
      distance[i] = Math.min(
        distance[i - 1] + 1,
        distance[i - stride] + 1,
        distance[i - stride - 1] + Math.SQRT2,
        distance[i - stride + 1] + Math.SQRT2,
      );
    }
  }
  for (let y = height; y > 0; y--) {
    for (let x = width; x > 0; x--) {
      const i = y * stride + x;
      distance[i] = Math.min(
        distance[i],
        distance[i + 1] + 1,
        distance[i + stride] + 1,
        distance[i + stride - 1] + Math.SQRT2,
        distance[i + stride + 1] + Math.SQRT2,
      );
    }
  }
  return distance;
}

async function drawContour(overlay, svg, distance, size) {
  const image = new Image();
  const url = URL.createObjectURL(new Blob([svg.outerHTML], { type: 'image/svg+xml' }));
  try {
    image.src = url;
    await image.decode();
    if (!overlay.isConnected) return;
    const scale = Math.min(1, 900 / Math.max(size.width, size.height));
    const w = (overlay.width = Math.round(size.width * scale));
    const h = (overlay.height = Math.round(size.height * scale));
    const ctx = overlay.getContext('2d');
    ctx.drawImage(image, 0, 0, w, h);
    const pixels = ctx.getImageData(0, 0, w, h);
    const d = contourDistances(pixels.data, w, h);
    const limit = distance * scale;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const offset = (y * w + x) * 4;
        const depth = d[(y + 1) * (w + 2) + x + 1];
        const edge = depth > limit - 2;
        pixels.data[offset] = edge ? 0 : 48;
        pixels.data[offset + 1] = edge ? 99 : 186;
        pixels.data[offset + 2] = edge ? 115 : 210;
        pixels.data[offset + 3] = depth > 0 && depth <= limit ? (edge ? 245 : 100) : 0;
      }
    }
    ctx.putImageData(pixels, 0, 0);
  } finally {
    URL.revokeObjectURL(url);
  }
}

// Paint in a sibling of the artwork. SVG, PNG, Gallery and Fourthwall all
// consume just the original artwork, regardless of which guides are visible.
export function showGuide(print, detail, product, size) {
  const $ = (id) => document.getElementById(id);
  $('safe-overlay')?.remove();
  $('safe-options').hidden = !detail;
  if (!detail) return;
  const { width, height, inset, w, h } = size;
  const guide = safeGuide(detail, product.size);
  const mismatch =
    detail.dimensions && (w !== detail.dimensions.width || h !== detail.dimensions.height);
  const available = !mismatch && guide.kind !== 'unknown';
  const label = mismatch ? 'Check size' : guide.label;
  const toggle = $('show-safe');
  toggle.parentElement.hidden = !available;
  $('safe-label').textContent = guide.estimated
    ? 'Show estimated inset'
    : 'Show ' + label.toLowerCase();
  $('safe-hint').textContent = mismatch
    ? 'Reselect the product size to use its current guide.'
    : guide.note;
  const visible = available && toggle.checked;
  $('bleed-status').textContent += ' · ' + (available && !visible ? 'Guide off' : label);
  $('bleed-control').title += ' ' + $('safe-hint').textContent;
  if (!visible) return;
  const overlay = document.createElement(guide.kind === 'contour' ? 'canvas' : 'div');
  overlay.id = 'safe-overlay';
  overlay.dataset.kind = guide.kind;
  overlay.setAttribute('aria-hidden', 'true');
  print.append(overlay);
  if (guide.kind === 'contour') {
    drawContour(overlay, print.firstElementChild, guide.distance, size).catch(() => {
      if (!overlay.isConnected) return;
      overlay.remove();
      $('safe-hint').textContent = 'Could not trace the artwork. ' + guide.note;
      $('bleed-status').textContent = $('bleed-status').textContent.replace(label, 'Check cut');
    });
    return;
  }
  const rect = guide.bounds ?? [0, 0, w, h];
  const [left, top, right, bottom] = rect;
  Object.assign(overlay.style, {
    left: (100 * (left + inset)) / width + '%',
    top: (100 * (top + inset)) / height + '%',
    width: (100 * (right - left)) / width + '%',
    height: (100 * (bottom - top)) / height + '%',
  });
  if (guide.path) {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 ' + w + ' ' + h);
    svg.setAttribute('preserveAspectRatio', 'none');
    const path = document.createElementNS(ns, 'path');
    path.setAttribute('d', 'M0 0H' + w + 'V' + h + 'H0Z' + guide.path);
    path.setAttribute('fill-rule', 'evenodd');
    path.setAttribute('vector-effect', 'non-scaling-stroke');
    svg.append(path);
    overlay.append(svg);
  }
}
