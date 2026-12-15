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
// Keep the menu at its control even while the sticky artboard moves or a
// mobile keyboard changes the usable viewport. The canvas never reflows.
function createDropdowns(onClose) {
  let current = null;
  const viewport = window.visualViewport;
  const observer = new ResizeObserver(position);
  function position() {
    if (!current) return;
    const { anchor, menu } = current;
    const rect = anchor.getBoundingClientRect();
    const top = viewport?.offsetTop ?? 0,
      left = viewport?.offsetLeft ?? 0;
    const width = viewport?.width ?? window.innerWidth;
    const height = viewport?.height ?? window.innerHeight;
    const below = top + height - rect.bottom - 13,
      above = rect.top - top - 13;
    const flip = below < Math.min(menu.scrollHeight, 250) && above > below;
    const space = Math.max(110, flip ? above : below);
    menu.style.setProperty('--menu-space', space + 'px');
    menu.style.setProperty('--anchor-width', rect.width + 'px');
    const bounds = menu.getBoundingClientRect();
    menu.style.left =
      Math.max(left + 8, Math.min(rect.left, left + width - bounds.width - 8)) + 'px';
    menu.style.top =
      Math.max(
        top + 6,
        Math.min(
          flip ? rect.top - bounds.height - 5 : rect.bottom + 5,
          top + height - bounds.height - 6,
        ),
      ) + 'px';
  }
  function close(restore = false) {
    if (!current) return;
    const { menu, anchor } = current;
    current = null;
    observer.disconnect();
    anchor.setAttribute('aria-expanded', 'false');
    menu.hidden = true;
    onClose(menu);
    if (restore) anchor.focus({ preventScroll: true });
  }
  function show(menu, anchor) {
    close();
    current = { menu, anchor };
    anchor.setAttribute('aria-expanded', 'true');
    menu.hidden = false;
    observer.observe(anchor);
    observer.observe($('canvas-header'));
    position();
    requestAnimationFrame(position);
  }
  function contains(el) {
    return current && (current.menu.contains(el) || current.anchor.contains(el));
  }
  document.addEventListener('pointerdown', (e) => {
    if (!contains(e.target) && !e.target.closest('#mobile-product')) close();
  });
  document.addEventListener('focusin', (e) => {
    if (!contains(e.target) && !e.target.closest('#mobile-product')) close();
  });
  document.addEventListener('keydown', (e) => {
    if (!current) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      close(true);
      return;
    }
    if (!['ArrowDown', 'ArrowUp'].includes(e.key) || e.target.tagName === 'SELECT') return;
    const buttons = [...current.menu.querySelectorAll('#catalog button,#variants button')];
    if (!buttons.length) return;
    e.preventDefault();
    const i = buttons.indexOf(e.target);
    const step = e.key === 'ArrowDown' ? 1 : -1;
    const next =
      i < 0 ? (step > 0 ? 0 : buttons.length - 1) : (i + step + buttons.length) % buttons.length;
    buttons[next].focus();
  });
  for (const target of [window, viewport]) {
    target?.addEventListener('resize', position);
    target?.addEventListener('scroll', position, { passive: true });
  }
  return { show, close, position, is: (menu) => current?.menu === menu };
}

export function createProductPanel({ getState, change, closeEditors, mobileLayout, openSize }) {
  const panel = $('catalog-menu'),
    colorMenu = $('color-menu'),
    transfer = $('transfer');
  const family = $('family'),
    category = $('category'),
    method = $('method');
  const search = $('product-search'),
    list = $('catalog'),
    area = $('area'),
    size = $('product-size');
  const trigger = $('product-choice'),
    colorTrigger = $('color-choice');
  const scroll = panel.querySelector('.product-scroll');
  let sendAfterSelection = false,
    direct = false,
    filtered = [],
    shown = 0,
    lastSelection = null;
  const menus = createDropdowns((menu) => {
    if (menu === panel) {
      $('mobile-product').setAttribute('aria-expanded', 'false');
      $('send').setAttribute('aria-expanded', 'false');
      list.replaceChildren();
      syncFamily();
    }
  });
  const close = () => menus.close();
  addFamilies(family);
  addFamilies(category);
  for (const key of [...new Set(catalog.map((p) => p.method))].sort())
    method.add(new Option(methodName(key), key));
  function syncFamily() {
    const state = getState();
    const selected = details(state.product)?.item;
    const changedFamily =
      menus.is(panel) && category.value && category.value !== selected?.category;
    $('product-label').textContent = changedFamily
      ? 'Choose product'
      : (selected?.name ?? 'Choose product');
    $('product-thumb').hidden = !selected || !!changedFamily;
    const custom = state.customSize || (state.trim && !matchingPreset(artboardSize(state)));
    family.value =
      menus.is(panel) && category.value
        ? category.value
        : (selected?.category ?? (custom ? 'custom' : 'screen'));
  }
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
    menus.position();
  }
  $('more-products').onclick = appendPage;
  search.oninput = method.onchange = filter;
  category.onchange = () => {
    filter();
    syncFamily();
  };
  function positionSend() {
    const target = mobileLayout.matches ? $('canvas-header') : document.querySelector('.intro');
    target.append($('send'));
  }
  positionSend();
  mobileLayout.addEventListener('change', positionSend);
  function open(browse = true, send = false, group = '') {
    closeEditors();
    close();
    sendAfterSelection = send;
    if (!browse && getState().product) {
      menus.show(transfer, $('send'));
      $('download-product').focus({ preventScroll: true });
      return;
    }
    category.value = group;
    method.value = '';
    search.value = '';
    filter();
    menus.show(panel, trigger);
    syncFamily();
    $('mobile-product').setAttribute('aria-expanded', 'true');
    if (send) $('send').setAttribute('aria-expanded', 'true');
    if (mobileLayout.matches) {
      // Keep the mobile keyboard closed until the user touches search.
      panel.focus({ preventScroll: true });
    } else search.focus({ preventScroll: true });
  }
  function toggleCatalog() {
    if (menus.is(panel)) {
      menus.close(true);
      return;
    }
    open(true, false, details(getState().product)?.item.category ?? '');
  }
  trigger.onclick = $('mobile-product').onclick = toggleCatalog;
  $('send').onclick = () =>
    menus.is(transfer) ? menus.close(true) : open(!getState().product, true);
  function bindMenu(button, menu, focus) {
    button.onclick = () => {
      if (menus.is(menu)) {
        menus.close(true);
        return;
      }
      closeEditors();
      menus.show(menu, button);
      const active = menu.querySelector(focus) ?? menu.querySelector('button');
      active?.focus({ preventScroll: true });
      active?.scrollIntoView({ block: 'nearest' });
    };
  }
  bindMenu(colorTrigger, colorMenu, '[aria-pressed="true"]');
  bindMenu($('bleed-control'), $('bleed-menu'), 'button[aria-pressed="true"]');
  $('custom-bleed').onclick = openSize;
  $('quick-bleed').addEventListener('click', (e) => {
    if (e.target.matches('button')) menus.close(true);
  });
  $('restore-bleed').addEventListener('click', () => menus.close(true));
  $('quick-guide').addEventListener('change', () => menus.close(true));
  for (const el of [trigger, colorTrigger, $('bleed-control')]) {
    el.onkeydown = (e) => {
      if (e.key === 'ArrowDown' && el.getAttribute('aria-expanded') !== 'true') {
        e.preventDefault();
        e.stopPropagation();
        el.click();
      }
    };
  }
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
    change(selectionPatch(getState().product, product));
  }
  list.onclick = (e) => {
    const id = e.target.closest('[data-product]')?.dataset.product;
    if (!id) return;
    const existing = getState().product;
    const send = sendAfterSelection;
    menus.close(true);
    choose(products.get(id), existing?.id === id ? existing : {});
    if (send) open(false, true);
  };
  function update(patch) {
    const product = getState().product;
    choose(products.get(product.id), { ...product, ...patch });
  }
  size.onchange = () => update({ size: size.value });
  area.onchange = () => update({ area: area.value });
  $('variants').onclick = (e) => {
    const color = e.target.closest('[data-color]')?.dataset.color;
    if (color) {
      menus.close(true);
      update({ color });
    }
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
      if (lastSelection !== key || !menus.is(transfer)) return;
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
    $('send').setAttribute('aria-controls', d ? 'transfer' : 'catalog-menu');
    $('product-options').hidden = $('product-specs').hidden = !flat || !d;
    $('format-picker').hidden = flat && !!d;
    $('print').style.backgroundColor = (flat && d?.background) || '';
    if (!flat) {
      close();
      return;
    }
    syncFamily();
    trigger.title = d ? 'Change product · ' + d.item.name : 'Choose a Fourthwall product';
    trigger.setAttribute('aria-label', trigger.title);
    if (!d) {
      if (menus.is(colorMenu) || menus.is(transfer)) close();
      lastSelection = null;
      return;
    }
    const { item, color, method: technique, area: region, background } = d;
    const { width, height, ppi } = artboardSize(state);
    const key = JSON.stringify([
      product,
      width,
      height,
      ppi,
      state.bleedMm,
      state.customSize,
      state.flatSeed,
      direct,
    ]);
    if (lastSelection === key) return;
    lastSelection = key;
    $('product-name').textContent = item.name;
    $('product-method').textContent = methodName(technique);
    $('transfer-detail').textContent = [
      methodName(technique),
      product.size,
      region?.name,
      color?.name,
      width + ' × ' + height + ' px',
    ]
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
    $('product-options').classList.toggle('no-colors', !color);
    if (color) {
      $('color-label').textContent = background
        ? 'Background'
        : d.trimOnly
          ? 'Trim color'
          : 'Variant';
      $('color-value').textContent = color.name;
      $('product-dot').style.backgroundColor = color.hex;
      colorTrigger.title = color.name + ' · ' + color.hex.toUpperCase();
      colorTrigger.setAttribute(
        'aria-label',
        $('color-label').textContent + ', ' + colorTrigger.title,
      );
      const variants = $('variants');
      if (variants.dataset.id !== item.id) {
        variants.dataset.id = item.id;
        variants.replaceChildren(
          ...item.colors.map((c) => {
            const b = document.createElement('button');
            b.dataset.color = c.name;
            b.textContent = c.name;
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
      (!d.dimensions && !state.customSize ? 'Preview · ' : '') + width + ' × ' + height + ' px';
    const note =
      d.dimensions && Math.abs(state.bleedMm - d.dimensions.bleedMm) > 0.0001
        ? 'Custom bleed applied. Check the final size in the Fourthwall designer.'
        : sizeNote(d, state);
    $('product-specs').title = note;
    $('product-specs').classList.toggle('preview-size', !d.dimensions && !state.customSize);
    $('product-note').textContent =
      (!color ? 'No available variants. ' : '') +
      (background ? 'The product shows through transparent areas in the file. ' : '') +
      note;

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
  return { render, close };
}
