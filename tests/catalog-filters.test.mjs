import test from 'node:test';
import assert from 'node:assert/strict';
import {
  audienceOf,
  costBands,
  costLabel,
  matchingSelection,
  refineCatalog,
  sizeOptions,
} from '../catalog-filters.mjs';
import { catalogOptions, matchesProduct, defaultTiers } from '../product-picker.mjs';
import { selectionFor, productSupport } from '../products.mjs';

const catalog = catalogOptions();
const full = catalogOptions('', '', defaultTiers);

test('only available sizes carry base prices and unfiltered picks keep the original defaults', () => {
  const hits = refineCatalog(catalog);
  assert.deepEqual(
    hits.map((hit) => hit.item),
    catalog,
  );
  for (const hit of hits) {
    const { item, sizes, colors } = hit;
    const actualSizes = new Set(item.colors.flatMap((color) => color.sizes));
    assert.deepEqual(new Set(Object.keys(item.baseCosts)), actualSizes, item.name);
    assert.deepEqual(new Set(sizes), actualSizes, item.name);
    assert.deepEqual(colors, item.colors);
    for (const cost of Object.values(item.baseCosts))
      assert.ok(Number.isSafeInteger(cost) && cost > 0, item.name);
    assert.deepEqual(selectionFor(item, matchingSelection(hit)), selectionFor(item), item.name);
    if (!item.colors.length) assert.equal(costLabel(hit), '');
  }
});

test('audience comes from explicit words and the kids category, including adult baby tees', () => {
  const examples = [
    ["Bella+Canvas Women's Micro Rib Raglan Baby Tee", 'women'],
    ['LA Apparel Womens Ribbed Baby Tee Crop Top', 'women'],
    ['Bella+Canvas Women’s Heavyweight Garment Dye Tee', 'women'],
    ['All-Over Print Swim Trunks', 'men'],
    ['Shaka Wear Max Heavyweight T-Shirt', 'unisex'],
    ['AS Colour Frame Cap', 'unspecified'],
  ];
  for (const [name, expected] of examples) {
    const item = catalog.find((item) => item.name === name);
    assert.equal(audienceOf(item), expected, name);
    assert.equal(matchesProduct(item, ['men']), expected === 'men', name);
  }
  assert.equal(audienceOf({ name: 'Unisex tee', category: 'Apparel/Kids Clothing' }), 'kids');
  assert.equal(
    audienceOf({ name: 'T-shirt', description: 'Colorful garment for summer' }),
    'unspecified',
  );
});

test('cost and size apply to the same available variant and selecting preserves an eligible color', () => {
  const item = {
    id: 'sample',
    name: 'Unisex Example',
    category: 'Apparel/T-Shirts',
    method: 'DTG',
    brand: 'Sample',
    baseCosts: { S: 900, M: 1000, XL: 1549 },
    areas: [{ key: 'back' }],
    colors: [
      { name: 'Blue', sizes: ['S'] },
      { name: 'White', sizes: ['M', 'XL'] },
      { name: 'Black', sizes: ['XL'] },
    ],
  };
  const find = (opts) => refineCatalog([item], opts);
  assert.equal(costLabel(find({})[0]), '$9.00–$15.49');
  assert.deepEqual(find({ size: 'XL', max: '15.48' }), []);
  assert.deepEqual(find({ min: '10.01', max: '15.48' }), []);
  const hit = find({
    size: 'XL',
    min: '15.49',
    max: '15.49',
    brand: 'Sample',
    method: 'DTG',
    audience: 'unisex',
  })[0];
  assert.equal(costLabel(hit), '$15.49');
  assert.equal(hit.colors.length, 2);
  const old = { size: 'S', color: 'Blue', area: 'back' };
  assert.deepEqual(selectionFor(item, matchingSelection(hit, old)), {
    id: 'sample',
    size: 'XL',
    color: 'White',
    area: 'back',
  });
  const held = { size: 'XL', color: 'Black', area: 'back' };
  assert.deepEqual(matchingSelection(hit, held), held);
  assert.deepEqual(find({ brand: 'Other' }), []);
  assert.deepEqual(find({ method: 'EMBROIDERY' }), []);
  assert.deepEqual(find({ audience: 'men' }), []);
});

test('cost sorting uses the lowest matching price before pagination and unpriced items stay last', () => {
  for (const sort of ['cost-asc', 'cost-desc']) {
    const hits = refineCatalog(catalog, { sort });
    const priced = hits.filter((hit) => hit.low != null);
    assert.deepEqual(hits.slice(0, priced.length), priced);
    assert.ok(priced.length < hits.length);
    for (let i = 1; i < priced.length; i++)
      assert.ok(
        sort === 'cost-asc'
          ? priced[i - 1].low <= priced[i].low
          : priced[i - 1].low >= priced[i].low,
      );
  }
  assert.ok(refineCatalog(catalog, { min: '0' }).every((hit) => hit.sizes.length));
  const hits = refineCatalog(full, { audience: 'women', size: 'XL', max: '20', sort: 'cost-asc' });
  assert.ok(hits.length > 1);
  for (const hit of hits) {
    assert.equal(productSupport(hit.item).tier, 'full');
    assert.equal(hit.low, hit.item.baseCosts.XL);
    assert.ok(hit.high <= 2000);
    assert.equal(selectionFor(hit.item, matchingSelection(hit)).size, 'XL');
  }
});

test('equivalent sizes share a choice and still resolve to the exact designer label', () => {
  const choices = sizeOptions(catalog);
  assert.deepEqual(
    choices.filter((name) => /^one size$/i.test(name)),
    ['One size'],
  );
  assert.ok(choices.indexOf('S') < choices.indexOf('XL'));
  const hits = refineCatalog(catalog, { size: 'One size' });
  assert.ok(hits.length > 1);
  for (const hit of hits) {
    const { size } = selectionFor(hit.item, matchingSelection(hit));
    assert.match(size, /^one size$/i);
    assert.ok(Object.hasOwn(hit.item.baseCosts, size));
  }
});

test('name, available colors and print area sorting stay within the enabled tiers', () => {
  for (const sort of ['colors', 'areas', 'name-asc', 'name-desc']) {
    const hits = refineCatalog(full, { sort });
    assert.equal(hits.length, full.length);
    for (let i = 1; i < hits.length; i++) {
      const prev = hits[i - 1],
        curr = hits[i];
      if (sort === 'colors') assert.ok(prev.colors.length >= curr.colors.length);
      if (sort === 'areas') assert.ok(prev.item.areas.length >= curr.item.areas.length);
      if (sort.startsWith('name'))
        assert.ok(
          prev.item.name.localeCompare(curr.item.name) * (sort === 'name-asc' ? 1 : -1) <= 0,
        );
    }
  }
});

test('price fifths count each template once and split only between different starting prices', () => {
  for (const list of [full, catalog, ...new Set(full.map((p) => p.category))].map((key) =>
    typeof key === 'string' ? full.filter((p) => p.category === key) : key,
  )) {
    const priced = refineCatalog(list).filter((hit) => hit.low != null);
    const bands = costBands(list);
    assert.equal(bands.length, Math.min(5, new Set(priced.map((hit) => hit.low)).size));
    const grouped = bands.flatMap((band) => refineCatalog(list, { band }));
    assert.equal(grouped.length, priced.length);
    assert.deepEqual(new Set(grouped.map((h) => h.item)), new Set(priced.map((h) => h.item)));
    for (let i = 1; i < bands.length; i++) assert.ok(bands[i].low > bands[i - 1].high);
  }
  assert.deepEqual(
    costBands(full).map((band) => refineCatalog(full, { band }).length),
    [57, 56, 57, 57, 57],
  );
  const price = (n) => ({ baseCosts: { S: n, M: n + 5000 } });
  assert.deepEqual(
    costBands([price(500), price(500), price(500), price(1100), { baseCosts: {} }]),
    [
      { low: 500, high: 500 },
      { low: 1100, high: 1100 },
    ],
  );
  assert.deepEqual(costBands([]), []);
});
