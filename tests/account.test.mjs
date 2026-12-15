import assert from 'node:assert/strict';
import test from 'node:test';
import { libraryRequest } from '../account-worker.mjs';
import { selectProduct } from '../compositions.mjs';
import { products, selectionFor } from '../products.mjs';
import { example } from '../print-study/materials.mjs';

function store() {
  const files = new Map();
  return {
    put(key, data) {
      files.set(key, data);
      return { key };
    },
    get(key) {
      return { json: async () => JSON.parse(files.get(key)) };
    },
    list({ prefix, limit, cursor }) {
      const keys = [...files.keys()].filter((k) => k.startsWith(prefix)).sort();
      const i = Number(cursor ?? 0);
      return {
        objects: keys.slice(i, i + limit).map((key) => ({ key })),
        truncated: keys.length > i + limit,
        cursor: String(i + limit),
      };
    },
    delete(key) {
      files.delete(key);
    },
  };
}
function client(bucket, user) {
  return (method = 'GET', suffix = '', body, origin = 'https://local.test') =>
    libraryRequest(
      new Request('https://local.test/api/compositions' + suffix, {
        method,
        headers: {
          origin,
          'content-type': 'application/json',
          ...(user ? { 'oai-authenticated-user-id': user } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
      }),
      { BUCKET: bucket },
    );
}
test('each authenticated visitor can reopen their own prints across sessions and delete only their own files', async () => {
  const bucket = store();
  const first = client(bucket, 'alice'),
    second = client(bucket, 'bob');
  const settings = {
    ...example(),
    colorTarget: 'knit',
    product: null,
    pins: ['output', 'columns'],
    paletteSeed: null,
    customSize: true,
    trim: { width: 2700, height: 1050, ppi: 300 },
    bleedMm: 3.175,
    edgeToEdge: true,
  };
  const response = await first('POST', '', { name: 'My print', settings, owner: 'bob' });
  assert.equal(response.status, 201);
  const { entry } = await response.json();
  const otherDevice = client(bucket, 'alice');
  assert.deepEqual((await (await otherDevice()).json()).entries, [entry]);
  assert.deepEqual(entry.settings, settings);
  assert.deepEqual((await (await second()).json()).entries, []);
  await second('DELETE', '/' + entry.id);
  assert.equal((await (await first()).json()).entries.length, 1);
  await otherDevice('DELETE', '/' + entry.id);
  assert.deepEqual((await (await first()).json()).entries, []);
});
test('missing identity, cross-site writes, invalid files and failed writes never report success', async () => {
  const bucket = store();
  const data = { name: 'A', settings: example() };
  for (const method of ['GET', 'POST', 'DELETE'])
    assert.equal((await client(bucket, null)(method)).status, 401);
  const user = client(bucket, 'alice');
  assert.equal((await user('POST', '', data, 'https://other.test')).status, 403);
  assert.equal((await user('POST', '', { name: 'Test', settings: {} })).status, 400);
  assert.equal((await user('DELETE', '/bad')).status, 404);
  assert.equal((await client(null, 'alice')()).status, 503);
  bucket.put = async () => {
    throw new Error('offline');
  };
  assert.equal((await user('POST', '', data)).status, 503);
});
test('an account library can be paged without losing earlier saves', async () => {
  const a = client(store(), 'alice');
  for (let i = 0; i < 23; i++) await a('POST', '', { name: String(i), settings: example() });
  const one = await (await a()).json();
  const two = await (await a('GET', '?cursor=' + one.cursor)).json();
  assert.equal(one.entries.length, 20);
  assert.equal(two.entries.length, 3);
  assert.equal(two.cursor, null);
  assert.equal(new Set([...one.entries, ...two.entries].map((e) => e.id)).size, 23);
});

test('a 13-area project reopens in the same account with every area intact', async () => {
  const bucket = store();
  const item = products.get('pro_kETxMZCkQXyYsLwxFU4GYg');
  const settings = selectProduct(example(), selectionFor(item));
  assert.equal(settings.product.area, 'cover');
  assert.equal(settings.otherAreas.length, 12);
  for (const [i, area] of settings.otherAreas.entries()) {
    area.flatSeed = 300 + i;
    area.pins = Array.from({ length: 42 }, (_, index) => 'motifs:option' + index);
  }
  assert.ok(JSON.stringify(settings).length > 16384);
  const response = await client(bucket, 'alice')('POST', '', { name: 'Calendar', settings });
  assert.equal(response.status, 201);
  const library = await (await client(bucket, 'alice')()).json();
  assert.deepEqual(library.entries[0].settings, settings);
});
