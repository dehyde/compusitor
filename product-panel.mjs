import { createProductPicker } from './product-picker.mjs';
import { usd } from './catalog-filters.mjs';
import {
  products,
  selectionFor,
  areaFormats,
  productArtwork,
  details,
  methodName,
  sizeNote,
} from './products.mjs';
import { artboardSize, ratio } from './artboard.mjs';
import { createAreaTray } from './area-tray.mjs';
import { createTransfer } from './transfer.mjs';

const $ = (id) => document.getElementById(id);
function setOptions(select, entries, chosen) {
  select.replaceChildren(...entries.map(([name, key]) => new Option(name, key)));
  select.value = chosen;
  select.disabled = entries.length < 2;
}
// Keep every catalog level aligned with the full breadcrumb, even when
// a mobile keyboard changes the usable viewport.
function createDropdowns(onClose) {
  let current = null;
  const viewport = window.visualViewport;
  const observer = new ResizeObserver(position);
  function position() {
    if (!current) return;
    const { anchor, menu } = current;
    const origin = anchor.closest('#product-actions') ?? anchor;
    const rect = origin.getBoundingClientRect();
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
        '.catalog-page:not([inert]) button:not([hidden],.product-description), #variants button',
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
  const size = $('product-size'),
    colorTrigger = $('color-choice');
  let lastSelection = null;
  const menus = createDropdowns((menu) => {
    if (menu === transfer) delivery.clearForm();
    if (menu === panel) {
      $('send').setAttribute('aria-expanded', 'false');
      $('catalog').replaceChildren();
    }
  });
  const close = () => menus.close();
  const renderAreas = createAreaTray(update);
  const delivery = createTransfer(getState, menus);
  const picker = createProductPicker({
    getState,
    change,
    closeEditors,
    mobileLayout,
    openSize,
    icon,
    menus,
    choose,
    send,
  });
  function send() {
    if (menus.is(transfer)) {
      menus.close(true);
      return;
    }
    if (!getState().product) {
      picker.openForSend();
      return;
    }
    closeEditors();
    menus.show(transfer, $('send'));
    delivery.open();
  }
  $('send').onclick = send;
  $('fw-alternatives').onclick = () => {
    close();
    picker.openAlternatives();
  };
  $('fw-edit-size').onclick = () => {
    close();
    openSize();
  };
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
  for (const el of [
    ...$('product-actions').querySelectorAll('button'),
    colorTrigger,
    $('bleed-control'),
  ]) {
    el.onkeydown = (e) => {
      if (e.key === 'ArrowDown' && el.getAttribute('aria-expanded') !== 'true') {
        e.preventDefault();
        e.stopPropagation();
        el.click();
      }
    };
  }
  function choose(item, opts) {
    lastSelection = null;
    change({ product: selectionFor(item, opts) });
  }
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
  function render() {
    const state = getState(),
      product = state.product,
      flat = state.mode === 'flat';
    const d = details(product);
    delivery.render(flat ? d : null);
    $('product-actions').hidden = $('send').hidden = !flat;
    $('artboard-title').hidden = flat;
    $('send').setAttribute('aria-controls', d ? 'transfer' : 'catalog-menu');
    $('product-method').hidden = !flat || !d;
    $('print').style.backgroundColor = (flat && d?.background) || '';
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
    picker.render(state, d);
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
    ]);
    const sizes = color?.sizes ?? [];
    const formats = areaFormats(region, sizes);
    const current = formats.find((entry) => entry.size === product.size);
    const ratioInPicker = !!current?.physical && sizes.length > 1;
    renderAreas(state, d, ratioInPicker);
    if (lastSelection === key) return;
    lastSelection = key;
    $('product-name').textContent = item.name;
    const art = productArtwork(state);
    const cents = item.baseCosts[product.size];
    const cost = cents == null ? '' : usd(cents) + ' base cost';
    $('transfer-detail').textContent = [
      methodName(technique),
      sizes.length > 1 || !/^one size$/i.test(product.size) ? product.size : '',
      region?.name,
      item.colors.length > 1 || background ? color?.name : '',
      art.width + ' × ' + art.height + (art.provisional ? ' px artwork' : ' px'),
      cost,
    ]
      .filter(Boolean)
      .join(' · ');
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
      cost,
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
      const label = d.interior
        ? 'Interior color'
        : background
          ? 'Product color'
          : d.trimOnly
            ? 'Trim color'
            : 'Variant';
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

    $('send').title = 'Send ' + item.name + ' to Fourthwall';
  }
  return { render, close };
}
