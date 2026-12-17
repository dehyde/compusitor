import { artboardSize } from './artboard.mjs';
import { printSVG } from './save-panel.mjs';
import { shirt } from './print-study/tee.mjs';
import { photoViews } from './mockup-layer.mjs';

// These are placement studies. Only a rendered image returned by the
// authenticated customization pipeline is labelled a Fourthwall mockup.
export function placementStudy(state, d) {
  const { item, area, background, color } = d;
  const side = area?.key ?? '';
  const fabric = background ?? (d.interior ? '#ffffff' : '#f3f1eb');
  const { w, h, ppi } = artboardSize(state);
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
  // For poses without a usable side view, show the correct garment part
  // on a flat illustration. Its print box is scaled from physical inches.
  const inches = (cx, cy, scale, maxWidth, maxHeight) => {
    const factor = Math.min(scale / ppi, maxWidth / w, maxHeight / h);
    return box(cx - (w * factor) / 2, cy - (h * factor) / 2, w * factor, h * factor);
  };
  const panel = (path, print, seams = '') =>
    shape(`
    <path id="piece" fill="${fabric}" stroke="#151817" stroke-opacity=".2" d="${path}"/>
    ${print}
    <use href="#piece" style="fill:url(#fabric-shade)" opacity=".66"/>
    <path d="${seams}" fill="none" stroke="#161814" stroke-opacity=".3" stroke-dasharray="3 3" stroke-width="1.4"/>`);
  if (item.category.startsWith('Apparel/') && /sleeve|wrist/.test(side)) {
    const cuff = side.includes('wrist');
    const long = cuff || /Long Sleeve|Hoodies|Sweatshirts|Jackets/.test(item.category);
    return long
      ? panel(
          'M197 113Q300 -24 403 113L364 552H236Z',
          inches(300, cuff ? 442 : 289, 18, 122, cuff ? 85 : 355),
          'M232 501H368M233 508H367M197 115Q300 182 403 115',
        )
      : panel(
          'M113 237Q300 35 487 237L465 477H135Z',
          inches(300, 337, 36, 259, 204),
          'M134 451H466M135 458H465M113 237Q300 288 487 237',
        );
  }
  if (item.category.endsWith('/Bottoms')) {
    const wearerLeft = !side.includes('right');
    return panel(
      'M150 62H450L485 541H347L300 235L253 541H115Z',
      inches(wearerLeft !== side.includes('back') ? 393 : 207, 291, 12, 87, 254),
      'M147 103H453M118 507H256M344 507H482M300 103V235',
    );
  }
  if (item.category.endsWith('/Hats') && !side.includes('front')) {
    if (side.includes('back'))
      return panel(
        'M80 426Q80 143 300 143Q520 143 520 426H384Q384 308 300 308Q216 308 216 426Z',
        inches(300, 252, 51, 200, 85),
        'M82 395H221M379 395H518M300 148V220',
      );
    const left = side.includes('left');
    return shape(`<g transform="${left ? '' : 'translate(600) scale(-1 1)'}">
      <path d="M44 395L215 354L291 381L133 415Q78 425 44 395" fill="${fabric}"/>
      <path id="sidecap" d="M171 368Q180 145 338 145Q511 145 527 422Q340 363 171 368" fill="${fabric}"/>
      <path d="M338 145L310 375M338 145Q451 180 462 403" fill="none" stroke="#121212" stroke-dasharray="4 3" opacity=".3"/></g>
      ${inches(left ? 389 : 211, 309, 42, 103, 85)}
      <use href="#sidecap" transform="${left ? '' : 'translate(600) scale(-1 1)'}" style="fill:url(#fabric-shade)"/>`);
  }
  if (item.category.endsWith('/Hats') && /bucket/i.test(item.name))
    return panel(
      'M131 170Q300 127 469 170L495 357L562 449Q300 395 38 449L105 357Z',
      inches(300, 263, 46, 288, 117),
      'M105 357Q300 304 495 357',
    );
  if (item.category.endsWith('/Hats') && /beanie/i.test(item.name))
    return panel(
      'M83 500V324Q83 82 300 82T517 324V500Z',
      inches(300, 413, 48, 335, 132),
      'M83 325H517',
    );
  if (/Hoodies|Sweatshirts|Jackets|Long Sleeve Tees/.test(item.category)) {
    const hood = item.category.endsWith('/Hoodies');
    const back = side.includes('back');
    const pocket = side.includes('left') ? 1 : side.includes('right') ? -1 : 0;
    const top = hood ? 162 : 132;
    const height = Math.min(312, (h / ppi) * 17);
    return panel(
      'M231 91L158 122Q94 147 84 265L50 492L128 507L161 306V543H439V306L472 507L550 492L516 265Q506 147 442 122L369 91Q300 144 231 91Z',
      inches(300 + pocket * 75, top + height / 2, 17, 260, 312) +
        (hood
          ? `<path d="M196 105Q207 28 300 28T404 105L300 ${back ? 189 : 148}Z" fill="${fabric}" stroke="#0003"/>`
          : ''),
      'M161 510H439M57 450L133 466M467 466L543 450M161 306L158 122M439 306L442 122',
    );
  }
  if (
    /T-Shirts|Crop Tops|Tank Tops|Polo Shirts|Kids Clothing/.test(item.category) &&
    /chest|embroidery|pocket/.test(side)
  ) {
    const offset = side.includes('right') ? -1 : side.includes('left') || side === 'pocket' ? 1 : 0;
    return panel(
      'M234 48L132 82L19 233L110 285L139 236V551H461V236L490 285L581 233L468 82L366 48Q300 128 234 48Z',
      inches(300 + offset * 78, 192, 18, offset ? 129 : 262, 151),
      'M139 530H461M227 51Q300 145 373 51',
    );
  }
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
  if (
    /T-Shirts|Crop Tops|Polo Shirts|Tank Tops|Kids Clothing/.test(item.category) &&
    /^(front|back)(_|$)/.test(side)
  ) {
    return shirt(art, fabric, side.startsWith('back'), side.includes('large'));
  }
  if (/Face Masks/.test(item.category))
    return panel(
      'M87 207Q300 115 513 207L483 430Q300 516 117 430Z',
      inches(300, 317, 42, 335, 208),
    );
  if (/Pillows/.test(item.category))
    return panel(
      'M72 72Q300 85 528 72Q552 300 528 528Q300 515 72 528Q48 300 72 72Z',
      box(73, 86, 454, 428),
    );
  if (/tote/i.test(item.name) && /default|pocket/.test(side))
    return panel(
      'M83 143H517V556H83Z',
      side === 'pocket' ? box(213, 241, 174, 250) : box(84, 144, 432, 411),
      'M209 238V489H391V238Z',
    );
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
    /Wall Art|Postcard|Printed Paper Goods|Desk Mats|Flags|Towels|Blankets|Yoga Mats|Stickers|Magnets|Notebooks|Laptop Sleeve|Gaming|Home & Living\/Accessories/.test(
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

// Keep all camera styles for the chosen variant, with the active area first.
export function orderedMockups(images, d, size) {
  const same = (a, b) => a?.toLowerCase() === b?.toLowerCase();
  const matches = (i) => same(i.region, d.area?.region) || same(i.region, d.area?.key);
  const seen = new Set();
  return images
    .filter((i) => (!i.color || same(i.color, d.color?.name)) && (!i.size || same(i.size, size)))
    .sort((a, b) => Number(matches(b)) - Number(matches(a)))
    .filter((i) => {
      if (seen.has(i.url)) return false;
      seen.add(i.url);
      return true;
    });
}

export async function getPhoto(d, index) {
  if (index === 0 && (d.item.photoColor ?? d.item.colors[0]?.name) === d.color.name && d.item.photo)
    return d.item.photo;
  const { default: variants } = await import('./catalog-photos.mjs');
  return variants[d.item.id]?.[d.color.name]?.[index] ?? null;
}

export function createProductPreview(getState, onToggle = () => {}) {
  const toggle = $('preview-toggle'),
    panel = $('product-preview'),
    image = $('mockup-image'),
    blank = $('preview-blank'),
    layers = $('preview-layers'),
    viewport = $('preview-images'),
    caption = $('preview-caption'),
    prev = $('mockup-prev'),
    next = $('mockup-next');
  let active = false,
    detail,
    images = [],
    index = 0,
    preferred = 0,
    views = [],
    lastURL,
    timer,
    revision = 0,
    identity = '',
    failed = false;
  function clear() {
    if (lastURL) URL.revokeObjectURL(lastURL);
    lastURL = null;
    image.removeAttribute('src');
    blank.hidden = true;
    layers.style.transform = '';
    layers.classList.remove('on-photo');
  }
  function setSVG(svg) {
    if (lastURL) URL.revokeObjectURL(lastURL);
    lastURL = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
    image.src = lastURL;
  }
  function label(text) {
    prev.hidden = next.hidden = views.length < 2;
    caption.textContent = [text, views.length > 1 ? index + 1 + ' / ' + views.length : '']
      .filter(Boolean)
      .join(' · ');
    image.alt = detail.item.name + ' · ' + caption.textContent;
  }
  function fallback() {
    clear();
    const state = getState();
    const study = placementStudy(state, detail);
    views = [];
    index = 0;
    setSVG(study ?? printSVG({ ...state, bleedMm: 0 }));
    const area = detail.area?.name;
    label(
      study
        ? ['Placement estimate', area === 'Default' ? '' : area].filter(Boolean).join(' · ')
        : 'Artwork only · No local placement for this view',
    );
  }
  async function show() {
    const ticket = ++revision;
    clearTimeout(timer);
    panel.hidden = !active;
    toggle.setAttribute('aria-pressed', String(active));
    $('preview-label').textContent = active ? 'Artwork' : 'Preview';
    if (!active) {
      clear();
      return;
    }
    const state = getState();
    views = images.length ? images : photoViews(detail, state.product.size);
    // Local estimates often have fewer angles. Don't let that temporary
    // fallback overwrite the user's position in the Fourthwall gallery.
    index = Math.max(0, Math.min(preferred, views.length - 1));
    const view = views[index];
    if (!view) return fallback();
    if (images.length) {
      clear();
      image.src = view.url;
      const area = detail.item.areas.find((a) => a.region === view.region);
      label(
        ['Fourthwall', area?.name === 'Default' ? '' : area?.name, view.style?.replaceAll('_', ' ')]
          .filter(Boolean)
          .join(' · '),
      );
      return;
    }
    if (blank.hidden) label('Loading preview…');
    try {
      const photo = await getPhoto(detail, view.photo);
      if (ticket !== revision) return;
      if (!photo) return fallback();
      if (blank.src !== photo) {
        clear();
        blank.src = photo;
      }
      await blank.decode();
      if (ticket !== revision) return;
      if (Math.abs(blank.naturalWidth / blank.naturalHeight - 0.75) > 0.005) return fallback();
      blank.hidden = false;
      blank.style.transform = view.mirror ? 'scaleX(-1)' : '';
      layers.classList.add('on-photo');
      layers.style.transform = '';
      if (view.focus) {
        const [x, y, scale] = view.focus;
        layers.style.transform = `scale(${scale}) translate(${((60 - x) * 100) / 120}%,${((80 - y) * 100) / 160}%)`;
      }
      setSVG(view.draw(printSVG({ ...state, bleedMm: 0 })));
      label('Placement estimate · ' + view.name);
    } catch {
      if (ticket === revision) fallback();
    }
  }
  image.onerror = () => {
    if (!active || !image.hasAttribute('src')) return;
    if (images.length) {
      images.splice(index, 1);
      if (!images.length) {
        index = 0;
        failed = true;
        $('preview-status').textContent =
          'Fourthwall images could not load. Open the saved design in Send.';
        $('preview-actions').hidden = false;
        $('preview-render').hidden = true;
      }
      show();
    } else label('This preview could not load.');
  };
  toggle.onclick = () => {
    active = !active;
    show();
    onToggle(active);
  };
  function step(delta) {
    if (views.length < 2) return;
    preferred = (index + delta + views.length) % views.length;
    show();
  }
  prev.onclick = () => step(-1);
  next.onclick = () => step(1);
  for (const el of [toggle, panel])
    el.addEventListener('keydown', (e) => {
      if (active && views.length > 1 && ['ArrowLeft', 'ArrowRight'].includes(e.key)) {
        e.preventDefault();
        e.stopPropagation();
        step(e.key === 'ArrowLeft' ? -1 : 1);
      }
    });
  let pointer,
    lastWheel = -Infinity;
  viewport.onpointerdown = (e) => {
    if (e.isPrimary && views.length > 1) {
      pointer = { x: e.clientX, y: e.clientY };
      viewport.setPointerCapture(e.pointerId);
    }
  };
  viewport.onpointercancel = () => {
    pointer = null;
  };
  viewport.onpointerup = (e) => {
    if (!pointer || !e.isPrimary) return;
    const dx = pointer.x - e.clientX,
      dy = pointer.y - e.clientY;
    pointer = null;
    if (Math.abs(dx) > Math.max(30, Math.abs(dy))) step(Math.sign(dx));
  };
  viewport.addEventListener(
    'wheel',
    (e) => {
      const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      if (views.length < 2 || e.ctrlKey || !delta) return;
      e.preventDefault();
      if (e.timeStamp - lastWheel > 350) {
        step(Math.sign(delta));
        lastWheel = e.timeStamp;
      }
    },
    { passive: false },
  );

  return {
    get active() {
      return active;
    },
    render(d, changed) {
      detail = d;
      toggle.hidden = !d;
      if (!d) active = false;
      if (!changed && d) return;
      ++revision;
      images = [];
      failed = false;
      const product = getState().product;
      const key = JSON.stringify([product?.id, product?.area]);
      if (identity !== key || !d) {
        identity = key;
        preferred = index = 0;
        clear();
      }
      clearTimeout(timer);
      if (active) timer = setTimeout(show, 60);
      else show();
    },
    controls(button, note, disabled) {
      if (failed) return;
      $('preview-actions').hidden = !button && !note;
      const action = $('preview-render');
      action.hidden = !button;
      action.textContent = button;
      action.disabled = disabled;
      $('preview-status').textContent = note;
    },
    showImages(next, open) {
      images = orderedMockups(next, detail, getState().product.size);
      if (!images.length) return false;
      failed = false;
      if (open) active = true;
      show();
      if (open) toggle.focus({ preventScroll: true });
      return true;
    },
  };
}
