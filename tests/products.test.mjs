import test from 'node:test';
import assert from 'node:assert/strict';
import {
  productArtwork,
  hasAutomaticPlacement,
  products,
  selectionFor,
  details,
  productPatch,
  selectionPatch,
} from '../products.mjs';
import { artboardSize, validArtboard } from '../artboard.mjs';
import { example } from '../print-study/materials.mjs';
import { readSnapshot, selectProduct } from '../compositions.mjs';
import { shuffleGroup, variation } from '../variation.mjs';
import { renderFlat, tileSpanLimit, partition } from '../flat.mjs';
import { outputPalette, curveStops, curvePlot, sampleColors } from '../palette.mjs';
import { inReference, threads } from '../print-colors.mjs';
import { homeCamera } from '../vendor/color-coordinates/camera.mjs';
import { fourthwallRequest } from '../fourthwall-worker.mjs';

const product = (name, opts) =>
  selectionFor(
    [...products.values()].find((p) => p.name === name),
    opts,
  );
const settings = (name, opts) =>
  readSnapshot({ ...example(), ...productPatch(product(name, opts)) });

test('all published templates, color-specific sizes and print regions fit the editor', () => {
  assert.ok(products.size > 600);
  assert.ok([...products.values()].filter((p) => p.category === 'Accessories/Bags').length >= 20);
  for (const item of products.values()) {
    assert.equal(new Set(item.colors.map((c) => c.name)).size, item.colors.length);
    assert.equal(new Set(item.areas.map((a) => a.key)).size, item.areas.length);
    if (item.areas.some((a) => a.dimensions && !a.key.includes('label'))) {
      assert.ok(details(selectionFor(item)).dimensions, item.name);
    }
    for (const color of item.colors) {
      assert.match(color.hex, /^#[0-9a-f]{6}$/i);
      for (const size of color.sizes) {
        const selected = selectionFor(item, { size, color: color.name });
        assert.deepEqual([selected.color, selected.size], [color.name, size]);
      }
    }
    for (const area of item.areas) {
      for (const size of item.colors[0]?.sizes ?? ['']) {
        const selection = selectionFor(item, { area: area.key, size });
        const patch = productPatch(selection);
        const current = readSnapshot({
          ...example(),
          trim: { width: 167, height: 533, ppi: 71 },
          bleedMm: 5,
          customSize: true,
          ...patch,
        });
        assert.ok(patch.trim);
        assert.equal(current.customSize, false);
        assert.equal(current.bleedMm, details(selection).dimensions?.bleedMm ?? 0);
        assert.notEqual(current.trim.ppi, 71);
        assert.ok(validArtboard(current));
        assert.deepEqual(current.product, selection);
        assert.equal(
          current.colorTarget,
          { EMBROIDERY: 'thread', KNITTING: 'knit', LASER_ETCHED: 'etch' }[area.method] ?? 'print',
        );
      }
    }
  }
});

test('the Walnut Frame Cap pins DTFx print colors while leaving its fabric and editable curve intact', () => {
  const cap = settings('AS Colour Frame Cap', { color: 'Walnut' });
  assert.equal(details(cap.product).method, 'DTFX');
  assert.equal(cap.colorTarget, 'print');
  const vivid = { ...cap, stops: ['#00FF00', '#0000FF', '#FF00FF', '#FF0000'] };
  const legacy = { ...vivid, colorTarget: 'screen' };
  const migrated = readSnapshot(legacy);
  assert.deepEqual(migrated, vivid);
  assert.throws(() => readSnapshot({ ...cap, colorTarget: 'knit' }));
  for (const s of [
    legacy,
    migrated,
    ...Array.from({ length: 10 }, (_, i) => ({ ...cap, ...variation(cap, i) })),
  ]) {
    const out = outputPalette(s);
    assert.equal(out.target, 'print');
    assert.equal(out.base.paper, '#533E32');
    assert.ok([out.base.ink, ...out.colors].every(inReference));
  }
  assert.notEqual(outputPalette(vivid).colors[0], '#00FF00');
  const free = { ...vivid, ...selectProduct(vivid, null) };
  assert.equal(outputPalette(free).target, 'screen');
  assert.equal(outputPalette(free).colors[0], '#00FF00');
});

test('mixed methods follow the active area in existing gallery entries and after switching', () => {
  const shirt = [...products.values()].find(
    (i) =>
      i.areas.some((a) => a.method === 'DTG') && i.areas.some((a) => a.method === 'EMBROIDERY'),
  );
  const selection = (method) =>
    selectionFor(shirt, { area: shirt.areas.find((a) => a.method === method).key });
  const stitched = selectProduct(example(), selection('EMBROIDERY'));
  for (const area of stitched.otherAreas)
    if (details(area.product).method === 'DTG') area.colorTarget = 'screen';
  const restored = readSnapshot(stitched);
  assert.equal(restored.colorTarget, 'thread');
  assert.ok(outputPalette(restored).colors.every((c) => Object.values(threads).includes(c)));
  const printed = selectProduct(restored, selection('DTG'));
  assert.equal(printed.colorTarget, 'print');
  assert.equal(outputPalette(printed).target, 'print');
  assert.equal(selectProduct(printed, selection('EMBROIDERY')).colorTarget, 'thread');
});

test('laser artwork stays monochrome and white holographic sticker ink leaves the backing visible', () => {
  const cup = settings('Corzo Copper Vacuum Insulated Cup');
  const etched = outputPalette(cup);
  assert.equal(etched.target, 'etch');
  assert.ok(etched.colors.every((c) => c === etched.base.ink));
  assert.equal(readSnapshot({ ...cup, colorTarget: 'screen' }).colorTarget, 'etch');
  assert.throws(() => readSnapshot({ ...example(), colorTarget: 'etch' }));
  const sticker = {
    ...settings('Kiss-Cut Holographic Sticker Sheet'),
    stops: ['#FFFFFF', '#CCCCCC', '#FF00FF', '#111111'],
  };
  const output = outputPalette(sticker);
  assert.equal(output.colors[0], output.anchor);
  assert.notEqual(output.base.ink, output.anchor);
});
test('poster sizes and equal trim allowances are derived in both directions without double bleed', () => {
  const poster = settings('Enhanced Matte Paper Poster', { size: '12" x 16"' });
  assert.deepEqual(poster.trim, { width: 3600, height: 4800, ppi: 300 });
  assert.equal(poster.bleedMm, 0);
  const sign = settings('Plastic Yard Sign', { size: '18 x 24' });
  assert.equal(sign.bleedMm, 6.35);
  assert.equal(artboardSize(sign).width, 5550);
  assert.equal(artboardSize(sign).height, 7350);
  const rotated = settings('Plastic Yard Sign', { size: '24 x 18' });
  assert.equal(artboardSize(rotated).height, 5550);
  assert.equal(artboardSize(rotated).width, 7350);
  const next = productPatch(product('All-Over Print Backpack'));
  assert.equal(next.bleedMm, 0);
  assert.equal(details(next.product).dimensions, null);
});
test('catalog colors are validated, stay separate from painted ink and preserve material limits', () => {
  const state = settings('Comfort Colors Rope Cap', { color: 'Moss' });
  assert.equal(details(state.product).background, '#515c52');
  assert.equal(state.trim.width, 1770);
  const { colors, base } = outputPalette({
    ...state,
    stops: Array(4).fill('#123456'),
    colorMode: 'endpoints',
  });
  assert.notEqual(base.paper, base.ink);
  const svg = renderFlat({ ...state, ...base }, colors);
  assert.match(svg, /mask="url\(#substrate\)"/);
  assert.doesNotMatch(svg, /#515c52/i);
  assert.equal(details(product('Ceramic Mug with Color Inside')).background, null);
  assert.throws(() => readSnapshot({ ...state, product: { ...state.product, color: 'bad' } }));
  assert.throws(() => readSnapshot({ ...state, product: { ...state.product, area: 'bogus' } }));
  assert.throws(() => readSnapshot({ ...state, colorTarget: 'screen' }));
  const knit = settings('Knitted Blanket');
  assert.equal(knit.trim.width, 530);
  assert.equal(knit.colorTarget, 'knit');
  assert.equal(details(knit.product).background, null);
  const palette = outputPalette(knit);
  assert.ok(new Set([...palette.colors, palette.base.ink, palette.base.paper]).size <= 4);
});
test('Generate obeys individual on and off pins, whole palette and output, even with a random base pair', () => {
  const s = readSnapshot({
    ...settings('Comfort Colors Rope Cap'),
    colorMode: 'random',
    pins: ['weights:4', 'weights:1', 'motifs:Arcs', 'motifs:Waves', 'output', 'columns', 'palette'],
  });
  for (let i = 0; i < 25; i++) {
    const next = readSnapshot({ ...s, ...variation(s, i) });
    assert.ok(next.motifs.includes('Arcs') && !next.motifs.includes('Waves'));
    assert.ok(next.weights.includes(4) && !next.weights.includes(1));
    assert.equal(next.columns, s.columns);
    assert.equal(next.flatSeed, i);
    assert.deepEqual(outputPalette(next), outputPalette(s));
    assert.deepEqual(next.product, s.product);
    assert.deepEqual(next.trim, s.trim);
  }
});
test('variation explores all groups and respects pinned curve points and group selections', () => {
  const state = readSnapshot({ ...example(), pins: ['output', 'stop:1'] });
  const changed = new Set();
  for (let i = 0; i < 50; i++) {
    const next = readSnapshot({ ...state, ...variation(state, 200 + i) });
    assert.equal(state.stops[1], next.stops[1]);
    for (const key of Object.keys(state))
      if (JSON.stringify(state[key]) !== JSON.stringify(next[key])) changed.add(key);
  }
  for (const key of [
    'flatSeed',
    'columns',
    'span',
    'gutter',
    'coverage',
    'fillMode',
    'frameIndex',
    'motifs',
    'weights',
    'count',
    'shift',
    'space',
    'colorMode',
    'stops',
    'edgeToEdge',
  ])
    assert.ok(changed.has(key), key);
  const fixed = { ...state, pins: ['flatSeed', 'motifs', 'weights', 'output', 'stops'] };
  const next = { ...fixed, ...variation(fixed, 121) };
  for (const key of fixed.pins) assert.deepEqual(next[key], fixed[key]);
});

test('server transfer requires the connected owner and uses one hidden product, one variant and one placement', async () => {
  const selection = product('Econscious Organic Cotton Tote', { color: 'Oyster', area: 'front' });
  const env = {
    FOURTHWALL_OWNER_ID: 'owner',
    FOURTHWALL_API_USERNAME: 'name',
    FOURTHWALL_API_PASSWORD: crypto.randomUUID(),
  };
  const bytes = new Uint8Array(50);
  [0x89504e47, 0x0d0a1a0a, 13, 0x49484452, 1500, 1500].forEach((v, i) =>
    new DataView(bytes.buffer).setUint32(i * 4, v),
  );
  const req = (user = 'owner', origin = 'https://local.test') =>
    new Request('https://local.test/api/fourthwall', {
      method: 'POST',
      body: bytes,
      headers: {
        origin,
        'oai-authenticated-user-id': user,
        'content-type': 'image/png',
        'x-composition': encodeURIComponent(JSON.stringify(selection)),
      },
    });
  const calls = [];
  const stub = async (url, init) => {
    calls.push(url);
    if (url.endsWith('upload-url'))
      return Response.json({
        uploadUrl: 'https://storage.googleapis.com/fixture',
        fileUrl: 'https://cdn.fourthwall.com/fixture',
      });
    if (url.endsWith('/fixture')) {
      assert.equal(init.headers['x-goog-content-length-range'], '0,50');
      assert.equal(init.headers.Authorization, undefined);
      return new Response();
    }
    if (url.endsWith('/images')) return Response.json({ id: 'img_test' });
    assert.ok(url.endsWith('/products'));
    const body = JSON.parse(init.body);
    assert.equal(body.publishOnCreate, false);
    assert.deepEqual(body.colors, ['Oyster']);
    assert.deepEqual(body.sizes, [selection.size]);
    assert.equal(body.regions[0].region, 'front');
    return Response.json({ productId: 'hidden' });
  };
  assert.equal((await fourthwallRequest(req(), {}, stub)).status, 403);
  assert.equal((await fourthwallRequest(req('visitor'), env, stub)).status, 403);
  assert.equal(
    (await fourthwallRequest(req('owner', 'https://third.test'), env, stub)).status,
    403,
  );
  assert.equal(calls.length, 0);
  assert.equal((await fourthwallRequest(req(), env, stub)).status, 201);
  assert.equal(calls.length, 4);
  bytes[19] = 0;
  assert.equal((await fourthwallRequest(req(), env, stub)).status, 400);
  assert.equal(calls.length, 4);
});

test('black and white products leave the last curve point editable without changing fabric or print limits', () => {
  for (const [id, color, target] of [
    ['pro_LVWLC7h_Qey5goIzGprfug', 'Black', 'print'],
    ['pro_k66ZW4fsRm6c2def3itltA', 'White', 'print'],
    ['pro_9qrmiEUEQ9-fq-zYZOr4ww', 'White', 'thread'],
    ['pro_9qrmiEUEQ9-fq-zYZOr4ww', 'Black', 'thread'],
  ]) {
    const product = selectionFor(products.get(id), { color });
    assert.equal(product.color, color);
    const s = readSnapshot({ ...example(), ...productPatch(product), pins: [], count: 2 });
    const surface = details(product).background.toUpperCase();
    const out = outputPalette(s);
    assert.equal(out.anchor, null);
    assert.equal(out.target, target);
    assert.equal(out.base.paper, surface);
    assert.ok(!out.matches.wanted.includes(surface));
    assert.match(renderFlat({ ...s, ...out.base }, out.colors), /mask="url\(#substrate\)"/);
    for (const space of ['rgb', 'lab', 'hsl']) {
      const design = { ...s, space };
      assert.deepEqual(curveStops(design), s.stops);
      assert.deepEqual(sampleColors(design), sampleColors({ ...design, product: null }));
      const edited = { ...design, stops: [...s.stops.slice(0, 3), '#F02C31'] };
      assert.notDeepEqual(outputPalette(edited).colors, out.colors);
      assert.equal(outputPalette(edited).base.paper, surface);
    }
    const next = variation(s, 91);
    assert.equal(next.product.color, color);
    assert.notEqual(next.stops[3], s.stops[3]);
    assert.equal(variation({ ...s, pins: ['stop:3'] }, 91).stops[3], s.stops[3]);
  }
});

test('switching from a black cap to Walnut and back preserves edits to the free endpoint', () => {
  const cap = settings('AS Colour Frame Cap', { color: 'Black' });
  cap.stops[3] = '#C04EC0';
  const walnut = selectProduct(cap, { ...cap.product, color: 'Walnut' });
  assert.equal(curveStops(walnut)[3], '#533E32');
  const black = readSnapshot(selectProduct(walnut, cap.product));
  assert.equal(curveStops(black)[3], '#C04EC0');
});

test('the product surface fixes the curve end, including when output and palette are unpinned', () => {
  const initial = settings('Econscious Organic Cotton Tote', { color: 'Oyster', area: 'front' });
  let state = { ...initial, pins: [], bleedMm: 1 };
  const varied = new Set();
  for (let i = 0; i < 25; i++) {
    state = readSnapshot({ ...state, ...variation(state, i) });
    assert.equal(state.product.color, 'Oyster');
    assert.equal(curveStops(state)[3], '#F6EBCD');
    assert.equal(outputPalette(state).base.paper, '#F6EBCD');
    assert.equal(state.stops[3], initial.stops[3]);
    assert.deepEqual(state.pins, []);
    varied.add(curveStops(state)[2]);
  }
  assert.ok(varied.size > 1);
  const free = { ...state, ...selectProduct(state, null) };
  assert.equal(curveStops(free)[3], initial.stops[3]);
  assert.equal(outputPalette(free).anchor, null);
  assert.notEqual(variation(free, 91).stops[3], initial.stops[3]);
});

test('product changes move the plotted endpoint and resample each surface without overwriting edits', () => {
  const tote = settings('Econscious Organic Cotton Tote', { color: 'Black', area: 'front' });
  const state = { ...tote, ...selectProduct(tote, tote.product), bleedMm: 1 };
  state.otherAreas[0].stops[0] = '#DEADAB';
  const updated = readSnapshot({
    ...state,
    ...selectProduct(state, { ...state.product, color: 'Oyster' }),
  });
  assert.equal(updated.bleedMm, 1);
  assert.equal(updated.otherAreas[0].stops[0], '#DEADAB');
  for (const design of [updated, ...updated.otherAreas]) {
    assert.equal(outputPalette(design).anchor, '#F6EBCD');
    for (const space of ['rgb', 'lab', 'hsl']) {
      const s = { ...design, count: 2, shift: 35, space };
      const manual = { ...s, product: null, stops: [...s.stops.slice(0, 3), '#F6EBCD'] };
      assert.deepEqual(
        outputPalette(s).requested.slice(1, -1),
        sampleColors(manual, 3).slice(0, 2),
      );
      assert.ok(outputPalette(s).colors.every(inReference));
      assert.deepEqual(curvePlot(s, homeCamera()).handles, curvePlot(manual, homeCamera()).handles);
      assert.notDeepEqual(
        outputPalette(s).colors,
        outputPalette({ ...s, product: tote.product }).colors,
      );
    }
  }
});

test('a material is a single locked swatch outside the printable thread budget', () => {
  const cap = settings('Comfort Colors Rope Cap', { color: 'Moss' });
  for (const colorMode of ['pure', 'luminance', 'endpoints', 'random', 'custom']) {
    const state = { ...cap, count: 12, colorMode };
    const { colors, base, requested, matches, anchor } = outputPalette(state, true);
    assert.equal(base.paper, '#515C52');
    assert.equal(requested.at(-1), anchor);
    assert.ok(!matches.wanted.includes(anchor));
    assert.ok(!matches.thread.has(anchor));
    assert.equal(colors.length, 12);
    assert.ok(new Set([base.ink, ...colors]).size <= 6);
    assert.ok(!colors.includes(anchor));
    assert.doesNotMatch(renderFlat({ ...state, ...base }, colors), /#515c52/i);
  }
});

test('unpinned trim colors still vary independently of print area, size and custom bleed', () => {
  const s = {
    ...settings('Premium Framed Art Print'),
    pins: ['productArea', 'productSize'],
    bleedMm: 1,
  };
  const colors = new Set();
  for (let i = 0; i < 20; i++) {
    const next = readSnapshot({ ...s, ...variation(s, i) });
    assert.equal(next.product.area, s.product.area);
    assert.equal(next.product.size, s.product.size);
    assert.equal(next.bleedMm, 1);
    colors.add(next.product.color);
  }
  assert.ok(colors.size > 1);
});

test('switching product, print area or size fully replaces the previous sheet even with output pinned', () => {
  let state = readSnapshot({
    ...example(),
    pins: ['output'],
    trim: { width: 1400, height: 1200, ppi: 92 },
    bleedMm: 3.175,
    customSize: true,
  });
  function switchTo(name, opts) {
    const next = product(name, opts);
    state = readSnapshot({ ...state, ...selectionPatch(state.product, next) });
    assert.deepEqual(state.pins, ['output']);
    const { width, height, ppi } = artboardSize(state);
    return [width, height, ppi, state.bleedMm];
  }
  assert.deepEqual(switchTo('Plastic Yard Sign', { size: '24 x 18' }), [7350, 5550, 300, 6.35]);
  assert.deepEqual(switchTo('All-Over Print Backpack'), [1400, 1400, 300, 0]);
  assert.deepEqual(
    switchTo('All-Over Print Basic Pillow Case', { size: '20" x 12"' }),
    [3000, 1800, 150, 0],
  );
  assert.deepEqual(switchTo('Comfort Colors Rope Cap'), [1770, 600, 300, 0]);
  state.bleedMm = 3;
  assert.deepEqual(switchTo('Comfort Colors Rope Cap', { color: 'Moss' }), [1841, 671, 300, 3]);
  assert.deepEqual(
    switchTo('Comfort Colors Rope Cap', { area: 'embroidery_back' }),
    [600, 300, 300, 0],
  );
  assert.deepEqual(
    switchTo('Enhanced Matte Paper Poster', { size: '12" x 16"' }),
    [3600, 4800, 300, 0],
  );
  assert.deepEqual(
    switchTo('Enhanced Matte Paper Poster', { size: '10" x 10"' }),
    [3000, 3000, 300, 0],
  );
  assert.deepEqual(switchTo('Plastic Yard Sign', { size: '18 x 24' }), [5550, 7350, 300, 6.35]);
});

test('span follows the longer trim axis in saved prints, variations and pinned grids', () => {
  const landscape = readSnapshot({ ...example(), columns: 14, span: 14, format: 'Landscape' });
  const tall = readSnapshot({
    ...landscape,
    trim: { width: 300, height: 2700, ppi: 150 },
    span: 126,
    bleedMm: 4,
  });
  assert.equal(tileSpanLimit(landscape), 14);
  assert.equal(tileSpanLimit(tall), 126);
  assert.throws(() => readSnapshot({ ...tall, span: 127 }));
  assert.equal(tileSpanLimit({ ...tall, trim: { width: 900, height: 1200, ppi: 300 } }), 19);
  let largest = 0;
  for (let seed = 1; seed <= 60; seed++) {
    const changed = { ...tall, ...variation({ ...tall, pins: ['columns', 'output'] }, seed) };
    assert.ok(changed.span >= 1 && changed.span <= tileSpanLimit(changed));
    largest = Math.max(largest, changed.span);
    const next = { ...landscape, ...variation({ ...landscape, pins: [] }, seed) };
    assert.ok(next.span >= 1 && next.span <= tileSpanLimit(next));
    assert.equal(variation({ ...tall, pins: ['span'] }, seed).span, undefined);
  }
  assert.ok(largest > 14);
  const tiles = partition(14, 126, 126, 42);
  assert.ok(tiles.some((tile) => tile.h > 14));
  assert.equal(
    tiles.reduce((total, t) => total + t.w * t.h, 0),
    14 * 126,
  );
});

test('manual artwork scales only unsized panels and preserves custom size, bleed and automatic templates', () => {
  const bag = settings('All-Over Print Duffle Bag', { area: 'label_inside' });
  const item = details(bag.product).item;
  assert.equal(item.desktopDesigner, true);
  assert.equal(hasAutomaticPlacement(item), false);
  assert.equal(item.areas.length, 6);
  assert.deepEqual([bag.trim.width, bag.trim.height], [1400, 1400]);
  const original = structuredClone(bag);
  const source = productArtwork(bag);
  assert.equal(source.provisional, true);
  assert.deepEqual([source.width, source.height], [4000, 4000]);
  assert.equal(source.reason, 'Manual placement');
  assert.deepEqual(bag, original);
  const userSize = productArtwork({
    ...bag,
    customSize: true,
    trim: { width: 2700, height: 1650, ppi: 300 },
    bleedMm: 3.175,
  });
  assert.deepEqual([userSize.width, userSize.height], [2775, 1725]);
  assert.equal(userSize.provisional, false);
  assert.equal(userSize.reason, 'Manual placement');
  const tote = settings('Econscious Organic Cotton Tote', { color: 'Oyster', area: 'front' });
  assert.equal(hasAutomaticPlacement(details(tote.product).item), true);
  const area = productArtwork(tote);
  assert.deepEqual([area.width, area.height, area.reason], [1500, 1500, '']);
  assert.equal(productArtwork({ ...tote, bleedMm: 2 }).reason, 'Restore template bleed');
});

test('colored mug interiors guide the curve but never replace the printable exterior', () => {
  const red = { ...settings('Ceramic Mug with Color Inside', { color: 'Red' }), pins: [] };
  const blue = readSnapshot(selectProduct(red, { ...red.product, color: 'Blue' }));
  assert.equal(details(red.product).interior.toUpperCase(), '#E32A2D');
  assert.equal(outputPalette(red).anchor, '#E32A2D');
  assert.equal(outputPalette(blue).anchor, '#1E9FCD');
  assert.equal(curveStops(blue)[3], '#1E9FCD');
  assert.deepEqual(blue.stops, red.stops);
  assert.notDeepEqual(outputPalette(red).colors, outputPalette(blue).colors);
  assert.notDeepEqual(
    curvePlot(red, homeCamera()).handles[3],
    curvePlot(blue, homeCamera()).handles[3],
  );
  for (const patch of [{}, variation(blue, 42), shuffleGroup(blue, 'palette', 17)]) {
    const s = readSnapshot({ ...blue, ...patch });
    assert.equal(s.product.color, 'Blue');
    const { anchor, surface, base, colors, requested } = outputPalette(s);
    assert.equal(anchor, '#1E9FCD');
    assert.equal(surface, null);
    assert.equal(requested.length, s.count + 2);
    assert.notEqual(base.paper, anchor);
    assert.doesNotMatch(renderFlat({ ...s, ...base }, colors), /id="substrate"/);
  }
  const black = selectProduct(blue, { ...blue.product, color: 'Black' });
  assert.equal(outputPalette(black).anchor, null);
  assert.deepEqual(curveStops(black), red.stops);
  assert.notEqual(variation(black, 42).stops[3], black.stops[3]);
});

test('a pinned background reaches bleed while the product substrate still shows through the tiles', () => {
  const current = settings('Econscious Organic Cotton Tote', { color: 'Oyster', area: 'front' });
  const s = {
    ...current,
    fillMode: 'background',
    frameIndex: 0,
    pins: ['fillMode', 'frameIndex'],
    bleedMm: 3.175,
  };
  const other = selectProduct(s, s.product).otherAreas[0];
  assert.equal(other.fillMode, 'background');
  assert.equal(other.frameIndex, 0);
  const { width, height, inset } = artboardSize(s);
  const { base, colors } = outputPalette(s);
  const svg = renderFlat({ ...s, ...base }, colors);
  const bounds =
    'x="' + -inset + '" y="' + -inset + '" width="' + width + '" height="' + height + '"';
  assert.ok(
    svg.includes('maskUnits="userSpaceOnUse" ' + bounds + '><rect ' + bounds + ' fill="white"/>'),
  );
  assert.ok(
    svg.includes('<g mask="url(#substrate)"><rect ' + bounds + ' fill="' + base.ink + '"/>'),
  );
  assert.ok(!svg.includes(base.paper));
});
