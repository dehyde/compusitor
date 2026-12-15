import test from 'node:test';
import assert from 'node:assert/strict';
import { readDraft, rememberDraft } from '../draft.mjs';
import { example } from '../print-study/materials.mjs';
import { readSnapshot, selectProduct } from '../compositions.mjs';
import { products, selectionFor } from '../products.mjs';

function tab(storageBlocked) {
  const entries = new Map();
  return {
    get sessionStorage() {
      if (storageBlocked) throw Error('Storage blocked');
      return {
        setItem: (key, value) => entries.set(key, value),
        getItem: (key) => entries.get(key) ?? null,
      };
    },
    history: {
      state: { route: 'editor' },
      replaceState(value) {
        this.state = structuredClone(value);
      },
    },
  };
}

for (const blocked of [false, true]) {
  test(
    'a refresh recovers the latest design and its other areas via ' +
      (blocked ? 'history' : 'tab storage'),
    (t) => {
      t.after(() => {
        delete globalThis.window;
      });
      const first = tab(blocked);
      globalThis.window = first;
      const item = products.get('pro_YT1A19SGSt2ODfVZBqjKlA');
      const design = selectProduct(readSnapshot(example()), selectionFor(item, { color: 'Moss' }));
      assert.ok(design.otherAreas.length);
      rememberDraft(design);
      design.pins = [];
      design.fillMode = 'background';
      design.otherAreas[0].flatSeed = 4885;
      rememberDraft(design);
      const last = structuredClone(design);
      design.otherAreas[0].flatSeed = 101;
      assert.deepEqual(readSnapshot(readDraft()), last);
      assert.equal(first.history.state.route, 'editor');
      globalThis.window = tab(blocked);
      assert.equal(readDraft(), null);
      globalThis.window = first;
      assert.deepEqual(readDraft(), last);
    },
  );
}
