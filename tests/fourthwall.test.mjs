import assert from 'node:assert/strict';
import test from 'node:test';
import { randomBytes } from 'node:crypto';
import { libraryRequest } from '../account-worker.mjs';
import { fourthwallRequest } from '../fourthwall-worker.mjs';
import { storeSlug } from '../fourthwall-session.mjs';
import { products, selectionFor } from '../products.mjs';

const origin = 'https://local.test';
// The mocked login and its follow-up requests share only this test run's credentials.
const password = crypto.randomUUID();
const encodedCredentials = btoa('sample:' + password);
function environment() {
  const records = new Map();
  return {
    FOURTHWALL_SESSION_KEY: randomBytes(32).toString('base64'),
    BUCKET: {
      records,
      get(key) {
        return records.has(key) ? { json: async () => JSON.parse(records.get(key)) } : null;
      },
      put(key, data, options) {
        if (options?.onlyIf?.etagDoesNotMatch === '*' && records.has(key)) return null;
        records.set(key, data);
        return { key };
      },
      list({ prefix }) {
        return {
          objects: [...records.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })),
        };
      },
    },
  };
}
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
async function login(domain = 'example.fourthwall.com', env = environment()) {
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
  assert.deepEqual(await res.json(), { enabled: true, canConnect: true, store: storeSlug(domain) });
  assert.match(
    res.headers.get('set-cookie'),
    /^__Host-compusitor-fw=; Secure; HttpOnly; SameSite=Strict; Path=\/; Max-Age=0$/,
  );
  return env;
}

test('connection errors distinguish shop access, upstream trouble and local storage without exposing credentials', async () => {
  const env = environment();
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
    /encrypted shop connection/,
    { ...env, FOURTHWALL_SESSION_KEY: 'invalid' },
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

test('verified access survives a fresh browser and a month away, scoped to this account and origin', async (t) => {
  assert.equal(storeSlug('https://example.fourthwall.com/'), 'example');
  assert.equal(storeSlug('example.fourthwall.com.evil.test'), undefined);
  const env = await login();
  const later = Date.now() + 31 * 24 * 60 * 60 * 1000;
  t.mock.method(Date, 'now', () => later);
  const read = async (...args) => {
    const response = await libraryRequest(request('', undefined, ...args), env);
    assert.equal(response.headers.get('cache-control'), 'private, no-store');
    return response.json();
  };
  assert.deepEqual(await read(), { enabled: true, canConnect: true, store: 'example' });
  assert.equal((await read('', 'bob')).enabled, false);
  assert.equal((await read('', 'alice', 'https://other.test')).enabled, false);
  assert.equal((await libraryRequest(request('', undefined, '', ''), env)).status, 401);

  const [[key, record]] = env.BUCKET.records;
  assert.match(key, /^connections\/fourthwall\/v1\/[0-9a-f]{64}$/);
  for (const part of ['sample', password, encodedCredentials, 'example'])
    assert.ok(!record.includes(part));
  const gallery = await libraryRequest(
    new Request(origin + '/api/compositions', { headers: request('').headers }),
    env,
  );
  assert.deepEqual((await gallery.json()).entries, []);
  const offsite = request('disconnect', '{}');
  offsite.headers.set('origin', 'https://other.test');
  assert.equal((await libraryRequest(offsite, env)).status, 403);
  assert.equal((await read()).enabled, true);
  const out = await libraryRequest(request('disconnect', '{}'), env);
  assert.equal(out.status, 200);
  assert.match(out.headers.get('set-cookie'), /Max-Age=0/);
  assert.deepEqual(JSON.parse(env.BUCKET.records.get(key)), { disconnected: true });
  assert.equal((await read()).enabled, false);
  await login('replacement.fourthwall.com', env);
  assert.equal((await read()).store, 'replacement');
});

test('failed verification or storage never replaces a working connection or confirms a failed disconnect', async () => {
  const env = await login();
  const credentials = JSON.stringify({ username: 'sample', password });
  const replacement = () => Response.json({ id: 'shp_2', domain: 'replacement.fourthwall.com' });
  const denied = await fourthwallRequest(
    request('connect', credentials),
    env,
    () => new Response(null, { status: 401 }),
  );
  assert.equal(denied.status, 403);
  for (const put of [
    () => null,
    () => {
      throw Error(password);
    },
  ]) {
    const broken = { ...env, BUCKET: { ...env.BUCKET, put } };
    for (const action of ['connect', 'disconnect']) {
      const res = await fourthwallRequest(request(action, credentials), broken, replacement);
      assert.equal(res.status, 503);
      assert.equal(res.headers.get('set-cookie'), null);
      assert.ok(!(await res.text()).includes(password));
    }
  }
  assert.equal((await (await fourthwallRequest(request(''), env)).json()).store, 'example');
  const unavailable = await fourthwallRequest(
    request('connect', credentials),
    { ...env, BUCKET: undefined },
    replacement,
  );
  assert.equal(unavailable.status, 503);
});

test('copied, corrupted or unavailable records fail closed and can still be disconnected', async () => {
  const env = await login();
  const [[key, record]] = env.BUCKET.records;
  const copied = { ...env, BUCKET: { ...env.BUCKET, get: () => env.BUCKET.get(key) } };
  for (const req of [
    request('', undefined, '', 'bob'),
    request('', undefined, '', 'alice', 'https://other.test'),
  ])
    assert.equal((await fourthwallRequest(req, copied)).status, 503);
  const changed = JSON.parse(record);
  changed.iv = randomBytes(12).toString('base64');
  env.BUCKET.records.set(key, JSON.stringify(changed));
  const response = await fourthwallRequest(request(''), env);
  assert.equal(response.status, 503);
  assert.equal((await response.json()).canDisconnect, true);
  let calls = 0;
  const send = await fourthwallRequest(request('preview', '{}'), env, () => calls++);
  assert.equal(send.status, 503);
  assert.equal(calls, 0);
  assert.equal((await fourthwallRequest(request('disconnect', '{}'), env)).status, 200);
  assert.equal((await (await fourthwallRequest(request(''), env)).json()).enabled, false);
});

// Reproduce the previous release's wire format with test-only credentials.
async function oldCookie(env, expires = Date.now() + 60000) {
  const key = await crypto.subtle.importKey(
    'raw',
    Buffer.from(env.FOURTHWALL_SESSION_KEY, 'base64'),
    'AES-GCM',
    false,
    ['encrypt'],
  );
  const iv = randomBytes(12);
  const additionalData = Buffer.from(JSON.stringify([origin, 'alice']));
  const data = Buffer.from(
    JSON.stringify({ authorization: 'Basic ' + encodedCredentials, store: 'example', expires }),
  );
  const encrypted = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData }, key, data);
  return (
    '__Host-compusitor-fw=' +
    iv.toString('base64') +
    '.' +
    Buffer.from(encrypted).toString('base64')
  );
}

test('only an active, verified legacy session migrates, and replay cannot restore a disconnected shop', async () => {
  const env = environment();
  const cookie = await oldCookie(env);
  const persist = (...args) => libraryRequest(request('persist', '{}', ...args), env);
  const before = await libraryRequest(request('persist', undefined, cookie), env);
  assert.equal((await before.json()).temporary, true);
  for (const response of [
    await persist(await oldCookie(env, Date.now() - 1)),
    await persist(cookie.slice(0, -8) + 'invalid'),
    await persist(cookie, 'bob'),
    await persist(cookie, 'alice', 'https://other.test'),
  ])
    assert.equal((await response.json()).enabled, false);
  assert.equal(env.BUCKET.records.size, 0);
  const saved = await persist(cookie);
  assert.match(saved.headers.get('set-cookie'), /Max-Age=0/);
  assert.deepEqual(await saved.json(), { enabled: true, canConnect: true, store: 'example' });
  assert.equal((await (await libraryRequest(request(''), env)).json()).enabled, true);
  await libraryRequest(request('disconnect', '{}'), env);
  assert.equal((await (await persist(cookie)).json()).enabled, false);
  await login('new.fourthwall.com', env);
  assert.equal((await (await persist(cookie)).json()).store, 'new');
});

test('a disconnect wins a race with a legacy import on a second device', async () => {
  const env = environment();
  const put = env.BUCKET.put;
  env.BUCKET.put = async (key, data, options) => {
    if (options?.onlyIf) await libraryRequest(request('disconnect', '{}'), env);
    return put(key, data, options);
  };
  const response = await libraryRequest(request('persist', '{}', await oldCookie(env)), env);
  assert.equal((await response.json()).enabled, false);
  assert.equal((await (await libraryRequest(request(''), env)).json()).enabled, false);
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
  const env = await login();
  const bag = selectionFor(products.get('pro_5a05131dbedf41a39b'), {
    area: 'front',
    color: 'Oyster',
  });
  const calls = [];
  const preview = (entries) =>
    fourthwallRequest(request('preview', files(bag, entries)), env, api(calls));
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
  const result = await fourthwallRequest(request('create', body), await login(), api(calls));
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
  const env = await login('example-shop.fourthwall.com');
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
      request(action, files(selection, entries)),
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
  const status = await fourthwallRequest(request('', undefined), config);
  assert.equal((await status.json()).store, 'example-shop');
});

test('other stores keep their exact domain even when it ends in -shop, and bad aliases cannot redirect', async () => {
  const env = await login('other-shop.fourthwall.com');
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
      request('designer', files(hat, [])),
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
    request('designer', files(mug, [])),
    await login(),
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
  const env = await login();
  const cap = selectionFor(products.get('pro_BZLENXcESwOWtlGucjyjqg'));
  for (const action of ['preview', 'create']) {
    const send = api([]);
    const response = await fourthwallRequest(
      request(action, files(cap, [[cap.area, png(1650, 750)]])),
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
  const env = await login();
  const open = (selection, entries = [], user = 'alice') =>
    fourthwallRequest(request('designer', files(selection, entries), '', user), env, api(calls));
  assert.equal((await open(hat, [], 'visitor')).status, 403);
  assert.equal((await open({ ...hat, size: 'invalid' })).status, 400);
  assert.equal((await open(hat, [[hat.area, png(900, 600)]])).status, 400);
  const link = new URL((await (await open(hat)).json()).editor);
  assert.equal(link.pathname, '/store/example/admin/v3/designer/create-customization/' + hat.id);
  assert.equal(link.searchParams.get('selectedColors'), hat.color);
  assert.deepEqual(calls, []);
});

test('manual multi-area uploads save the files without creating a blank designer', async () => {
  const env = await login();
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
      (await fourthwallRequest(request(action, files(duffle, images)), env, transport)).status,
      400,
    );
  }
  assert.equal(calls.length, 0);
  const res = await fourthwallRequest(request('media', files(duffle, images)), env, transport);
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
  const env = await login();
  const blanket = selectionFor(products.get('pro_f4d2c03a52ef440e95'));
  const calls = [],
    mock = api(calls);
  const send = (action, entries) =>
    fourthwallRequest(request(action, files(blanket, entries)), env, (url, opts) =>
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
  const env = await login(),
    calls = [];
  const front = ['front', png(4000, 4000)];
  const send = (entries, user = 'alice') =>
    fourthwallRequest(request('media', files(duffle, entries), '', user), env, api(calls));
  assert.equal((await send([front], 'visitor')).status, 403);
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
