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
  const { band, audience, method, brand, size, min, max, sort } = options;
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
    const low = costs[sizes[0]];
    if (band && (low == null || low < band.low || low > band.high)) continue;
    const colors = item.colors.filter((color) => color.sizes.some((key) => sizes.includes(key)));
    results.push({
      item,
      audience: group,
      sizes,
      colors,
      low,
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

// Give each product one vote at its starting price. Move each fifth to
// the nearest boundary between distinct prices, reserving at least one
// price for each remaining band. Equal prices always stay together.
export function costBands(items) {
  const counts = new Map();
  for (const item of items) {
    const price = Math.min(...Object.values(item.baseCosts));
    if (Number.isFinite(price)) counts.set(price, (counts.get(price) ?? 0) + 1);
  }
  const prices = [...counts.keys()].sort((a, b) => a - b);
  let total = 0;
  const rank = prices.map((price) => (total += counts.get(price)));
  const n = Math.min(5, prices.length);
  const bands = [];
  let start = 0;
  for (let i = 1; i <= n; i++) {
    const target = (total * i) / n;
    let end = start;
    while (
      end + 1 < prices.length - (n - i) &&
      Math.abs(rank[end + 1] - target) <= Math.abs(rank[end] - target)
    )
      end++;
    bands.push({ low: prices[start], high: prices[end] });
    start = end + 1;
  }
  return bands;
}

export function createCatalogFilters({ candidates, refresh }) {
  const form = document.getElementById('catalog-filters');
  const { cost, audience, sort } = form.elements;
  const reset = document.getElementById('clear-filters');
  let bands = [];
  let path;

  function setScope(items, key) {
    bands = costBands(items);
    const groups = new Set(items.map(audienceOf));
    const sameLevel = key === path;
    const selected = sameLevel ? cost.value : '';
    const gender = sameLevel ? audience.value : '';
    if (!sameLevel) sort.value = '';
    path = key;
    cost.replaceChildren(
      new Option('Any cost', ''),
      ...bands.map((band) => new Option(costLabel(band), costLabel(band))),
    );
    audience.replaceChildren(
      new Option('All', ''),
      ...Object.keys(audiences)
        .filter((k) => groups.has(k))
        .map((k) => new Option(audiences[k], k)),
    );
    if (bands.some((b) => costLabel(b) === selected)) cost.value = selected;
    if (groups.has(gender)) audience.value = gender;
    cost.disabled = !bands.length;
    audience.disabled = groups.size === 0;
    update();
  }

  function update() {
    for (const field of [cost, audience, sort]) field.classList.toggle('applied', !!field.value);
    reset.hidden = !cost.value && !audience.value && !sort.value;
  }
  form.onchange = () => {
    update();
    refresh();
  };
  form.onsubmit = (e) => e.preventDefault();
  reset.onclick = () => {
    cost.value = audience.value = sort.value = '';
    update();
    refresh();
    cost.focus({ preventScroll: true });
  };
  return {
    setScope,
    active: () => !reset.hidden,
    results: () =>
      refineCatalog(candidates(), {
        band: bands[cost.selectedIndex - 1],
        audience: audience.value,
        sort: sort.value,
      }),
  };
}

export const productCount = (count) => count + ' product' + (count === 1 ? '' : 's');
