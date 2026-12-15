import { products, productSupport, methodName } from './products.mjs';
import { artboardSize, matchingPreset } from './artboard.mjs';
import {
  audienceOf,
  audiences,
  costLabel,
  createCatalogFilters,
  matchingSelection,
  productCount,
  usd,
} from './catalog-filters.mjs';

const $ = (id) => document.getElementById(id);
export const tiers = {
  full: ['Full', 'Automatic sizing, upload and placement for every print area and size.'],
  partial: ['Partial', 'Some print areas or sizes require manual placement.'],
  sized: ['Manual · Sized', 'Correct print size. Place from the library or upload manually.'],
  manual: ['Manual · Check size', 'Some or all print dimensions are missing.'],
  limited: ['Limited', 'Artwork only. Fourthwall lists no usable print areas.'],
  unavailable: ['Unavailable', 'No color and size combination is currently available.'],
};
// A single manual area or unsized variant makes the template opt-in.
export const defaultTiers = ['full'];
const tierKeys = Object.keys(tiers);
const rank = (item) => tierKeys.indexOf(productSupport(item).tier);
const catalog = Array.from(products.values()).sort(
  (a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name),
);
const families = [...new Set(catalog.map((p) => p.category))].sort();
// Fourthwall splits headwear between Apparel and Accessories. Both links
// browse the same templates, while global search still visits each ID once.
const hats = catalog.filter((item) => item.category.endsWith('/Hats'));
const byFamily = new Map(
  families.map((name) => [
    name,
    name.endsWith('/Hats') ? hats : catalog.filter((p) => p.category === name),
  ]),
);
function familyName(key) {
  if (key === 'screen') return 'Screen';
  if (key === 'custom') return 'Custom';
  const name = key.split('/')[1];
  return name === 'Hats' ? 'Hats & caps' : (name ?? 'Other accessories');
}

const departments = new Map();
for (const family of families) {
  const parent = family.split('/')[0];
  if (!departments.has(parent)) departments.set(parent, []);
  departments.get(parent).push(family);
}
export function catalogOptions(department = '', family = '', enabled = tierKeys) {
  const options = family
    ? (byFamily.get(family) ?? [])
    : department
      ? catalog.filter(
          (item) =>
            departments.get(department)?.includes(item.category) ||
            (item.category.endsWith('/Hats') && byFamily.has(department + '/Hats')),
        )
      : catalog;
  return options.filter((item) => enabled.includes(productSupport(item).tier));
}

function supportText(item) {
  const { tier, sizing, automaticAreas } = productSupport(item);
  if (tier === 'full') return 'Full · Opens with artwork at print size';
  const parts = [tiers[tier][0]];
  if (tier === 'partial')
    parts.push(
      automaticAreas === item.areas.length
        ? 'Some sizes automatic'
        : automaticAreas + ' of ' + item.areas.length + ' areas automatic',
    );
  if (tier === 'sized' || tier === 'manual')
    parts.push(item.desktopDesigner ? 'Download and upload on desktop' : 'Place from library');
  if (tier === 'limited') parts.push('Artwork only');
  else if (tier !== 'unavailable' && tier !== 'sized')
    parts.push(
      {
        all: 'Print dimensions available',
        some: 'Partial print dimensions',
        none: 'No print dimensions',
      }[sizing],
    );
  return parts.join(' · ');
}

export function matchesProduct(item, terms) {
  const title = [
    item.category,
    item.name,
    item.brand,
    methodName(item.method),
    item.category.endsWith('/Hats') ? 'caps' : '',
  ]
    .join(' ')
    .toLowerCase();
  // Match partial names as you type, but require whole words in product copy
  // so searching for "hat" doesn't pick up every occurrence of "that".
  let words;
  return terms.every((term) => {
    const gender = term.match(/^(men|women|unisex)(?:['’]?s)?$/);
    if (gender) return audienceOf(item) === gender[1];
    if (title.includes(term)) return true;
    if (term.length < 3) return false;
    words ??= new Set(
      (title + ' ' + (item.description ?? '').toLowerCase()).match(/[\p{L}\p{N}]+/gu),
    );
    return words.has(term) || (term.endsWith('s') && words.has(term.slice(0, -1)));
  });
}

const featured = {
  Accessories: 'Bags',
  Apparel: 'T-Shirts',
  Drinkware: 'Coffee Mugs',
  'Home & Living': 'Candles',
};

function thumb(item, large = false) {
  const box = document.createElement('span');
  box.className = 'thumbnail';
  box.textContent = item.name.slice(0, 1);
  const photo = (large && item.photo) || item.thumbnail;
  if (photo) {
    const img = new Image();
    img.alt = '';
    img.loading = 'lazy';
    img.referrerPolicy = 'no-referrer';
    img.decoding = 'async';
    img.onerror = () => {
      if (item.thumbnail && img.getAttribute('src') !== item.thumbnail) img.src = item.thumbnail;
      else img.remove();
    };
    img.src = photo;
    box.append(img);
  }
  return box;
}

// Left on the first column still goes back one breadcrumb level.
export function adjacentProduct(index, key, columns, length) {
  if (key === 'ArrowLeft') return index % columns ? index - 1 : null;
  if (key === 'ArrowRight') return Math.min(index + 1, length - 1);
  if (key === 'ArrowUp') return index < columns ? index : index - columns;
  if (key === 'ArrowDown') {
    const nextRow = index - (index % columns) + columns;
    return nextRow >= length ? index : Math.min(length - 1, index + columns);
  }
  return null;
}

// Browsing changes only the path in this dropdown. Commit the selection once
// the user chooses a template, so cancelling leaves every print area intact.
export function createProductPicker({
  getState,
  change,
  closeEditors,
  mobileLayout,
  openSize,
  icon,
  menus,
  choose,
  send,
}) {
  const panel = $('catalog-menu'),
    path = $('catalog-path'),
    pages = $('catalog-pages');
  const triggers = [$('family'), $('subcategory'), $('product-choice')];
  const crumbs = [...path.querySelectorAll('[data-depth]')];
  const search = $('product-search'),
    list = $('catalog');
  const scroll = panel.querySelector('.product-scroll');
  const tierButton = $('tier-toggle'),
    tierPanel = $('tier-panel'),
    tierList = $('tier-list');
  let preference = defaultTiers,
    enabled = preference;
  let selected = '',
    selectedFamily = '',
    chosenPath = null,
    depth = 0,
    department = '',
    family = '',
    sendAfterSelection = false;
  let scope = catalog,
    filtered = [],
    shown = 0;
  const refinements = createCatalogFilters({
    candidates() {
      const query = search.value.toLowerCase().trim();
      if (!query) return scope;
      const terms = query.split(/\s+/);
      return scope.filter((item) => matchesProduct(item, terms));
    },
    refresh: filter,
    position: menus.position,
    icon,
    methodName,
  });

  // Show catalog-wide counts once per template, even for cross-listed hats.
  const checks = tierKeys.map((key) => {
    const entries = catalogOptions('', '', [key]);
    const row = document.createElement('label');
    const check = document.createElement('input');
    check.type = 'checkbox';
    check.value = key;
    const text = document.createElement('span');
    const description = document.createElement('small');
    text.textContent = tiers[key][0];
    description.textContent = tiers[key][1];
    text.append(description);
    if (key === 'manual' || key === 'partial') {
      const sizes = document.createElement('small');
      const breakdown = { all: 'complete', some: 'partial', none: 'missing' };
      sizes.textContent =
        'Print dimensions  ·  ' +
        Object.entries(breakdown)
          .flatMap(([level, label]) => {
            const n = entries.filter((item) => productSupport(item).sizing === level).length;
            return n ? [n + ' ' + label] : [];
          })
          .join(' · ');
      text.append(sizes);
    }
    const count = document.createElement('span');
    count.textContent = entries.length;
    row.append(check, text, count);
    tierList.append(row);
    return check;
  });
  const checked = () => checks.filter((el) => el.checked).map((el) => el.value);
  function setChecks(keys) {
    for (const check of checks) check.checked = keys.includes(check.value);
    $('tier-apply').disabled = !keys.length;
    $('tier-all').textContent = keys.length === tierKeys.length ? 'Clear all' : 'Select all';
  }
  function showTiers(show) {
    tierPanel.hidden = !show;
    tierButton.setAttribute('aria-expanded', String(show));
    if (show) {
      setChecks(enabled);
      tierList.scrollTop = 0;
    }
    menus.position();
    (show ? checks[0] : tierButton).focus({ preventScroll: true });
  }
  tierButton.onclick = () => showTiers(true);
  $('tier-back').onclick = () => showTiers(false);
  tierList.onchange = () => setChecks(checked());
  $('tier-all').onclick = () => setChecks(checked().length === tierKeys.length ? [] : tierKeys);
  $('tier-reset').onclick = () => setChecks(defaultTiers);
  $('tier-apply').onclick = () => {
    preference = enabled = checked();
    refreshScope();
    showTiers(false);
    revealChoice();
  };
  tierPanel.onkeydown = (event) => {
    event.stopPropagation();
    if (event.key === 'Escape') showTiers(false);
  };

  function canvasIcon(key) {
    const el = document.createElement('span');
    el.className = 'thumbnail';
    el.innerHTML = icon(key === 'custom' ? 'frame' : 'ratio');
    return el;
  }
  function render(state, detail) {
    const custom = state.customSize || (state.trim && !matchingPreset(artboardSize(state)));
    const item = detail?.item;
    const key = item?.id ?? (custom ? 'custom' : 'screen');
    $('canvas-header').dataset.view = item ? 'product' : key;
    $('format-picker').hidden = !!item || key === 'custom';
    const category = chosenPath?.id === key ? chosenPath.family : (item?.category ?? '');
    if (selected === key && selectedFamily === category) return;
    selected = key;
    selectedFamily = category;
    const labels = item
      ? [selectedFamily.split('/')[0], familyName(selectedFamily), item.name]
      : [familyName(key)];
    const names = ['Category', 'Product type', 'Product'];
    triggers.forEach((button, index) => {
      button.hidden = !labels[index];
      if (button.hidden) return;
      button.title = names[index] + ' · ' + labels[index];
      button.setAttribute('aria-label', button.title);
      button.querySelector('[id$="-label"]').textContent = labels[index];
    });
    $('family-thumb').hidden = !!item;
    if (item) {
      $('product-thumb').hidden = false;
      $('product-thumb').replaceChildren(thumb(item));
    } else $('family-thumb').replaceChildren(canvasIcon(key));
  }
  function visibleFamilies(parent) {
    return departments.get(parent).filter((key) => catalogOptions('', key, enabled).length);
  }
  function branch(key, parent = false) {
    const button = document.createElement('button');
    const label = document.createElement('span');
    const keys = parent ? visibleFamilies(key) : [];
    const preferred = key + '/' + featured[key];
    const sampleKey = parent ? (keys.includes(preferred) ? preferred : keys[0]) : key;
    const group = byFamily.has(sampleKey) ? catalogOptions('', sampleKey, enabled) : null;
    // Fourthwall also files headbands under Hats. Prefer a recognizable cap.
    const sample =
      (key.endsWith('/Hats') ? group?.find((x) => x.thumbnail && /\bcap\b/i.test(x.name)) : null) ??
      group?.find((x) => x.thumbnail && x.colors.length && x.areas.length) ??
      group?.[0];
    if (parent) button.dataset.department = key;
    else button.dataset.family = key;
    label.textContent = parent ? key : familyName(key);
    button.append(sample ? thumb(sample) : canvasIcon(key), label);
    if (parent || group) {
      const count = document.createElement('small');
      const length = parent ? keys.length : group.length;
      const unit = parent ? 'type' : 'product';
      count.textContent = length + ' ' + unit + (length === 1 ? '' : 's');
      label.append(count);
      const arrow = document.createElement('i');
      arrow.innerHTML = icon('down');
      button.append(arrow);
    }
    const current = selectedFamily || selected;
    button.setAttribute('aria-pressed', String((parent ? current.split('/')[0] : current) === key));
    return button;
  }
  function page(index) {
    [...pages.children].forEach((section, i) => {
      section.inert = i !== index;
    });
    pages.style.transform = 'translateX(' + -100 * index + '%)';
    menus.position();
  }
  function navigate(to) {
    depth = to;
    search.value = '';
    $('catalog-back').hidden = !depth;
    const labels = [depth ? 'All' : 'All products', department, familyName(family)];
    crumbs.forEach((button, i) => {
      button.hidden = i > depth;
      button.textContent = labels[i];
      button.disabled = i === depth;
      if (i === depth) button.setAttribute('aria-current', 'page');
      else button.removeAttribute('aria-current');
    });
    refreshScope();
    // Avoid popping up the mobile keyboard when drilling into a level.
    if (!panel.hidden) {
      revealChoice();
      panel.focus({ preventScroll: true });
    }
  }

  function refreshScope() {
    const summary =
      enabled.length === tierKeys.length
        ? 'All'
        : enabled.length > 2
          ? enabled.length + ' selected'
          : enabled.map((key) => tiers[key][0]).join(' + ');
    $('tier-summary').textContent = summary;
    tierButton.setAttribute('aria-label', 'Product tiers · ' + summary);
    scope = catalogOptions(depth ? department : '', depth === 2 ? family : '', enabled);
    // Size the dropdown to the family, keeping its width stable while typing.
    panel.dataset.columns = Math.min(3, Math.max(1, scope.length));
    if (depth === 0) {
      const buttons = [...departments.keys()]
        .filter((key) => visibleFamilies(key).length)
        .map((key) => branch(key, true));
      if (!sendAfterSelection) buttons.unshift(branch('screen'), branch('custom'));
      $('category-list').replaceChildren(...buttons);
    } else if (depth === 1) {
      const keys = visibleFamilies(department);
      $('family-list').replaceChildren(...keys.map((key) => branch(key)));
    }
    refinements.setScope(scope, [null, department, family][depth]);
    filter();
  }

  function revealChoice() {
    const level = pages.querySelector('.catalog-page:not([inert])');
    const active = level.querySelector('[aria-pressed="true"]');
    if (active) level.scrollTop = active.offsetTop - (level.clientHeight - active.offsetHeight) / 2;
    else level.scrollTop = 0;
  }

  function appendPage() {
    // A product type is a single scrollable grid. Only broad search results
    // need pagination. The images themselves load as they approach the viewport.
    for (const hit of filtered.slice(shown, depth === 2 ? filtered.length : shown + 24)) {
      const { item, colors, audience } = hit;
      const tile = document.createElement('div');
      tile.className = 'product-tile';
      const button = document.createElement('button');
      const caption = document.createElement('span'),
        label = document.createElement('small');
      button.dataset.product = item.id;
      button.setAttribute('aria-pressed', String(item.id === getState().product?.id));
      caption.className = 'product-caption';
      caption.textContent = item.name;
      const technique = methodName(item.method);
      const variants = !colors.length
        ? 'Unavailable'
        : colors.length === 1
          ? colors[0].name
          : colors.length + ' colors';
      label.textContent =
        technique.toLowerCase() === variants.toLowerCase()
          ? technique
          : technique + ' · ' + variants;
      if (!colors.length) label.textContent = technique;
      if (audience !== 'unspecified') label.textContent += ' · ' + audiences[audience];
      const { tier } = productSupport(item);
      button.dataset.tier = tier;
      button.title = supportText(item);
      if (hit.sizes.length) {
        const cost = document.createElement('span');
        cost.className = 'product-cost';
        const price = document.createElement('strong');
        price.textContent = costLabel(hit);
        cost.append(price, ' Base cost');
        cost.title = 'USD for matching sizes, excluding shipping, taxes and extra print areas';
        caption.append(cost);
      }
      caption.append(label);
      // The default filter already labels all these products Full. Show
      // support on individual tiles when the selection includes other tiers.
      if (tier !== 'full' || enabled.length > 1) {
        const support = document.createElement('small');
        support.className = 'product-support';
        support.textContent = tier === 'full' ? 'Full' : supportText(item);
        caption.append(support);
      }
      button.append(thumb(item, true), caption);
      tile.append(button);
      if (item.description || hit.sizes.length) {
        // Let people read the entire description without choosing the product.
        const description = document.createElement('button');
        description.className = 'product-description';
        description.setAttribute('aria-expanded', 'false');
        const copy = document.createElement('span');
        copy.className = 'product-copy';
        copy.textContent = item.description || 'Product details';
        const details = document.createElement('span');
        details.className = 'product-details';
        const costs = new Map();
        for (const size of hit.sizes) {
          const cents = item.baseCosts[size];
          if (!costs.has(cents)) costs.set(cents, []);
          costs.get(cents).push(size);
        }
        details.textContent = [
          item.brand,
          ...[...costs].map(([cents, sizes]) => usd(cents) + ' · ' + sizes.join(', ')),
          item.areas.length ? 'Print areas · ' + item.areas.map((a) => a.name).join(', ') : '',
        ]
          .filter(Boolean)
          .join('\n');
        copy.append(details);
        description.innerHTML = icon('down');
        description.prepend(copy);
        tile.append(description);
      }
      list.append(tile);
    }
    shown = list.children.length;
    $('more-products').hidden = shown >= filtered.length;
  }

  function filter() {
    if (depth < 2 && !search.value.trim() && !refinements.active() && scope.length) {
      $('product-count').textContent = productCount(scope.length);
      page(depth);
      return;
    }
    filtered = refinements.results();
    scroll.scrollTop = 0;
    list.replaceChildren();
    $('product-count').textContent = productCount(filtered.length);
    if (!filtered.length)
      list.textContent = 'No matches. Try changing your filters, search or product tiers.';
    shown = 0;
    appendPage();
    page(2);
  }
  $('more-products').onclick = appendPage;
  search.oninput = filter;

  function open(level, fromSend = false, filters = preference) {
    const anchor = fromSend ? $('send') : triggers[level];
    if (anchor.getAttribute('aria-expanded') === 'true') {
      menus.close(true);
      return;
    }
    closeEditors();
    menus.close();
    family = selectedFamily;
    department = family.split('/')[0];
    sendAfterSelection = fromSend;
    refinements.close();
    tierPanel.hidden = true;
    tierButton.setAttribute('aria-expanded', 'false');
    enabled = filters;
    navigate(level);
    menus.show(panel, anchor);
    revealChoice();
    (mobileLayout.matches ? panel : search).focus({ preventScroll: true });
  }
  triggers.forEach((button, level) => {
    button.onclick = () => open(level);
  });
  path.onclick = (e) => {
    const button = e.target.closest('button');
    if (button) navigate(button.id === 'catalog-back' ? depth - 1 : Number(button.dataset.depth));
  };
  panel.onkeydown = (e) => {
    if (e.target.matches('[data-product]') && e.key.startsWith('Arrow')) {
      const items = [...list.querySelectorAll('[data-product]')];
      const columns = getComputedStyle(list).gridTemplateColumns.split(' ').length;
      const index = items.indexOf(e.target);
      const next = adjacentProduct(index, e.key, columns, items.length);
      if (next !== null) {
        e.preventDefault();
        e.stopPropagation();
        items[next].focus();
        return;
      }
    }
    if (e.key === 'ArrowLeft' && depth && !e.target.matches('input,select')) {
      e.preventDefault();
      navigate(depth - 1);
    }
    if (e.key === 'ArrowRight' && e.target.matches('[data-department],#family-list button')) {
      e.preventDefault();
      e.target.click();
    }
  };
  $('category-list').onclick = (e) => {
    const button = e.target.closest('button');
    if (!button) return;
    if (button.dataset.department) {
      department = button.dataset.department;
      navigate(1);
      return;
    }
    const value = button.dataset.family;
    menus.close(true);
    const state = getState();
    const { w, h, ppi } = artboardSize(state);
    if (value !== selected || value === 'custom')
      change({
        product: null,
        colorTarget: 'screen',
        customSize: value === 'custom',
        trim: value === 'custom' ? { width: w, height: h, ppi } : null,
        bleedMm: 0,
      });
    if (value === 'custom') openSize();
  };
  $('family-list').onclick = (e) => {
    const key = e.target.closest('[data-family]')?.dataset.family;
    if (!key) return;
    family = key;
    navigate(2);
  };
  list.onclick = (e) => {
    const description = e.target.closest('.product-description');
    if (description) {
      const expanded = description.getAttribute('aria-expanded') === 'true';
      description.setAttribute('aria-expanded', String(!expanded));
      return;
    }
    const id = e.target.closest('[data-product]')?.dataset.product;
    if (!id) return;
    const existing = getState().product;
    menus.close();
    const hit = filtered.find((result) => result.item.id === id);
    const { item } = hit;
    // Keep the breadcrumb on the route the user followed for cross-listed hats.
    chosenPath =
      depth && item.category.endsWith('/Hats') ? { id, family: department + '/Hats' } : null;
    choose(item, matchingSelection(hit, existing?.id === id ? existing : {}));
    if (sendAfterSelection) send();
    else triggers[2].focus({ preventScroll: true });
  };
  return {
    render,
    openForSend: () => open(0, true),
    openAlternatives() {
      // Some entire families, including Pet Accessories, require manual upload
      // or placement. In that case show Full options in the parent department.
      const sameFamily = catalogOptions('', selectedFamily, defaultTiers).length > 0;
      open(sameFamily ? 2 : 1, true, defaultTiers);
    },
  };
}
