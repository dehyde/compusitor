import test from 'node:test';
import assert from 'node:assert/strict';
import { createPreviewQueue } from '../preview-queue.mjs';
import { createTransfer } from '../transfer.mjs';
import { example } from '../print-study/materials.mjs';
import { selectProduct } from '../compositions.mjs';
import { details, selectionFor, products } from '../products.mjs';

test('rate limits wait for both design and media budgets and render the latest edit', (t) => {
  const clock = t.mock.timers;
  clock.enable({ apis: ['Date', 'setTimeout'], now: 100 });
  const requests = [];
  const queue = createPreviewQueue((key) => requests.push(key));
  for (let i = 0; i < 5; i++) queue.record(1);
  queue.schedule('stale', 1, true);
  clock.tick(30000);
  queue.schedule('new', 1, false);
  clock.tick(30999);
  assert.deepEqual(requests, []);
  clock.tick(1);
  assert.deepEqual(requests, ['new']);
  queue.record(15);
  queue.schedule('large', 6, true);
  clock.tick(60000);
  assert.equal(requests.length, 1);
  clock.tick(1000);
  assert.equal(requests[1], 'large');
  queue.pause();
  queue.schedule('skip', 1, true);
  clock.tick(5000);
  queue.cancel();
  clock.tick(61000);
  assert.equal(requests.length, 2);
});

// Exercise the real transfer and preview controllers. The only stand-ins
// are the browser surface, PNG encoder and Fourthwall HTTP responses.
async function editor(t, connected = true) {
  const clock = t.mock.timers;
  clock.enable({ apis: ['Date', 'setTimeout'], now: 100 });
  const nodes = new Map();
  const node = () => ({
    classList: { remove() {}, add() {} },
    style: {},
    addEventListener() {},
    setAttribute() {},
    removeAttribute(name) {
      delete this[name];
    },
    hasAttribute(name) {
      return name in this;
    },
    querySelector: node,
    append() {},
    replaceChildren() {},
    focus() {},
    getContext() {
      return { drawImage() {} };
    },
    toBlob(done) {
      done(new Blob([new Uint8Array(33)]));
    },
  });
  const el = (id) => {
    if (!nodes.has(id)) nodes.set(id, node());
    return nodes.get(id);
  };
  const saved = { document: globalThis.document, Image: globalThis.Image, fetch: globalThis.fetch };
  t.after(() => Object.assign(globalThis, saved));
  globalThis.document = { getElementById: el, createElement: node, querySelector: node };
  globalThis.Image = class {
    async decode() {}
  };
  const calls = [];
  let respond;
  globalThis.fetch = async (url, init) => {
    if (init.method !== 'POST')
      return Response.json({ enabled: connected, canConnect: true, store: 'Demo' });
    calls.push([url, [...init.body.keys()]]);
    if (respond) return respond();
    return Response.json({
      placed: true,
      images: Array.from({ length: 4 }, (_, i) => ({
        url: 'https://example.invalid/' + calls.length + '/' + i,
        style: 'view_' + i,
      })),
    });
  };
  const state = {
    ...selectProduct(example(), selectionFor(products.get('pro_31c16a7cd0334603a3'))),
    mode: 'flat',
  };
  const controller = createTransfer(() => state, { is: () => false, position() {} });
  const edit = (patch) => {
    Object.assign(state, patch);
    controller.render(details(state.product));
  };
  const tick = async (ms) => {
    clock.tick(ms);
    await new Promise((resolve) => setImmediate(resolve));
  };
  edit({});
  await tick(10);
  return {
    calls,
    el,
    state,
    tick,
    edit,
    toggle: () => el('preview-toggle').onclick(),
    reply: (fn) => {
      respond = fn;
    },
  };
}

test('Preview uploads only when open, coalesces changes, retains view and reuses a previous render', async (t) => {
  const { calls, el, state, tick, edit, toggle } = await editor(t);
  await tick(2000);
  assert.equal(calls.length, 0);
  toggle();
  await tick(1);
  assert.deepEqual(calls, [['/api/fourthwall?action=preview', ['selection', 'default']]]);
  el('mockup-next').onclick();
  el('mockup-next').onclick();
  const caption = () => el('preview-caption').textContent;
  assert.match(caption(), /Fourthwall.*3 \/ 4/);
  const initial = state.coverage;
  edit({ coverage: 40 });
  await tick(1000);
  edit({ coverage: 42 });
  await tick(1199);
  assert.equal(calls.length, 1);
  await tick(1);
  assert.equal(calls.length, 2);
  assert.match(caption(), /Fourthwall.*3 \/ 4/);
  assert.equal(el('mockup-image').src, 'https://example.invalid/2/2');
  edit({ coverage: initial });
  assert.equal(el('mockup-image').src, 'https://example.invalid/1/2');
  edit({ pins: ['shape'] });
  await tick(3000);
  assert.equal(calls.length, 2);
  edit({ gutter: 12 });
  toggle();
  await tick(3000);
  assert.equal(calls.length, 2);
  assert.equal(el('product-preview').hidden, true);
});

test('late renders never replace new artwork and a failed preview does not loop', async (t) => {
  const { calls, el, tick, edit, toggle, reply } = await editor(t);
  const delayed = Promise.withResolvers();
  reply(() => delayed.promise);
  toggle();
  await tick(1);
  edit({ columns: 8 });
  delayed.resolve(Response.json({ placed: true, images: [{ url: 'stale' }] }));
  await tick(1);
  assert.notEqual(el('mockup-image').src, 'stale');
  reply(() => Response.json({ error: 'Wait a moment' }, { status: 429 }));
  await tick(1300);
  assert.equal(calls.length, 2);
  assert.match(el('preview-status').textContent, /Wait a moment/);
  await tick(70000);
  assert.equal(calls.length, 2);
  assert.equal(el('preview-render').hidden, false);
});

test('offline and manual placement products never submit automatically', async (t) => {
  const { calls, toggle, tick, el } = await editor(t, false);
  toggle();
  await tick(3000);
  assert.equal(el('preview-render').textContent, 'Connect Fourthwall');
  assert.equal(calls.length, 0);
});
test('custom bleed leaves the preview local even on a connected shop', async (t) => {
  const { calls, toggle, tick, edit } = await editor(t);
  edit({ bleedMm: 3 });
  toggle();
  await tick(3000);
  assert.equal(calls.length, 0);
});
