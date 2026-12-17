import test from 'node:test';
import assert from 'node:assert/strict';
import { example } from '../print-study/materials.mjs';
import { lattice, textures } from '../geometry.mjs';
import { readSnapshot, snapshot, selectProduct, syncAreaPins } from '../compositions.mjs';
import { outputPalette, productAnchor } from '../palette.mjs';
import { artboardSize } from '../artboard.mjs';
import { products, selectionFor } from '../products.mjs';
import { renderMatrix } from '../matrix.mjs';
import { printSVG } from '../save-panel.mjs';
import { variation, shuffleGroup } from '../variation.mjs';
import { motifGroups } from '../flat.mjs';

const matrix = readSnapshot({
  ...example(), mode: 'cube', cubes: 8, spacing: 17, angle: 45, seed: 123,
  faceGrid: 1, faceSpan: 1, cubeStyle: 'motifs', textures, accentContrast: true,
});
function render(state) {
  const { colors, base } = outputPalette(state);
  const tiles = [];
  const svg = renderMatrix({ ...state, ...base }, colors, tiles);
  return { svg, tiles };
}

test('cube projections stay inside trim at all cardinal angles and aspect ratios', () => {
  for (const shape of ['grid', 'square', 'circle']) {
    const cells = lattice(matrix.seed, shape === 'circle').slice(0, 64);
    assert.equal(new Set(cells.map(({ center }) => center.join(','))).size, 64);
    for (const angle of [0, 1, 45, 90, 126, 180, 239, 270, 359]) {
      const w = angle % 2 ? 300 : 1800, h = angle % 2 ? 1800 : 300;
      const { tiles, svg } = render({ ...matrix, shape, angle, placement: 'right',
        cubes: 64, edgeToEdge: true, trim: { width: w, height: h, ppi: 300 }, motifs: ['Heart'] });
      assert.equal(tiles.length, 64 * (angle % 90 === 0 ? 2 : 3));
      assert.equal(new Set(tiles.map((t) => t.id)).size, tiles.length);
      assert.doesNotMatch(svg, /undefined|NaN|Infinity|data-tile/);
      for (const tile of tiles) {
        assert.ok(tile.left >= 0 && tile.top >= 0);
        assert.ok(tile.left + tile.width <= w && tile.top + tile.height <= h);
        const [[x,y],[x1,y1],,[x2,y2]] = tile.polygon.split(' ').map(p => p.split(',').map(Number));
        assert.ok((x1 - x) * (y2 - y) > (y1 - y) * (x2 - x), 'faces never mirror');
      }
    }
  }
});
test('one global motif balance, stroke weight and square rules work across faces', () => {
  const s = { ...matrix, motifs: ['1:1 waves', 'Pills', 'Diagonals', 'Arcs'],
    weights: [2], motifBalance: [25,25,25,25] };
  const { tiles } = render(s);
  assert.deepEqual(Object.values(motifGroups).map(g => tiles.filter(t => g.includes(t.motif)).length),
    [6,6,6,6]);
  assert.ok(tiles.every(t => t.level === 2));
  const multi = render({ ...s, faceGrid: 3, faceSpan: 3,
    singleCellShapes: true, requireSquareShapes: true }).tiles;
  assert.ok(multi.length > tiles.length);
  assert.ok(multi.some(t => !t.shapesAllowed));
  for (const t of multi) {
    const [, , , , , , , w, h] = t.id.split(':');
    assert.equal(t.motif === '1:1 waves', w === h);
  }
});
test('edits remain on the same physical side through camera changes and reopen in exports', () => {
  const { tiles, svg } = render(matrix);
  const id = tiles.find(t => t.id.startsWith('m:123:0:0:')).id;
  const edited = { ...matrix, tileEdits: { [id]: { motif: 'Smiley', foreground: 0, background: 1, level: 1 } } };
  assert.notEqual(printSVG(edited), svg);
  for (const angle of [15, 45, 130, 225, 315, 0, 45]) {
    const next = readSnapshot(JSON.parse(JSON.stringify(snapshot({ ...edited, angle }))));
    const view = render(next);
    assert.equal(view.svg, printSVG(next));
    const matches = view.tiles.filter(t => t.edited);
    assert.equal(matches.length, Number(angle > 0 && angle < 180));
    if (matches.length) assert.equal(matches[0].motif, 'Smiley');
  }
  const solid = render({ ...matrix, tileEdits: { [id]: { solid: true, background: 0 } } });
  assert.equal(solid.tiles.filter(t => t.solid).length, 1);
});
test('both styles share physical size, print targets, area pins and product knockouts', () => {
  const item = products.get('pro_YT1A19SGSt2ODfVZBqjKlA');
  const project = selectProduct(matrix, selectionFor(item, { color: 'Moss' }));
  assert.ok(productAnchor(project));
  assert.equal(outputPalette(project).target, 'thread');
  const next = selectProduct(project, { ...project.product, area: 'embroidery_back' });
  next.pins = ['angle', 'flatSeed', 'palette', 'motifs', 'faceGrid'];
  Object.assign(next, { angle: 175, seed: 829, faceGrid: 2, motifBalance: [0,0,0,100] });
  syncAreaPins(next);
  const reopened = readSnapshot(JSON.parse(JSON.stringify(next)));
  for (const s of [reopened, ...reopened.otherAreas]) {
    assert.equal(s.mode, 'cube');
    assert.equal(s.angle, 175);
    assert.equal(s.faceGrid, 2);
    assert.equal(s.seed, 829);
    assert.deepEqual(s.motifBalance, next.motifBalance);
    const { width, height } = artboardSize(s);
    for (const cubeStyle of ['motifs','classic']) {
      const svg = printSVG({ ...s, cubeStyle });
      assert.ok(svg.includes('width="' + width + '" height="' + height + '"'));
      assert.match(svg, /mask id="substrate"/);
    }
  }
  const wide = { ...matrix, trim: { width: 1600, height: 1200, ppi: 300 },
    bleedMm: 3.175, fillMode: 'background' };
  assert.match(printSVG(wide), /x="-37.5" y="-37.5" width="1675" height="1275"/);
});
test('variation changes matrix geometry and motif selections, respects pins and leaves flat controls alone', () => {
  const s = { ...matrix, pins: ['shape','output','angle','flatSeed','palette','motifs','faceGrid'] };
  const roll = variation(s, 426);
  assert.deepEqual(roll, variation(s, 426));
  for (const k of ['shape','angle','seed','flatSeed','stops','motifs','columns','span','faceGrid'])
    assert.ok(!(k in roll));
  for (const k of ['cubes','spacing','faceSpan','weights','gutter'])
    assert.ok(k in roll);
  const unlocked = variation(matrix, 555);
  assert.equal(unlocked.seed, 555);
  assert.ok(unlocked.motifs.length);
  assert.ok(unlocked.weights.length);
  assert.deepEqual(shuffleGroup(s,'motifs',123), {});
  const classic = variation({ ...matrix, cubeStyle: 'classic' }, 411);
  assert.ok(classic.textures.length);
  assert.ok(!classic.motifs);
});
test('matrix files reject invalid geometry, edits and textures', () => {
  for (const patch of [{ angle: -1 }, { faceGrid: 0 }, { faceSpan: 12 }, { cubes: 65 },
    { textures: ['unknown'] }, { cubeStyle: 'foo' }, { spacing: 100 }, { seed: -1 },
    { tileEdits: { 'm:123:0:0:1:0:0:1:1': { foreground: '#aaaaaa' } } }])
    assert.throws(() => readSnapshot({ ...matrix, ...patch }));
});
