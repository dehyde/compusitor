export const audiences = {
  women: 'Women’s',
  men: 'Men’s',
  unisex: 'Unisex',
  kids: 'Kids & baby',
  unspecified: 'Unspecified',
};

// Fourthwall has no structured gender field. Use only explicit catalog labels.
// “Baby tee” is also a style of adult tee, so don't match “baby” on its own.
export function audienceOf(item) {
  if (
    item.category === 'Apparel/Kids Clothing' ||
    /\b(kids?|youth|toddler|infant)\b/i.test(item.name)
  )
    return 'kids';
  for (const text of [item.name, item.description]) {
    if (/\bunisex\b/i.test(text)) return 'unisex';
    if (/\bwomen(?:['’]?s)?\b/i.test(text)) return 'women';
    if (/\bmen(?:['’]?s)?\b/i.test(text)) return 'men';
  }
  return 'unspecified';
}

// Present equivalent catalog labels together, keeping the raw size for the designer.
export function sizeLabel(size) {
  return size
    .replace(/^one size$/i, 'One size')
    .replaceAll('″', '"')
    .replace(/\s*×\s*/g, ' x ')
    .replace(/(\d)\s*oz$/i, '$1 oz');
}
const apparelSizes = [
  'One size',
  '2XS',
  'XXS',
  'XS',
  'S',
  'S/M',
  'M',
  'M/L',
  'L',
  'L/XL',
  'XL',
  'XXL',
  '2XL',
  '3XL',
  '4XL',
  '5XL',
  '6XL',
  '7XL',
];
const bySize = new Intl.Collator('en', { numeric: true });
export function sizeOptions(items) {
  const labels = new Set(items.flatMap((item) => Object.keys(item.baseCosts).map(sizeLabel)));
  const rank = (size) =>
    apparelSizes.includes(size) ? apparelSizes.indexOf(size) : apparelSizes.length;
  return [...labels].sort((a, b) => rank(a) - rank(b) || bySize.compare(a, b));
}

export const usd = (cents) => '$' + (cents / 100).toFixed(2);
export function costLabel({ low, high }) {
  if (low == null) return '';
  return low === high ? usd(low) : usd(low) + '–' + usd(high);
}

const comparators = {
  'cost-asc': (a, b) => a.low - b.low,
  'cost-desc': (a, b) => b.low - a.low,
  'name-asc': (a, b) => a.item.name.localeCompare(b.item.name),
  'name-desc': (a, b) => b.item.name.localeCompare(a.item.name),
  colors: (a, b) => b.colors.length - a.colors.length,
  areas: (a, b) => b.item.areas.length - a.item.areas.length,
};

// Cost bounds are inclusive USD amounts. Test them against individual available
// sizes, since a range can contain gaps and a color may lack the requested size.
export function refineCatalog(items, options = {}) {
  const { audience, method, brand, size, min, max, sort } = options;
  const floor = min ? Math.round(Number(min) * 100) : 0;
  const ceiling = max ? Math.round(Number(max) * 100) : Infinity;
  const results = [];
  for (const item of items) {
    if (method && item.method !== method) continue;
    if (brand && item.brand !== brand) continue;
    const group = audienceOf(item);
    if (audience && group !== audience) continue;
    const costs = item.baseCosts;
    const sizes = Object.keys(costs)
      .filter(
        (key) => (!size || sizeLabel(key) === size) && costs[key] >= floor && costs[key] <= ceiling,
      )
      .sort((a, b) => costs[a] - costs[b]);
    if (!sizes.length && (size || min || max)) continue;
    const colors = item.colors.filter((color) => color.sizes.some((key) => sizes.includes(key)));
    results.push({
      item,
      audience: group,
      sizes,
      colors,
      low: costs[sizes[0]],
      high: costs[sizes.at(-1)],
    });
  }
  const compare = comparators[sort];
  if (compare)
    results.sort((a, b) => Number(a.low == null) - Number(b.low == null) || compare(a, b));
  return results;
}

export function matchingSelection({ sizes, colors }, previous = {}) {
  if (!sizes.length) return previous;
  // Keep the editor's usual color and size order when the filter permits it.
  const color = colors.find((c) => c.name === previous.color) ?? colors[0];
  const size =
    sizes.includes(previous.size) && color.sizes.includes(previous.size)
      ? previous.size
      : color.sizes.find((size) => sizes.includes(size));
  return { ...previous, color: color.name, size };
}

// Keep pending dropdown changes separate from the applied catalog results.
export function createCatalogFilters({ candidates, refresh, position, icon, methodName }) {
  const $ = (id) => document.getElementById(id);
  const panel = $('refine-panel');
  const button = $('refine-toggle');
  const chips = $('active-filters');
  const fields = panel.elements;
  let applied = {};
  let path = '';

  function choices(name, all, values, label = (value) => value) {
    const select = fields.namedItem(name);
    select.replaceChildren(
      new Option(all, ''),
      ...values.map((key) => new Option(label(key), key)),
    );
    select.parentElement.hidden = values.length < 2;
    if (values.length < 2 || !values.includes(applied[name])) delete applied[name];
  }

  function setScope(items, key) {
    if (path !== key) applied = {};
    path = key;
    const unique = (key) =>
      [...new Set(items.map((item) => item[key]))].sort((a, b) => a.localeCompare(b));
    const groups = new Set(items.map(audienceOf));
    choices(
      'audience',
      'All',
      Object.keys(audiences).filter((key) => groups.has(key)),
      (key) => audiences[key],
    );
    $('audience-note').hidden = groups.size < 2;
    choices('brand', 'All brands', unique('brand'));
    choices('size', 'All sizes', sizeOptions(items));
    choices('method', 'All methods', unique('method'), methodName);
    renderChips();
  }

  function read() {
    return Object.fromEntries([...new FormData(panel)].filter(([, value]) => value !== ''));
  }

  function preview() {
    const values = read();
    const invalid = values.min && values.max && Number(values.max) < Number(values.min);
    const count = refineCatalog(candidates(), values).length;
    const valid = panel.checkValidity();
    $('refine-count').textContent = !valid
      ? 'Check cost'
      : invalid
        ? 'Min exceeds max'
        : productCount(count);
    $('refine-apply').disabled = !!invalid || !valid;
  }

  function close() {
    panel.hidden = true;
    button.setAttribute('aria-expanded', 'false');
  }

  function back() {
    close();
    position();
    button.focus({ preventScroll: true });
  }

  function renderChips() {
    chips.replaceChildren();
    for (const [key, value] of Object.entries(applied)) {
      const field = fields.namedItem(key);
      const chip = document.createElement('button');
      const label =
        key === 'min' || key === 'max'
          ? (key === 'min' ? 'From ' : 'Up to ') + usd(Math.round(Number(value) * 100))
          : (key === 'size' ? 'Size ' : '') +
            [...field.options].find((o) => o.value === value).text;
      chip.innerHTML = icon('close');
      chip.prepend(label);
      chip.setAttribute('aria-label', 'Remove ' + label);
      chip.onclick = () => {
        delete applied[key];
        renderChips();
        refresh();
        button.focus({ preventScroll: true });
      };
      chips.append(chip);
    }
    chips.hidden = !chips.childElementCount;
  }

  button.onclick = () => {
    panel.reset();
    for (const [key, value] of Object.entries(applied)) fields.namedItem(key).value = value;
    panel.hidden = false;
    button.setAttribute('aria-expanded', 'true');
    preview();
    position();
    panel.querySelector('.refine-fields').scrollTop = 0;
    fields.namedItem('sort').focus({ preventScroll: true });
  };
  $('refine-back').onclick = back;
  $('refine-reset').onclick = () => {
    panel.reset();
    preview();
  };
  panel.oninput = preview;
  panel.onsubmit = (e) => {
    e.preventDefault();
    if ($('refine-apply').disabled) return;
    applied = read();
    renderChips();
    back();
    refresh();
  };
  panel.onkeydown = (e) => {
    e.stopPropagation();
    if (e.key === 'Escape') {
      e.preventDefault();
      back();
    }
  };
  return {
    setScope,
    close,
    active: () => !chips.hidden,
    results: () => refineCatalog(candidates(), applied),
  };
}

export const productCount = (count) => count + ' product' + (count === 1 ? '' : 's');
