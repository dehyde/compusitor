import { artboardSize } from './artboard.mjs';
import { printSVG } from './save-panel.mjs';
import { shirt } from './print-study/tee.mjs';

// These are placement studies. Only a rendered image returned by the
// authenticated customization pipeline is labelled a Fourthwall mockup.
export function placementStudy(state, d) {
  const { item, area, background, color } = d;
  const side = area?.key ?? '';
  const fabric = background ?? (d.interior ? '#ffffff' : '#f3f1eb');
  const { w, h } = artboardSize(state);
  // Show only the finished trim. Embed the artwork in an isolated SVG image
  // to keep IDs, transparency and clipping independent from the export.
  const art = printSVG({ ...state, bleedMm: 0 });
  const box = (x, y, width, height) =>
    art.replace(
      /width="\d+" height="\d+"/,
      'x="' +
        x +
        '" y="' +
        y +
        '" width="' +
        width +
        '" height="' +
        height +
        '" preserveAspectRatio="xMidYMid meet"',
    );
  const shape = (body) =>
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 600">' +
    '<defs><linearGradient id="fabric-shade"><stop stop-opacity=".29"/><stop offset=".24" stop-color="white" stop-opacity=".11"/><stop offset=".52" stop-opacity=".02"/><stop offset=".85" stop-opacity=".15"/><stop offset="1" stop-opacity=".38"/></linearGradient></defs>' +
    body +
    '</svg>';
  if (/Hats$/.test(item.category) && /cap|dad hat/i.test(item.name) && /front/.test(side)) {
    const width = Math.min(258, (138 * w) / h);
    return shape(`<defs>
        <path id="crown" d="M81 362 Q77 237 114 185 Q162 116 284 105 H316 Q438 116 486 185 Q523 237 519 362 Q302 297 81 362"/>
        <path id="brim" d="M82 356 Q300 287 518 356 C558 388 595 488 519 483 Q300 398 81 483 C5 488 42 388 82 356"/>
        <path id="seam" d="M43 439 Q46 479 92 456 Q300 379 508 456 Q554 479 557 439"/>
      </defs>
      <ellipse cx="300" cy="108" rx="21" ry="10" fill="${fabric}" stroke="#000" stroke-opacity=".18"/>
      <use href="#crown" fill="${fabric}"/>
      <g fill="none" stroke="#171912" stroke-opacity=".26" stroke-width="2" stroke-dasharray="4 3">
        <path d="M293 108Q147 130 135 347M307 108Q453 130 465 347M296 107V324M304 107V324"/>
      </g>
      <g fill="#161711" fill-opacity=".5" stroke="white" stroke-opacity=".15" stroke-width="3">
        <circle cx="216" cy="161" r="5"/><circle cx="384" cy="161" r="5"/>
      </g>
      ${box(300 - width / 2, 181, width, 131)}
      <use href="#crown" fill="url(#fabric-shade)"/>
      <use href="#brim" fill="${fabric}" stroke="#000" stroke-opacity=".18"/>
      <use href="#brim" fill="url(#fabric-shade)"/>
      <g fill="none" stroke="black" stroke-opacity=".22" stroke-width="1.6" stroke-dasharray="4 3">
        <use href="#seam"/><use href="#seam" y="-10"/><use href="#seam" y="-20"/><use href="#seam" y="-30"/>
      </g>`);
  }
  if (/T-Shirts|Crop Tops/.test(item.category) && /^(front|back)(_|$)/.test(side)) {
    return shirt(art, fabric, side.startsWith('back'), side.includes('large'));
  }
  if (/tote/i.test(item.name) && /front|back/.test(side)) {
    return shape(`<path d="M189 169V121C189 5 411 5 411 121V169" fill="none" stroke="${fabric}" stroke-width="36"/>
      <path d="M189 169V121C189 5 411 5 411 121V169" fill="none" stroke="url(#fabric-shade)" stroke-width="36"/>
      <path id="tote" d="M87 156H513L501 543Q490 562 300 563T99 543Z" fill="${fabric}"/>
      ${box(149, 207, 302, 304)}
      <rect x="92" y="156" width="416" height="32" fill="#000" opacity=".05"/>
      <path d="M88 184H512M170 156L206 184M170 184L206 156M394 156L430 184M394 184L430 156" fill="none" stroke="#444" stroke-opacity=".5" stroke-dasharray="3 2"/>
      <use href="#tote" style="fill:url(#fabric-shade)" opacity=".35"/>`);
  }
  if (/Coffee Mugs/.test(item.category)) {
    // Front view of a wrap. Show its middle portion rather than shrinking
    // the full circumference onto one side of the mug.
    const width = (297 * w) / h;
    return shape(`<defs><clipPath id="cup"><rect x="82" y="126" width="343" height="344" rx="13"/></clipPath></defs>
      <path d="M402 190C607 143 571 406 402 399" stroke="${d.trimOnly ? (color?.hex ?? fabric) : fabric}" fill="none" stroke-width="44"/>
      <rect x="82" y="126" width="343" height="344" rx="13" fill="${fabric}"/>
      <g clip-path="url(#cup)">${box(254 - width / 2, 148, width, 297)}
      <rect x="82" y="126" width="343" height="344" fill="url(#fabric-shade)"/></g>
      <ellipse cx="253" cy="131" rx="168" ry="12" fill="${color?.hex ?? fabric}" stroke="white" stroke-width="5"/>`);
  }
  if (
    /Wall Art|Postcard|Printed Paper Goods|Desk Mats|Flags|Towels|Blankets|Yoga Mats/.test(
      item.category,
    )
  ) {
    const scale = 486 / Math.max(w, h),
      width = w * scale,
      height = h * scale;
    const x = (600 - width) / 2,
      y = (600 - height) / 2;
    const frame = /framed/i.test(item.name) ? (color?.hex ?? '#363731') : null;
    return shape(
      `<rect x="${x}" y="${y}" width="${width}" height="${height}" fill="${fabric}" stroke="${frame ?? 'none'}" stroke-width="30"/>${box(x, y, width, height)}`,
    );
  }
  return null;
}

const $ = (id) => document.getElementById(id);
export function createProductPreview(getState) {
  const toggle = $('preview-toggle'),
    panel = $('product-preview'),
    image = $('mockup-image');
  let active = false,
    detail = null,
    lastURL,
    images = [],
    index = 0,
    timer;
  function clear() {
    clearTimeout(timer);
    if (lastURL) URL.revokeObjectURL(lastURL);
    lastURL = null;
    image.removeAttribute('src');
    $('preview-blank').hidden = true;
  }
  function show() {
    clear();
    panel.hidden = !active;
    toggle.setAttribute('aria-pressed', String(active));
    $('preview-label').textContent = active ? 'Artwork' : 'Preview';
    $('mockup-prev').hidden = $('mockup-next').hidden = images.length < 2;
    if (!active) return;
    const caption = $('preview-caption');
    if (images.length) {
      const img = images[index];
      image.src = img.url;
      caption.textContent = [
        'Fourthwall',
        img.region?.replaceAll('_', ' ') || img.style,
        images.length > 1 ? index + 1 + ' / ' + images.length : '',
      ]
        .filter(Boolean)
        .join(' · ');
    } else {
      const state = getState();
      let svg = placementStudy(state, detail);
      const label = detail.area?.name;
      if (svg) {
        caption.textContent = ['Placement estimate', label === 'Default' ? '' : label]
          .filter(Boolean)
          .join(' · ');
      } else {
        svg = printSVG({ ...state, bleedMm: 0 });
        const blank = $('preview-blank');
        blank.hidden = !detail.item.thumbnail;
        if (!blank.hidden) blank.src = detail.item.thumbnail;
        caption.textContent = blank.hidden
          ? 'Artwork at trim size'
          : 'Catalog photo · Artwork at trim size';
      }
      lastURL = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
      image.src = lastURL;
    }
    image.alt = detail.item.name + ' · ' + caption.textContent;
  }
  image.onerror = () => {
    $('preview-caption').textContent = 'This preview could not load.';
  };
  $('preview-blank').onerror = () => {
    $('preview-blank').hidden = true;
    $('preview-caption').textContent = 'Artwork at trim size';
  };
  toggle.onclick = () => {
    active = !active;
    show();
  };
  for (const [id, step] of [
    ['mockup-prev', -1],
    ['mockup-next', 1],
  ]) {
    $(id).onclick = () => {
      index = (index + step + images.length) % images.length;
      show();
    };
  }
  return {
    render(d, changed) {
      detail = d;
      toggle.hidden = !d;
      if (!d) active = false;
      if (changed || !d) {
        images = [];
        clearTimeout(timer);
        if (active) timer = setTimeout(show, 60);
        else show();
      }
    },
    showImages(next) {
      images = next;
      index = 0;
      active = true;
      show();
      toggle.focus({ preventScroll: true });
    },
  };
}
