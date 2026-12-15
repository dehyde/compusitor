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
async function login(domain = 'example.fourthwall.com') {
  const credentials = JSON.stringify({ username: 'sample', password });
  const res = await fourthwallRequest(
    request('connect', credentials),
    env,
    async (url, options) => {
      assert.equal(url, 'https://api.fourthwall.com/open-api/v1.0/shops/current');
      assert.equal(options.redirect, 'manual');
      assert.equal(options.headers.Authorization, 'Basic ' + encodedCredentials);
      return Response.json({
        id: 'shp_1',
        domain,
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

test('connection errors distinguish shop access, upstream trouble and local session setup without exposing credentials', async () => {
  const credentials = JSON.stringify({ username: 'sample', password });
  const attempt = async (reply, status, message, config = env, body = credentials) => {
    const response = await fourthwallRequest(request('connect', body), config, reply);
    assert.equal(response.status, status);
    const data = await response.json();
    assert.match(data.error, message);
    assert.ok(!data.error.includes(password));
    assert.equal(response.headers.get('set-cookie'), null);
  };
  for (const status of [401, 403])
    await attempt(() => new Response(password, { status }), 403, /denied access/);
  await attempt(() => new Response(password, { status: 429 }), 429, /minute/);
  await attempt(() => new Response(password, { status: 503 }), 502, /unavailable/);
  await attempt(
    () => {
      throw Error(password);
    },
    502,
    /reach Fourthwall/,
  );
  await attempt(() => new Response(password), 502, /shop details/);
  await attempt(
    () => Response.json({ id: 'shp_1', domain: 'demo.fourthwall.com' }),
    503,
    /secure session/,
    { FOURTHWALL_SESSION_KEY: 'invalid' },
  );
  await attempt(null, 400, /username/, env, '{}');
  await attempt(null, 400, /username/, env, '{');
  let calls = 0;
  await attempt(
    (_url, opts) => {
      calls++;
      assert.equal(opts.redirect, 'manual');
      return Response.redirect('https://other.test/');
    },
    502,
    /redirect/,
  );
  assert.equal(calls, 1);
});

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
    assert.equal(options.redirect, 'manual');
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
  assert.equal(data.placed, true);
  assert.match(data.editor, /v3\/designer\/cud_example\?/);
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

const duffle = selectionFor(products.get('pro_4cb50ea9e50d4f83be'), { area: 'label_inside' });

test('existing sessions use the verified dashboard path for creation, preview and manual placement', async () => {
  const cookie = await login('example-shop.fourthwall.com');
  const config = {
    ...env,
    FOURTHWALL_DASHBOARD_SLUGS: JSON.stringify({ 'example-shop': 'studio' }),
  };
  const sweatshirt = selectionFor(products.get('pro_mMtT1jHuQ5SX37VNiAhzBg'), {
    color: 'Butter',
    area: 'embroidery_wrist_left',
  });
  const calls = [];
  const send = async (action, selection, entries = []) => {
    const res = await fourthwallRequest(
      request(action, files(selection, entries), cookie),
      config,
      api(calls),
    );
    assert.equal(res.status, 201);
    return (await res.json()).editor;
  };
  for (const action of ['create', 'preview']) {
    assert.equal(
      await send(action, sweatshirt, [[sweatshirt.area, png(600, 900)]]),
      'https://admin.fourthwall.com/store/studio/admin/v3/designer/cud_example?recommendProductionMethod=false&selectedColors=Butter',
    );
  }
  assert.match(
    await send('designer', duffle),
    /\/store\/studio\/admin\/embedded\/designer\/cud_example\/design\?/,
  );
  assert.match(
    await send('designer', sweatshirt),
    /\/store\/studio\/admin\/v3\/designer\/create-customization\//,
  );
  assert.equal(calls.filter((c) => c === 'products').length, 1);
  const status = await fourthwallRequest(request('', undefined, cookie), config);
  assert.equal((await status.json()).store, 'example-shop');
});

test('other stores keep their exact domain even when it ends in -shop, and bad aliases cannot redirect', async () => {
  const cookie = await login('other-shop.fourthwall.com');
  const hat = selectionFor(products.get('pro_6f0c60d31d964328bf'));
  for (const mapping of [
    undefined,
    '{',
    'null',
    '{"example-shop":"studio"}',
    '{"other-shop":"../elsewhere"}',
    '{"other-shop":"https://example.test"}',
  ]) {
    const response = await fourthwallRequest(
      request('designer', files(hat, []), cookie),
      { ...env, FOURTHWALL_DASHBOARD_SLUGS: mapping },
      api([]),
    );
    assert.match(
      (await response.json()).editor,
      /^https:\/\/admin\.fourthwall\.com\/store\/other-shop\/admin\//,
    );
  }
});

test('only an explicit blank designer request starts the embedded editor for the chosen variant', async () => {
  const mug = selectionFor(products.get('pro_6VB0qAOWR42Kwu5TnYEZuw'), { size: '40 oz' });
  const calls = [];
  const res = await fourthwallRequest(
    request('designer', files(mug, []), await login()),
    env,
    api(calls),
  );
  assert.equal(res.status, 201);
  assert.deepEqual(await res.json(), {
    editor:
      'https://admin.fourthwall.com/store/example/admin/embedded/designer/cud_example/design?recommendProductionMethod=false&selectedColors=White',
  });
  assert.deepEqual(calls, [
    'customizations',
    { productTemplateId: mug.id, colors: ['White'], sizes: ['40 oz'] },
  ]);
});

test('an empty sketch is never an automatic designer link even when creation returns a product ID', async () => {
  const cookie = await login();
  const cap = selectionFor(products.get('pro_BZLENXcESwOWtlGucjyjqg'));
  for (const action of ['preview', 'create']) {
    const send = api([]);
    const response = await fourthwallRequest(
      request(action, files(cap, [[cap.area, png(1650, 750)]]), cookie),
      env,
      (url, options) =>
        /\/(customizations|products)$/.test(url)
          ? Response.json({
              productId: 'off_created',
              customizationId: 'cud_blank',
              pipelineId: null,
              images: [],
            })
          : send(url, options),
    );
    const data = await response.json();
    assert.equal(data.id, action === 'create' ? 'off_created' : undefined);
    assert.equal(data.placed, false);
    assert.equal(data.editor, undefined);
  }
});

test('a manual V3 template still opens the specific template in the connected shop', async () => {
  const hat = selectionFor(products.get('pro_6f0c60d31d964328bf'));
  const calls = [];
  const cookie = await login();
  const open = (selection, entries = [], session = cookie) =>
    fourthwallRequest(request('designer', files(selection, entries), session), env, api(calls));
  assert.equal((await open(hat, [], '')).status, 403);
  assert.equal((await open({ ...hat, size: 'invalid' })).status, 400);
  assert.equal((await open(hat, [[hat.area, png(900, 600)]])).status, 400);
  const link = new URL((await (await open(hat)).json()).editor);
  assert.equal(link.pathname, '/store/example/admin/v3/designer/create-customization/' + hat.id);
  assert.equal(link.searchParams.get('selectedColors'), hat.color);
  assert.deepEqual(calls, []);
});

test('manual multi-area uploads save the files without creating a blank designer', async () => {
  const cookie = await login();
  const calls = [],
    dimensions = [],
    names = [];
  const mock = api(calls);
  const transport = async (url, opts) => {
    if (url.endsWith('media/images')) {
      const { width, height } = JSON.parse(opts.body);
      dimensions.push([width, height]);
    }
    if (url.endsWith('upload-url')) names.push(JSON.parse(opts.body).fileName);
    return mock(url, opts);
  };
  const images = [
    ['label_inside', png(4000, 4000)],
    ['front', png(2250, 1200)],
  ];
  for (const action of ['create', 'preview']) {
    assert.equal(
      (await fourthwallRequest(request(action, files(duffle, images), cookie), env, transport))
        .status,
      400,
    );
  }
  assert.equal(calls.length, 0);
  const res = await fourthwallRequest(
    request('media', files(duffle, images), cookie),
    env,
    transport,
  );
  assert.equal(res.status, 201);
  assert.deepEqual(await res.json(), { uploaded: 2 });
  assert.deepEqual(names, ['compusitor-label_inside.png', 'compusitor-front.png']);
  assert.deepEqual(dimensions, [
    [4000, 4000],
    [2250, 1200],
  ]);
  assert.deepEqual(calls, ['upload-url', 'upload', 'images', 'upload-url', 'upload', 'images']);
});

test('Throw Blanket library uploads never open a design, even when a later blank sketch fails', async () => {
  const cookie = await login();
  const blanket = selectionFor(products.get('pro_f4d2c03a52ef440e95'));
  const calls = [],
    mock = api(calls);
  const send = (action, entries) =>
    fourthwallRequest(request(action, files(blanket, entries), cookie), env, (url, opts) =>
      url.endsWith('customizations') ? new Response(null, { status: 400 }) : mock(url, opts),
    );
  const entries = [[blanket.area, png(4500, 6000)]];
  for (const action of ['preview', 'create'])
    assert.equal((await send(action, entries)).status, 400);
  assert.deepEqual(calls, []);
  assert.deepEqual(await (await send('media', entries)).json(), { uploaded: 1 });
  const failure = await send('designer', []);
  assert.equal(failure.status, 502);
  assert.match((await failure.json()).error, /blank designer/);
  assert.deepEqual(calls, ['upload-url', 'upload', 'images']);
});

test('unauthorized requests and invalid areas or media sizes never spend an upload', async () => {
  const cookie = await login(),
    calls = [];
  const front = ['front', png(4000, 4000)];
  const send = (entries, session = cookie) =>
    fourthwallRequest(request('media', files(duffle, entries), session), env, api(calls));
  assert.equal((await send([front], '')).status, 403);
  for (const invalid of [
    front,
    ['sides', png(4000, 4000)],
    ['top', png(0, 4000)],
    ['back', png(16385, 4000)],
  ]) {
    assert.equal((await send([front, invalid])).status, 400);
  }
  assert.equal(calls.length, 0);
});

test('variant photos use a public read without shop credentials or artwork and preserve camera indexes', async () => {
  const id = 'pro_RqkX3NcxTcaflqbVdCaH7g';
  const apiCalls = [];
  const get = async (color) =>
    fourthwallRequest(request('photos&id=' + id + '&color=' + color), env, async (url, options) => {
      assert.equal(options.method, 'GET');
      assert.equal(options.headers, undefined);
      assert.equal(options.body, undefined);
      apiCalls.push(url);
      return Response.json({
        productId: id,
        colorVariants: [
          { color: { name: 'White' }, photos: [{ url: 'https://imgproxy.fourthwall.dev/white' }] },
          {
            color: { name: 'Black' },
            photos: [
              { url: 'https://imgproxy.fourthwall.dev/front' },
              { url: 'https://fourthwall.com.evil.test/bad' },
              { url: 'https://imgproxy.fourthwall.dev/side' },
            ],
          },
        ],
      });
    });
  assert.equal((await get('Missing')).status, 400);
  assert.deepEqual((await (await get('Black')).json()).photos, [
    'https://imgproxy.fourthwall.dev/front',
    null,
    'https://imgproxy.fourthwall.dev/side',
  ]);
  assert.deepEqual(apiCalls, ['https://api.fourthwall.com/open-api/v1.0/product-templates/' + id]);
});
