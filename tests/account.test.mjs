import assert from 'node:assert/strict';
import test from 'node:test';
import { libraryRequest } from '../account-worker.mjs';
import { selectProduct } from '../compositions.mjs';
import { products, selectionFor } from '../products.mjs';
import { example } from '../print-study/materials.mjs';
import { ornamentDefaults } from '../ornament.mjs';
import { renderFlat } from '../flat.mjs';
import { printSVG } from '../save-panel.mjs';
import { outputPalette } from '../palette.mjs';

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
test('a saved Box Matrix reopens with the same projection and edited face across sessions', async () => {
  const bucket = store();
  const settings = {
    ...example(), mode: 'cube', cubeStyle: 'motifs', seed: 333, cubes: 12, angle: 115, spacing: 10,
    faceGrid: 1, faceSpan: 1, textures: ['Dot'], motifBalance: [20, 25, 30, 25],
    tileEdits: { 'm:333:0:0:1:0:0:1:1': { motif: 'Chevrons', level: 2 } },
  };
  const response = await client(bucket, 'alice')('POST', '', { name: '', settings });
  assert.equal(response.status, 201);
  const { entries } = await (await client(bucket, 'alice')()).json();
  assert.equal(entries[0].name, 'Box Matrix 333');
  assert.equal(printSVG(entries[0].settings), printSVG(settings));
});

test('each authenticated visitor can reopen their own prints across sessions and delete only their own files', async () => {
  const bucket = store();
  const first = client(bucket, 'alice'),
    second = client(bucket, 'bob');
  const settings = {
    ...example(),
    motifBalance: [30, 40, 30],
    accentContrast: true,
    contrastMode: 'hue',
    colorTarget: 'knit',
    singleCellShapes: true,
    requireSquareShapes: true,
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

test('an account save can keep independent edits on hundreds of calendar tiles', async () => {
  const bucket = store();
  const item = products.get('pro_kETxMZCkQXyYsLwxFU4GYg');
  const settings = selectProduct(
    { ...example(), columns: 14, span: 1, motifs: ['Rings'] },
    selectionFor(item),
  );
  for (const [i, area] of [settings, ...settings.otherAreas].entries()) {
    const tiles = [];
    const { base, colors } = outputPalette(area);
    renderFlat({ ...area, ...base }, colors, tiles);
    for (const tile of tiles)
      area.tileEdits[tile.id] = {
        motif: 'Stripes',
        level: (i % 5) + 1,
        foreground: 0,
        background: 1,
      };
  }
  assert.ok(JSON.stringify(settings).length > 96 * 1024);
  const response = await client(bucket, 'alice')('POST', '', { name: 'Calendar', settings });
  assert.equal(response.status, 201);
  const library = await (await client(bucket, 'alice')()).json();
  assert.deepEqual(library.entries[0].settings, settings);
});

test('an unreadable file does not prevent other saves from loading or hide storage failures', async () => {
  const bucket = store();
  const account = client(bucket, 'alice');
  const valid = (await (await account('POST', '', { name: 'Artwork', settings: example() })).json())
    .entry;
  const list = bucket.list;
  bucket.list = (opts) => {
    const page = list(opts);
    page.objects.unshift({ key: opts.prefix + 'broken.json' });
    return page;
  };
  const get = bucket.get;
  bucket.get = (key) =>
    key.endsWith('broken.json') ? { json: async () => JSON.parse('{') } : get(key);
  const page = await (await account()).json();
  assert.deepEqual(page.entries, [valid]);
  assert.equal(page.unavailable, 1);
  bucket.get = async () => {
    throw Error('offline');
  };
  assert.equal((await account()).status, 503);
});

test('reading an account page keeps its cursor and good entries around a bad snapshot', async (t) => {
  const { listPrints } = await import('../account.mjs');
  const valid = { id: 'one', name: 'Artwork', settings: example() };
  t.mock.method(globalThis, 'fetch', async (url, opts) => {
    assert.equal(url, '/api/compositions?cursor=a%2Fb');
    assert.equal(opts.cache, 'no-store');
    return Response.json({
      entries: [valid, { id: 'old', name: 'Damaged', settings: {} }, { ...valid, id: 'two' }],
      cursor: 'next',
      unavailable: 1,
    });
  });
  const page = await listPrints('a/b');
  assert.equal(page.cursor, 'next');
  assert.equal(page.unavailable, 2);
  assert.deepEqual(
    page.entries.map((e) => e.id),
    ['one', 'two'],
  );
});

test('an ornament reopens from the account with the same nested borders and center', async () => {
  const bucket = store();
  const settings = {
    ...example(), ...ornamentDefaults, mode: 'ornament', inlay: 'tiles', ornamentLayout: 'triptych',
    gridBorders: false, layers: 3, bands: ornamentDefaults.bands.slice(0, 5),
    bandTrim: ['None', 'Pearls', 'Key', 'None', 'None'],
  };
  const response = await client(bucket, 'alice')('POST', '', { name: '', settings });
  assert.equal(response.status, 201);
  const { entries } = await (await client(bucket, 'alice')()).json();
  assert.equal(entries[0].name, 'Ornament ' + settings.flatSeed);
  assert.ok(printSVG(entries[0].settings) === printSVG(settings));
});

test('account keeps an editable grid with a nested rosette border', async () => {
  const bucket = store();
  const settings = {
    ...example(), ...ornamentDefaults, mode: 'ornament', columns: 8, layers: 2,
    bandTrim: ['None', 'Heart', 'None', 'None', 'None', 'None'],
    rosetteCount: 2, divisions: [5, 3, 5, 5, 5, 5],
  };
  const request = client(bucket, 'alice');
  const response = await request('POST', '', { name: 'Corners', settings });
  assert.equal(response.status, 201);
  const { entries } = await (await request()).json();
  assert.deepEqual(entries[0].settings.divisions, settings.divisions);
  assert.equal(printSVG(entries[0].settings), printSVG(settings));
});
