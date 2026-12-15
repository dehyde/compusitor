import {
  products,
  selectionFor,
  areaFormats,
  templateURL,
  details,
  methodName,
  sizeNote,
} from './products.mjs';
import { artboardSize, matchingPreset, ratio } from './artboard.mjs';
import { createAreaTray } from './area-tray.mjs';
import { downloadProduct, artworkPNG } from './save-panel.mjs';

const $ = (id) => document.getElementById(id);
const catalog = Array.from(products.values()).sort((a, b) => a.name.localeCompare(b.name));
const families = [...new Set(catalog.map((p) => p.category))].sort();
const byFamily = new Map(
  families.map((name) => [name, catalog.filter((p) => p.category === name)]),
);
function familyName(key) {
  if (key === 'screen') return 'Screen';
  if (key === 'custom') return 'Custom';
  const name = key.split('/')[1];
  return name === 'Hats' ? 'Hats & caps' : (name ?? 'Other accessories');
}
function addFamilies(select) {
  let group;
  for (const family of families) {
    const [parent] = family.split('/');
    if (group?.label !== parent) {
      group = document.createElement('optgroup');
      group.label = parent;
      select.append(group);
    }
    group.append(new Option(familyName(family), family));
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
    if (!contains(e.target)) close();
  });
  document.addEventListener('focusin', (e) => {
    if (!contains(e.target)) close();
  });
  document.addEventListener('keydown', (e) => {
    if (!current) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      close(true);
      return;
    }
    if (!['ArrowDown', 'ArrowUp'].includes(e.key) || e.target.tagName === 'SELECT') return;
    const buttons = [
      ...current.menu.querySelectorAll(
        '#catalog button,#variants button,#family-list button:not([hidden])',
      ),
    ];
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

export function createProductPanel({
  getState,
  change,
  closeEditors,
  mobileLayout,
  openSize,
  icon,
}) {
  const panel = $('catalog-menu'),
    colorMenu = $('color-menu'),
    transfer = $('transfer');
  const family = $('family'),
    category = $('category'),
    method = $('method');
  const search = $('product-search'),
    list = $('catalog'),
    familyMenu = $('family-menu'),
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
      $('send').setAttribute('aria-expanded', 'false');
      list.replaceChildren();
    }
  });
  const close = () => menus.close();
  const renderAreas = createAreaTray(update);
  let pendingFamily = '',
    lastProduct = '',
    currentFamily = '';
  addFamilies(category);
  function familyThumb(key) {
    const group = byFamily.get(key);
    if (group) {
      const item =
        group.find((x) => x.thumbnail && x.colors.length && x.areas.length) ??
        group.find((x) => x.thumbnail) ??
        group[0];
      return thumb(item);
    }
    const el = document.createElement('span');
    el.className = 'thumbnail';
    el.innerHTML = icon(key === 'custom' ? 'frame' : 'ratio');
    return el;
  }
  function buildFamilies() {
    let section = '';
    for (const key of ['screen', 'custom', ...families]) {
      const parent = byFamily.has(key) ? key.split('/')[0] : '';
      if (parent !== section) {
        const heading = document.createElement('strong');
        heading.textContent = section = parent;
        $('family-list').append(heading);
      }
      const button = document.createElement('button');
      button.dataset.family = key;
      button.append(familyThumb(key), familyName(key));
      $('family-list').append(button);
    }
  }
  function filterFamilies() {
    const query = $('family-search').value.trim().toLowerCase();
    const list = $('family-list');
    let heading,
      count = 0;
    for (const el of list.children) {
      if (!el.dataset.family) {
        heading = el;
        el.hidden = true;
      } else {
        el.hidden = !(el.dataset.family + ' ' + el.textContent).toLowerCase().includes(query);
        if (!el.hidden) {
          count++;
          if (heading) heading.hidden = false;
        }
        el.setAttribute('aria-pressed', String(el.dataset.family === currentFamily));
      }
    }
    $('family-empty').hidden = !!count;
    list.scrollTop = 0;
    menus.position();
  }
  $('family-search').oninput = filterFamilies;
  family.onclick = () => {
    if (menus.is(familyMenu)) {
      menus.close(true);
      return;
    }
    closeEditors();
    if (!$('family-list').children.length) buildFamilies();
    $('family-search').value = '';
    filterFamilies();
    menus.show(familyMenu, family);
    (mobileLayout.matches ? familyMenu : $('family-search')).focus({ preventScroll: true });
  };
  function syncFamily(state, d) {
    const custom = state.customSize || (state.trim && !matchingPreset(artboardSize(state)));
    const key = pendingFamily || d?.item.category || (custom ? 'custom' : 'screen');
    if (currentFamily !== key) {
      currentFamily = key;
      $('family-label').textContent = familyName(key);
      family.setAttribute('aria-label', 'Product family, ' + familyName(key));
      $('family-thumb').replaceChildren(familyThumb(key));
    }
    const group = byFamily.get(key);
    const single = group?.length === 1;
    const header = $('canvas-header');
    header.dataset.view = group ? (pendingFamily ? 'choosing' : 'product') : key;
    // A chosen product has its own photo. The family menu keeps all of its images.
    $('family-thumb').hidden = !!d && !single;
    $('single-product').hidden = !single;
    if (single) {
      $('single-product').title = group[0].name;
      $('single-product').textContent = group[0].name;
    }
    trigger.hidden = !group || single;
    $('product-label').textContent = d?.item.name ?? 'Choose product';
    $('product-thumb').hidden = !d;
    $('format-picker').hidden = !!group || key === 'custom';
  }
  function methods() {
    const scope = byFamily.get(category.value) ?? catalog;
    const keys = [...new Set(scope.map((p) => p.method))].sort();
    method.replaceChildren(
      new Option('All methods', ''),
      ...keys.map((key) => new Option(methodName(key), key)),
    );
    method.hidden = keys.length <= 1;
  }
  function appendPage() {
    for (const item of filtered.slice(shown, shown + 24)) {
      const button = document.createElement('button');
      const caption = document.createElement('span'),
        label = document.createElement('small');
      button.dataset.product = item.id;
      button.setAttribute('aria-pressed', String(item.id === getState().product?.id));
      caption.textContent = item.name;
      const technique = methodName(item.method);
      const variants = !item.colors.length
        ? 'Unavailable'
        : item.colors.length === 1
          ? item.colors[0].name
          : item.colors.length + ' colors';
      label.textContent =
        technique.toLowerCase() === variants.toLowerCase()
          ? technique
          : technique + ' · ' + variants;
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
    if (!filtered.length) list.textContent = 'No matching products. Try a different search.';
    shown = 0;
    appendPage();
    menus.position();
  }
  $('more-products').onclick = appendPage;
  search.oninput = method.onchange = filter;
  category.onchange = () => {
    methods();
    filter();
  };
  function positionSend() {
    const target = mobileLayout.matches ? $('canvas-header') : document.querySelector('.intro');
    target.append($('send'));
  }
  positionSend();
  mobileLayout.addEventListener('change', positionSend);
  function openCatalog(send) {
    if (menus.is(panel)) {
      menus.close(true);
      return;
    }
    closeEditors();
    sendAfterSelection = send;
    category.value = byFamily.has(currentFamily) ? currentFamily : '';
    category.hidden = !!category.value;
    methods();
    search.value = '';
    filter();
    menus.show(panel, send ? $('send') : trigger);
    (mobileLayout.matches ? panel : search).focus({ preventScroll: true });
  }
  trigger.onclick = () => openCatalog(false);
  function send() {
    if (menus.is(transfer)) {
      menus.close(true);
      return;
    }
    if (!getState().product || pendingFamily) {
      openCatalog(true);
      return;
    }
    closeEditors();
    menus.show(transfer, $('send'));
    // Open synchronously within the user gesture. The browser may block
    // a second tab if we wait for PNG encoding before following the link.
    $('product-link').click();
    prepareFiles();
  }
  $('send').onclick = send;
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
  for (const el of [family, trigger, colorTrigger, $('bleed-control')]) {
    el.onkeydown = (e) => {
      if (e.key === 'ArrowDown' && el.getAttribute('aria-expanded') !== 'true') {
        e.preventDefault();
        e.stopPropagation();
        el.click();
      }
    };
  }
  $('family-list').onclick = (e) => {
    const value = e.target.closest('[data-family]')?.dataset.family;
    if (!value) return;
    menus.close(true);
    pendingFamily = '';
    const state = getState();
    if (value === 'screen' || value === 'custom') {
      const { w, h, ppi } = artboardSize(state);
      if (state.product || value !== currentFamily || value === 'custom')
        change({
          product: null,
          colorTarget: 'screen',
          customSize: value === 'custom',
          trim: value === 'custom' ? { width: w, height: h, ppi } : null,
          bleedMm: 0,
        });
      else render();
      if (value === 'custom') openSize();
      return;
    }
    const group = byFamily.get(value);
    if (details(state.product)?.item.category !== value) {
      if (group.length === 1) {
        choose(group[0], {});
        return;
      }
      pendingFamily = value;
    }
    lastSelection = null;
    render();
    if (!trigger.hidden) trigger.focus({ preventScroll: true });
  };
  function choose(item, opts) {
    pendingFamily = '';
    lastSelection = null;
    change({ product: selectionFor(item, opts) });
  }
  list.onclick = (e) => {
    const id = e.target.closest('[data-product]')?.dataset.product;
    if (!id) return;
    const existing = getState().product;
    const autoSend = sendAfterSelection;
    menus.close(true);
    choose(products.get(id), existing?.id === id ? existing : {});
    if (autoSend) send();
  };
  function update(patch) {
    const product = getState().product;
    choose(products.get(product.id), { ...product, ...patch });
  }
  size.onchange = () => update({ size: size.value });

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
  const download = $('download-product');
  async function prepareFiles() {
    if (download.disabled) return;
    const key = lastSelection;
    const report = (text) => {
      if (key === lastSelection) message.textContent = text;
    };
    download.disabled = true;
    try {
      await downloadProduct(getState(), report);
    } catch {
      report('The package could not be prepared. Export each print area separately.');
    } finally {
      download.disabled = false;
    }
  }
  download.onclick = prepareFiles;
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
      flat = state.mode === 'flat';
    if (lastProduct !== product?.id) {
      lastProduct = product?.id;
      pendingFamily = '';
    }
    const d = pendingFamily ? null : details(product);
    $('product-actions').hidden = $('send').hidden = !flat;
    $('artboard-title').hidden = flat;
    $('send').setAttribute('aria-controls', d ? 'transfer' : 'catalog-menu');
    $('product-method').hidden = !flat || !d;
    $('print').style.backgroundColor = (flat && details(product)?.background) || '';
    if (!flat || !d) {
      $('fixed-ratio').hidden = true;
      renderAreas(state, null);
      $('product-options').hidden = true;
    }
    if (!flat) {
      close();
      lastSelection = null;
      $('canvas-header').dataset.view = 'cube';
      $('format-picker').hidden = false;
      return;
    }
    syncFamily(state, d);
    trigger.title = d ? 'Change product · ' + d.item.name : 'Choose a Fourthwall product';
    trigger.setAttribute('aria-label', trigger.title);
    if (!d) {
      $('send').title = 'Select a Fourthwall product';
      if (menus.is(colorMenu) || menus.is(transfer)) close();
      lastSelection = null;
      return;
    }
    const { item, color, method: technique, area: region, background } = d;
    const { width, height, w, h, ppi } = artboardSize(state);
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
    const sizes = color?.sizes ?? [];
    const formats = areaFormats(region, sizes);
    const current = formats.find((entry) => entry.size === product.size);
    const ratioInPicker = !!current?.physical && sizes.length > 1;
    renderAreas(state, d, ratioInPicker);
    if (lastSelection === key) return;
    lastSelection = key;
    $('product-name').textContent = item.name;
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
    const sizeLabel = ratioInPicker ? 'Size and ratio' : 'Size';
    size.setAttribute('aria-label', sizeLabel);
    $('size-label').hidden = ratioInPicker;
    // On narrow screens the ratio can wrap under the physical dimensions.
    // Keep one native selector and its full option names for assistive technology.
    $('physical-size').hidden = !ratioInPicker;
    if (ratioInPicker) {
      $('size-value').textContent = product.size.replace(' x ', ' × ');
      $('size-ratio').textContent = state.customSize ? ratio(w, h) : current.ratio;
    }
    $('fixed-ratio').hidden =
      ratioInPicker || item.areas.length > 1 || (!d.dimensions && !state.customSize);
    $('fixed-ratio').textContent = ratio(w, h);
    $('product-method').textContent = [
      methodName(technique),
      sizes.length === 1 && !/^one size$/i.test(product.size) ? product.size : '',
      item.colors.length === 1 && background ? color.name : '',
    ]
      .filter(Boolean)
      .join(' · ');
    $('size-options').hidden = sizes.length < 2;
    $('product-background').hidden = item.colors.length < 2;
    $('product-options').hidden = sizes.length < 2 && item.colors.length < 2;
    const options = formats.map((entry) => {
      const label = entry.size.replace(' x ', ' × ');
      const suffix =
        entry.physical && entry.ratio
          ? ' · ' + (entry.preview ? 'Preview ' : '') + entry.ratio
          : '';
      return [label + suffix, entry.size];
    });
    setOptions(size, options, product.size);
    size.title = [sizeLabel, size.selectedOptions[0]?.text].filter(Boolean).join(' · ');
    if (color) {
      const label = background ? 'Background' : d.trimOnly ? 'Trim color' : 'Variant';
      $('color-value').textContent = color.name.replace(/^All-Over Print \((.+)\)$/i, '$1');
      $('product-dot').style.backgroundColor = color.hex;
      colorTrigger.title = label + ' · ' + color.name + ' · ' + color.hex.toUpperCase();
      colorTrigger.setAttribute('aria-label', colorTrigger.title);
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
    const note =
      d.dimensions && Math.abs(state.bleedMm - d.dimensions.bleedMm) > 0.0001
        ? 'Custom bleed applied. Check the final size in the Fourthwall designer.'
        : sizeNote(d, state);
    $('product-method').title = $('product-method').textContent + ' · ' + note;
    $('product-note').textContent =
      (!color ? 'No available variants. ' : '') +
      (background ? 'The product shows through transparent areas in the file. ' : '') +
      note;

    $('product-link').href = templateURL(item);
    const count = state.otherAreas.length + 1;
    $('download-title').textContent = count > 1 ? 'Download ZIP' : 'Download PNG';
    $('send').title =
      'Open ' +
      item.name +
      ' and download ' +
      (count > 1 ? count + ' print areas' : 'the print file');
    $('send-note').textContent =
      'Upload the downloaded artwork in Fourthwall. Check the color, size and placement before saving.';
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
    if (canSend)
      draft.textContent =
        'Create hidden product with ' +
        (region.name === 'Default' ? 'this print' : region.name + ' only');
  }
  return { render, close };
}
