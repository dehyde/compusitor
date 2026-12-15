import {
  products,
  selectionFor,
  selectionPatch,
  details,
  methodName,
  sizeNote,
} from './products.mjs';
import { artboardSize, matchingPreset } from './artboard.mjs';
import { exportArtwork, artworkPNG } from './save-panel.mjs';

const $ = (id) => document.getElementById(id);
const catalog = Array.from(products.values()).sort((a, b) => a.name.localeCompare(b.name));
const families = [...new Set(catalog.map((p) => p.category))].sort();
function addFamilies(select) {
  let group;
  for (const family of families) {
    const [parent, name] = family.split('/');
    if (group?.label !== parent) {
      group = document.createElement('optgroup');
      group.label = parent;
      select.append(group);
    }
    group.append(new Option(name === 'Hats' ? 'Hats & caps' : (name ?? 'Other'), family));
  }
}
function thumb(item) {
  const box = document.createElement('span');
  box.className = 'thumbnail';
  box.textContent = item.name.slice(0, 1);
  if (item.thumbnail) {
    const img = new Image();
    img.alt = '';
    img.loading = 'lazy';
    img.referrerPolicy = 'no-referrer';
    img.onerror = () => img.remove();
    img.src = item.thumbnail;
    box.append(img);
  }
  return box;
}
function setOptions(select, entries, chosen) {
  select.replaceChildren(...entries.map(([name, key]) => new Option(name, key)));
  select.value = chosen;
  select.disabled = entries.length < 2;
}
export function createProductPanel({ getState, change, closeEditors, mobileLayout, openSize }) {
  const panel = $('product-dialog'),
    family = $('family'),
    category = $('category'),
    method = $('method');
  const search = $('product-search'),
    list = $('catalog'),
    area = $('area'),
    size = $('product-size');
  const scroll = panel.querySelector('.product-scroll');
  let sending = false,
    browsing = false,
    direct = false,
    filtered = [],
    shown = 0;
  let lastSelection = null;
  addFamilies(family);
  addFamilies(category);
  for (const key of [...new Set(catalog.map((p) => p.method))].sort())
    method.add(new Option(methodName(key), key));
  function appendPage() {
    for (const item of filtered.slice(shown, shown + 24)) {
      const button = document.createElement('button');
      const caption = document.createElement('span'),
        label = document.createElement('small');
      button.dataset.product = item.id;
      button.setAttribute('aria-pressed', String(item.id === getState().product?.id));
      caption.textContent = item.name;
      label.textContent =
        methodName(item.method) +
        ' · ' +
        (!item.colors.length
          ? 'Unavailable'
          : item.colors.length === 1
            ? item.colors[0].name
            : item.colors.length + ' colors');
      caption.append(label);
      button.append(thumb(item), caption);
      list.append(button);
    }
    shown = list.children.length;
    $('more-products').hidden = shown >= filtered.length;
  }
  function filter() {
    const terms = search.value.toLowerCase().trim().split(/\s+/);
    filtered = catalog.filter((item) => {
      if (category.value && item.category !== category.value) return false;
      if (method.value && item.method !== method.value) return false;
      const words = [
        item.category,
        item.name,
        item.brand,
        methodName(item.method),
        item.category.endsWith('Hats') ? 'caps' : '',
      ]
        .join(' ')
        .toLowerCase();
      return terms.every((t) => words.includes(t));
    });
    scroll.scrollTop = 0;
    list.replaceChildren();
    $('product-count').textContent =
      filtered.length + ' product' + (filtered.length === 1 ? '' : 's');
    if (!filtered.length) list.textContent = 'No matching products. Try another family or method.';
    shown = 0;
    appendPage();
  }
  $('more-products').onclick = appendPage;
  search.oninput = method.onchange = filter;
  category.onchange = () => {
    filter();
    render();
  };
  function positionSend() {
    const target = mobileLayout.matches ? $('canvas-header') : document.querySelector('.intro');
    target.append($('send'));
  }
  positionSend();
  mobileLayout.addEventListener('change', positionSend);
  function close() {
    if (panel.open) panel.close();
  }
  function open(browse, send = false, group = '') {
    if (!panel.open) {
      closeEditors();
      document.body.classList.add('product-open');
      $('mobile-product').setAttribute('aria-expanded', 'true');
      // A non-modal sheet keeps the composition live on both layouts.
      panel.show();
    }
    sending = send;
    browsing = browse;
    if (browsing) {
      category.value = group;
      method.value = '';
      search.value = '';
      filter();
    }
    lastSelection = null;
    render();
    $('product-detail').scrollTop = 0;
    if (!mobileLayout.matches && browse) search.focus({ preventScroll: true });
  }
  panel.onclose = () => {
    if (panel.open) return;
    document.body.classList.remove('product-open');
    $('mobile-product').setAttribute('aria-expanded', 'false');
    list.replaceChildren();
    render();
  };
  $('close-product').onclick = $('apply-product').onclick = close;
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') close();
  });
  document.addEventListener('pointerdown', (e) => {
    if (
      panel.open &&
      !panel.contains(e.target) &&
      !e.target.closest('#canvas-header,#send,#mobile-product,#generate,#undo,#redo') &&
      !mobileLayout.matches
    )
      close();
  });
  $('product-choice').onclick = () => open(!getState().product);
  $('mobile-product').onclick = () => (panel.open ? close() : open(!getState().product));
  $('send').onclick = () => open(!getState().product, true);
  $('change-product').onclick = () =>
    open(true, sending, details(getState().product)?.item.category);
  family.onchange = () => {
    const value = family.value;
    if (value === 'screen' || value === 'custom') {
      const state = getState();
      close();
      const { w, h, ppi } = artboardSize(state);
      change({
        product: null,
        colorTarget: 'screen',
        customSize: value === 'custom',
        trim: value === 'custom' ? { width: w, height: h, ppi } : null,
        bleedMm: 0,
      });
      if (value === 'custom') openSize();
    } else open(true, false, value);
  };
  function choose(item, opts) {
    const product = selectionFor(item, opts);
    browsing = false;
    change(selectionPatch(getState().product, product));
  }
  list.onclick = (e) => {
    const id = e.target.closest('[data-product]')?.dataset.product;
    if (!id) return;
    const existing = getState().product;
    choose(products.get(id), existing?.id === id ? existing : {});
    $('product-detail').scrollTop = 0;
  };
  function update(patch) {
    const product = getState().product;
    choose(products.get(product.id), { ...product, ...patch });
  }
  size.onchange = () => update({ size: size.value });
  area.onchange = () => update({ area: area.value });
  $('variants').onclick = (e) => {
    const color = e.target.closest('[data-color]')?.dataset.color;
    if (color) update({ color });
  };
  if (document.querySelector('meta[name="compusitor-account"]')) {
    fetch('/api/fourthwall', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        direct = data?.enabled === true;
        lastSelection = null;
        render();
      })
      .catch(() => {});
  }
  const draft = $('send-draft'),
    message = $('transfer-status');
  $('download-product').onclick = async () => {
    try {
      const state = getState();
      await exportArtwork(state, 'png', details(state.product).item.slug + '-' + state.flatSeed);
      message.textContent = 'PNG prepared. Open Fourthwall and upload the downloaded file.';
    } catch {
      message.textContent = 'Could not encode this size on this device. Try SVG from Export.';
    }
  };
  draft.onclick = async () => {
    const state = structuredClone(getState());
    const key = lastSelection;
    draft.disabled = true;
    message.textContent = 'Preparing your print…';
    try {
      const file = await artworkPNG(state);
      if (lastSelection !== key || !panel.open || !sending) return;
      message.textContent = 'Sending to Fourthwall…';
      const res = await fetch('/api/fourthwall', {
        method: 'POST',
        headers: {
          'Content-Type': 'image/png',
          'X-Composition': encodeURIComponent(JSON.stringify(state.product)),
        },
        body: file,
      });
      const result = await res.json();
      if (key !== lastSelection) return;
      if (!res.ok || !result.id) throw Error();
      message.textContent =
        'Created a hidden product in Fourthwall. Review it in your dashboard before publishing.';
    } catch {
      if (key === lastSelection)
        message.textContent =
          'Could not confirm the transfer. Check your Fourthwall dashboard before trying again.';
    }
  };
  function render() {
    const state = getState(),
      product = state.product,
      d = details(product),
      flat = state.mode === 'flat';
    $('product-actions').hidden = $('mobile-product').hidden = $('send').hidden = !flat;
    $('artboard-title').hidden = flat;
    if (!flat) {
      close();
      return;
    }
    const dimensions = artboardSize(state);
    const custom = state.customSize || (state.trim && !matchingPreset(dimensions));
    family.value =
      panel.open && browsing && category.value
        ? category.value
        : (d?.item.category ?? (custom ? 'custom' : 'screen'));
    const picking = panel.open && browsing && category.value !== d?.item.category;
    $('product-label').textContent = picking
      ? 'Choose product'
      : (d?.item.name ?? 'Choose product');
    $('product-choice').setAttribute('aria-expanded', String(panel.open));
    $('product-choice').setAttribute(
      'aria-label',
      d ? 'Product settings for ' + d.item.name : 'Choose a Fourthwall product',
    );
    $('product-choice').title = d
      ? 'Product settings · ' + d.item.name
      : 'Choose a Fourthwall product';
    $('product-dot').hidden = picking || !d?.color;
    $('product-dot').style.background = d?.color?.hex ?? '';
    $('print').style.backgroundColor = d?.background ?? '';
    if (!panel.open) return;
    if (!d && !browsing) {
      open(true, sending);
      return;
    }
    $('product-heading').textContent = browsing
      ? 'Fourthwall catalog'
      : sending
        ? 'Send to Fourthwall'
        : 'Fourthwall product';
    $('browse-products').hidden = !browsing;
    $('product-detail').hidden = browsing;
    if (browsing) return;
    const { item, color, method: technique, area: region, background } = d;
    const { width, height, ppi } = dimensions;
    const key = JSON.stringify([product, width, height, ppi, state.flatSeed, sending, direct]);
    if (lastSelection === key) return;
    lastSelection = key;
    $('product-name').textContent = item.name;
    $('product-method').textContent = [item.brand, methodName(technique)]
      .filter(Boolean)
      .join(' · ');
    if ($('product-thumb').dataset.id !== item.id) {
      $('product-thumb').replaceChildren(thumb(item));
      $('product-thumb').dataset.id = item.id;
    }
    setOptions(size, color ? color.sizes.map((s) => [s, s]) : [['Unavailable', '']], product.size);
    setOptions(
      area,
      region ? item.areas.map((a) => [a.name, a.key]) : [['Check designer', '']],
      product.area,
    );
    $('product-background').hidden = !color;
    if (color) {
      $('color-label').textContent = background
        ? 'Background'
        : d.trimOnly
          ? 'Trim color'
          : 'Variant';
      $('color-value').textContent = color.name + ' · ' + color.hex.toUpperCase();
      const variants = $('variants');
      if (variants.dataset.id !== item.id) {
        variants.dataset.id = item.id;
        variants.replaceChildren(
          ...item.colors.map((c) => {
            const b = document.createElement('button');
            b.dataset.color = c.name;
            b.title = c.name + ' · ' + c.hex;
            b.style.setProperty('--swatch', c.hex);
            b.setAttribute('aria-label', c.name);
            return b;
          }),
        );
      }
      for (const b of variants.children)
        b.setAttribute('aria-pressed', String(b.dataset.color === color.name));
    }
    $('product-pixels').textContent =
      (!d.dimensions && !state.customSize ? 'Preview · ' : '') +
      width +
      ' × ' +
      height +
      ' px · ' +
      ppi +
      ' ppi · ' +
      (state.bleedMm ? Number(state.bleedMm.toFixed(3)) + ' mm bleed' : 'No added bleed');
    const note =
      d.dimensions && Math.abs(state.bleedMm - d.dimensions.bleedMm) > 0.0001
        ? 'Custom bleed applied. Check the final size in the Fourthwall designer.'
        : sizeNote(d, state);
    $('set-product-size').hidden = !!d.dimensions;
    $('set-product-size').onclick = openSize;
    $('product-note').textContent =
      (!color ? 'No available variants. ' : '') +
      (background ? 'The product shows through transparent areas in the file. ' : '') +
      note;
    $('transfer').hidden = !sending;
    $('apply-product').hidden = sending;
    $('product-link').href = 'https://products.fourthwall.com/' + encodeURIComponent(item.slug);
    message.textContent = '';
    const canSend =
      direct &&
      color &&
      region?.region &&
      d.dimensions &&
      width === Math.round(d.dimensions.width + (2 * d.dimensions.bleedMm * ppi) / 25.4) &&
      height === Math.round(d.dimensions.height + (2 * d.dimensions.bleedMm * ppi) / 25.4);
    draft.hidden = !canSend;
    draft.disabled = false;
    $('send-note').textContent = canSend
      ? 'Send the current print, color and size to your shop as a hidden product.'
      : 'Download the PNG, then open this product in Fourthwall to upload it and check placement. This step is manual.';
  }
  return { render, close, open, update };
}
