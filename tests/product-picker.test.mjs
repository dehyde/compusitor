import test from 'node:test';
import assert from 'node:assert/strict';
import {
  adjacentProduct,
  catalogOptions,
  matchesProduct,
  defaultTiers,
  tiers,
} from '../product-picker.mjs';
import {
  products,
  productSupport,
  hasAutomaticPlacement,
  productArtwork,
  productPatch,
  selectionFor,
} from '../products.mjs';

const ids = (items) => items.map((item) => item.id);

test('either Hats & caps path lists all headwear once, with separate production methods', () => {
  const hats = catalogOptions().filter((item) => item.category.endsWith('/Hats'));
  assert.ok(hats.some((p) => p.name === 'AS Colour Frame Cap'));
  assert.ok(hats.some((p) => /beanie/i.test(p.name)));
  assert.deepEqual(
    hats
      .filter((p) => p.name === 'Comfort Colors Sunwashed Cap')
      .map((p) => p.method)
      .sort(),
    ['DTFX', 'EMBROIDERY'],
  );
  for (const department of ['Apparel', 'Accessories']) {
    assert.deepEqual(ids(catalogOptions(department, department + '/Hats')), ids(hats));
    const scoped = ids(catalogOptions(department));
    assert.equal(new Set(scoped).size, scoped.length);
    assert.ok(hats.every((p) => scoped.includes(p.id)));
  }
  assert.equal(catalogOptions().length, products.size);
  assert.deepEqual(new Set(ids(catalogOptions())), new Set(products.keys()));
});

test('product copy includes introductory text or specs without shipping banners or markup', () => {
  for (const item of products.values()) {
    assert.doesNotMatch(
      item.description,
      /<[^>]+>|guaranteed delivery|shipping cut-off|shipping \(US\)/i,
      item.name,
    );
  }
  const byName = (name) => catalogOptions().find((item) => item.name === name);
  assert.match(byName('AS Colour Frame Cap').description, /snapback/i);
  assert.match(byName('AirPods Case').description, /Impact-absorbing/);
});

test('search finds hat styles in product copy and ignores partial matches in prose', () => {
  const cap = catalogOptions().find((item) => item.name === 'AS Colour Frame Cap');
  assert.ok(matchesProduct(cap, ['frame', 'snapback']));
  assert.ok(matchesProduct(cap, ['snapbacks']));
  assert.ok(matchesProduct(cap, ['caps', 'dtfx']));
  const other = {
    ...cap,
    category: 'Apparel/T-Shirts',
    name: 'Shirt',
    description: 'A shirt that fits.',
  };
  assert.equal(matchesProduct(other, ['hat']), false);
  assert.equal(matchesProduct({ ...other, description: undefined }, ['snapbacks']), false);
});

test('only Full is shown by default across departments, including cross-listed products', () => {
  assert.deepEqual(defaultTiers, ['full']);
  const all = Object.keys(tiers).flatMap((key) => catalogOptions('', '', [key]));
  assert.deepEqual(ids(all), ids(catalogOptions()));
  assert.equal(new Set(ids(all)).size, products.size);
  for (const parent of ['', 'Apparel', 'Accessories', 'Home & Living', 'Drinkware']) {
    const visible = catalogOptions(parent, '', defaultTiers);
    const automatic = catalogOptions(parent).filter(hasAutomaticPlacement);
    assert.deepEqual(ids(visible), ids(automatic.filter((p) => productSupport(p).tier === 'full')));
    assert.deepEqual(ids(catalogOptions(parent, '', ['full', 'partial'])), ids(automatic));
  }
});

test('the drawstring bag matches the print artwork dimensions before manual placement', () => {
  const item = products.get('pro_9225cd05703244a291');
  const patch = productPatch(selectionFor(item));
  assert.equal(patch.product.size, '15" x 17"');
  assert.deepEqual([patch.trim.width, patch.trim.height, patch.trim.ppi], [2400, 5700, 150]);
  assert.equal(productArtwork(patch).templateSized, true);
  assert.equal(productArtwork({ ...patch, bleedMm: 3 }).templateSized, false);
  assert.equal(productArtwork(patch).reason, 'Manual placement');
  assert.equal(productSupport(item).tier, 'sized');
  assert.ok(!catalogOptions('', item.category, defaultTiers).includes(item));
  assert.ok(catalogOptions('', item.category, ['sized']).includes(item));
});

test('a sized Pet Collar needs a desktop upload and is excluded from default results', () => {
  const collar = products.get('pro_XHb2pillRqe9mDDuKq_t3g');
  const front = productArtwork(productPatch(selectionFor(collar, { size: 'S', area: 'front' })));
  assert.deepEqual([front.width, front.height], [900, 900]);
  assert.equal(front.templateSized, true);
  assert.equal(front.reason, 'Manual placement');
  assert.equal(collar.desktopDesigner, true);
  assert.equal(productSupport(collar).tier, 'sized');
  assert.ok(!catalogOptions('', '', defaultTiers).includes(collar));
  assert.ok(catalogOptions('', collar.category, ['sized']).includes(collar));
});

test('print dimensions and artwork placement are independent for every area and size', () => {
  const visible = new Set(catalogOptions('', '', defaultTiers));
  for (const item of products.values()) {
    const { tier, sizing } = productSupport(item);
    if (!item.colors.length || !item.areas.length) {
      assert.equal(tier, item.colors.length ? 'limited' : 'unavailable');
      assert.ok(!visible.has(item));
      continue;
    }
    const placements = [];
    for (const { name: color, sizes } of item.colors) {
      for (const size of sizes) {
        for (const { key: area } of item.areas) {
          const product = { id: item.id, color, size, area };
          placements.push(productArtwork(productPatch(product)));
        }
      }
    }
    const eligible = placements.filter((p) => !p.reason).length;
    const provisional = placements.filter((p) => p.provisional).length;
    assert.equal(
      visible.has(item),
      placements.every((p) => p.templateSized && !p.provisional && !p.reason),
      item.name,
    );
    assert.equal(
      tier,
      eligible === placements.length
        ? 'full'
        : eligible
          ? 'partial'
          : provisional
            ? 'manual'
            : 'sized',
      item.name,
    );
    assert.equal(
      sizing,
      provisional === placements.length ? 'none' : provisional ? 'some' : 'all',
      item.name,
    );
  }
});

test('partial and manual workflows are opt-in even with complete print dimensions', () => {
  const cases = [
    ['Knitted Blanket', 'full', 'all'],
    ['AS Colour Box T-shirt', 'partial', 'all'],
    ['Beechfield Pastel Dad Hat', 'sized', 'all'],
    ['Beach Towel', 'manual', 'some'],
    ['Throw Blanket', 'manual', 'none'],
    ['All-Over Print Crossbody Bag', 'limited', 'none'],
  ];
  for (const [name, tier, sizing] of cases) {
    const item = catalogOptions().find((p) => p.name === name);
    assert.equal(productSupport(item).tier, tier);
    assert.equal(productSupport(item).sizing, sizing);
    assert.ok(catalogOptions('', item.category, [tier]).includes(item));
    assert.equal(catalogOptions('', item.category, defaultTiers).includes(item), tier === 'full');
  }
});

test('available products have a larger version of the breadcrumb photo', () => {
  for (const item of products.values()) {
    if (!item.thumbnail && !item.colors.length) continue;
    const thumb = new URL(item.thumbnail);
    const photo = new URL(item.photo);
    assert.equal(photo.origin, thumb.origin);
    assert.equal(photo.protocol, 'https:');
    assert.match(photo.pathname, /\/w:720\//, item.name);
    assert.equal(photo.pathname.split('/enc/')[1], thumb.pathname.split('/enc/')[1], item.name);
  }
});

test('arrow keys follow the columns of the product tiles, including incomplete rows', () => {
  for (const columns of [1, 2, 3]) {
    const length = columns * 3 + 1;
    assert.equal(adjacentProduct(0, 'ArrowDown', columns, length), columns);
    assert.equal(adjacentProduct(columns, 'ArrowUp', columns, length), 0);
    assert.equal(adjacentProduct(columns, 'ArrowLeft', columns, length), null);
    assert.equal(adjacentProduct(0, 'ArrowRight', columns, length), 1);
    assert.equal(adjacentProduct(length - 2, 'ArrowDown', columns, length), length - 1);
    assert.equal(adjacentProduct(length - 1, 'ArrowDown', columns, length), length - 1);
    assert.equal(adjacentProduct(0, 'ArrowUp', columns, length), 0);
  }
  assert.equal(adjacentProduct(5, 'ArrowLeft', 3, 7), 4);
  assert.equal(adjacentProduct(1, 'ArrowUp', 3, 7), 1);
});
