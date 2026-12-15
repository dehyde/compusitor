import assert from 'node:assert/strict';
import test from 'node:test';
import { randomBytes } from 'node:crypto';
import { fourthwallRequest } from '../fourthwall-worker.mjs';
import { storeSlug } from '../fourthwall-session.mjs';
import { products, selectionFor } from '../products.mjs';

const origin = 'https://local.test';
// The mocked login and its follow-up requests share only this test run's credentials.
const password = crypto.randomUUID();
const encodedCredentials = btoa('sample:' + password);
const env = { FOURTHWALL_SESSION_KEY: randomBytes(32).toString('base64') };
function request(action, body, cookie = '', user = 'alice', host = origin) {
  return new Request(host + '/api/fourthwall?action=' + action, {
    method: body ? 'POST' : 'GET',
    body,
    headers: {
      origin: host,
      cookie,
      'oai-authenticated-user-id': user,
      ...(typeof body === 'string' ? { 'content-type': 'application/json' } : {}),
    },
  });
}
async function login() {
  const credentials = JSON.stringify({ username: 'sample', password });
  const res = await fourthwallRequest(
    request('connect', credentials),
    env,
    async (url, options) => {
      assert.equal(url, 'https://api.fourthwall.com/open-api/v1.0/shops/current');
      assert.equal(options.headers.Authorization, 'Basic ' + encodedCredentials);
      return Response.json({
        id: 'shp_1',
        domain: 'example.fourthwall.com',
        publicDomain: 'custom.test',
      });
    },
  );
  assert.deepEqual(await res.json(), { enabled: true });
  const header = res.headers.get('set-cookie');
  assert.match(header, /Secure; HttpOnly; SameSite=Strict; Path=\/; Max-Age=14400/);
  assert.ok(!header.includes(password) && !header.includes(encodedCredentials));
  return header.split(';')[0];
}

test('interactive shop credentials are sealed to this user and origin, expire and can be cleared', async (t) => {
  assert.equal(storeSlug('https://example.fourthwall.com/'), 'example');
  assert.equal(storeSlug('example.fourthwall.com.evil.test'), undefined);
  const cookie = await login();
  const check = async (...args) =>
    (await fourthwallRequest(request('', undefined, ...args), env)).json();
  assert.deepEqual(await check(cookie), { enabled: true, canConnect: true, store: 'example' });
  assert.equal((await check(cookie, 'bob')).enabled, false);
  assert.equal((await check(cookie, 'alice', 'https://other.test')).enabled, false);
  assert.equal((await check(cookie.slice(0, -11) + 'B0B')).enabled, false);
  const out = await fourthwallRequest(request('disconnect', '{}', cookie), env);
  assert.match(out.headers.get('set-cookie'), /Max-Age=0/);
  const expired = Date.now() + 4 * 60 * 60 * 1000 + 1;
  t.mock.method(Date, 'now', () => expired);
  assert.equal((await check(cookie)).enabled, false);
});

function png(width, height) {
  const bytes = new Uint8Array(50);
  [0x89504e47, 0x0d0a1a0a, 13, 0x49484452, width, height].forEach((v, i) =>
    new DataView(bytes.buffer).setUint32(i * 4, v),
  );
  return new Blob([bytes], { type: 'image/png' });
}
function files(selection, entries) {
  const form = new FormData();
  form.set('selection', JSON.stringify(selection));
  for (const [area, image] of entries) form.append(area, image, area + '.png');
  return form;
}
function api(calls) {
  let i = 0;
  return async (url, options) => {
    const action = new URL(url).pathname.split('/').at(-1);
    calls.push(action);
    if (options.method === 'PUT') {
      assert.equal(options.headers.Authorization, undefined);
      assert.equal(options.headers['x-goog-content-length-range'], '0,50');
      return new Response();
    }
    assert.equal(options.headers.Authorization, 'Basic ' + encodedCredentials);
    if (action === 'upload-url')
      return Response.json({
        uploadUrl: 'https://storage.googleapis.com/upload',
        fileUrl: 'https://cdn.fourthwall.com/file',
      });
    if (action === 'images') return Response.json({ id: 'img_' + ++i });
    calls.push(JSON.parse(options.body));
    return Response.json({
      productId: action === 'products' ? 'off_1' : undefined,
      customizationId: 'cud_example',
      images: [
        { url: 'https://cdn.fourthwall.com/front.png', region: 'front' },
        { url: 'https://imgproxy.fourthwall.dev/back.png', region: 'back' },
        { url: 'https://fourthwall.com.evil.test/tracker' },
        { url: 'javascript:bad' },
        null,
      ],
    });
  };
}

test('only a valid set of distinct print areas can upload, preview renders the whole selection without publishing', async () => {
  const cookie = await login();
  const bag = selectionFor(products.get('pro_5a05131dbedf41a39b'), {
    area: 'front',
    color: 'Oyster',
  });
  const calls = [];
  const preview = (entries) =>
    fourthwallRequest(request('preview', files(bag, entries), cookie), env, api(calls));
  const front = ['front', png(1500, 1500)];
  assert.equal((await preview([front, front])).status, 400);
  assert.equal((await preview([front, ['back', png(1500, 1501)]])).status, 400);
  assert.equal(calls.length, 0);
  const res = await preview([front, ['back', png(1500, 1500)]]);
  assert.equal(res.status, 201);
  const data = await res.json();
  assert.deepEqual(
    data.images.map((i) => i.region),
    ['front', 'back'],
  );
  assert.equal(data.id, undefined);
  assert.deepEqual(calls.slice(0, -1), [
    'upload-url',
    'upload',
    'images',
    'upload-url',
    'upload',
    'images',
    'customizations',
  ]);
  assert.deepEqual(calls.at(-1).regions, [
    { region: 'front', imageId: 'img_1', placementStrategy: 'FULL_REGION' },
    { region: 'back', imageId: 'img_2', placementStrategy: 'FULL_REGION' },
  ]);
});
test('create uses the returned customization for the designer and keeps the cap and its color', async () => {
  const cap = selectionFor(products.get('pro_BZLENXcESwOWtlGucjyjqg'), { color: 'Denim' });
  const calls = [];
  const body = files(cap, [[cap.area, png(1650, 750)]]);
  const result = await fourthwallRequest(request('create', body, await login()), env, api(calls));
  const data = await result.json();
  assert.equal(data.id, 'off_1');
  assert.equal(
    data.editor,
    'https://admin.fourthwall.com/store/example/admin/v3/designer/cud_example?recommendProductionMethod=false&selectedColors=Denim',
  );
  assert.equal(calls.at(-2), 'products');
  assert.equal(calls.at(-1).publishOnCreate, false);
  assert.equal(calls.at(-1).productTemplateId, cap.id);
  assert.deepEqual(calls.at(-1).colors, ['Denim']);
});
