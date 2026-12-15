import test from 'node:test';
import assert from 'node:assert/strict';
import { catalogOptions, matchesProduct } from '../product-picker.mjs';
import { products } from '../products.mjs';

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
