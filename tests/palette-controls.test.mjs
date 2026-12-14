import assert from 'node:assert/strict';
import test from 'node:test';
import { grabPoint, dragPoint, curvePlot, sampleColors, palettes } from '../palette.mjs';
import { homeCamera, orbit } from '../vendor/color-coordinates/camera.mjs';
import {
  spaces,
  isEditablePosition,
  controlPosition,
  fromHex,
  samplePaletteCurve,
  hex,
} from '../vendor/color-coordinates/model.mjs';

for (const space of ['rgb', 'hsl', 'lab']) {
  test(`${space}: free handles retain depth under orbit and affect the sampled colors`, () => {
    const state = {
      space,
      count: 7,
      shift: 0,
      allowOutside: true,
      stops: [...palettes[0].stops],
      freeHandles: Array(4).fill(null),
    };
    const camera = homeCamera();
    for (const index of [1, 2]) {
      const grab = grabPoint(state, camera, index);
      const dx = index === 1 ? 180 : -170;
      const { handle, color } = dragPoint(grab, dx, 50);
      assert.equal(handle.space, space);
      assert.equal(isEditablePosition(spaces[space], handle.position), false);
      state.freeHandles[index] = handle;
      state.stops[index] = color;
      const [x, y, z] = curvePlot(state, camera).handles[index];
      assert.ok(
        Math.abs(x - grab.origin[0] - dx) < 1e-6 && Math.abs(y - grab.origin[1] - 50) < 1e-6,
      );
      assert.ok(Math.abs(z - grab.depth) < 1e-6);
      assert.notDeepEqual(
        sampleColors(state),
        sampleColors({ ...state, freeHandles: Array(4).fill(null) }),
      );
      const colors = sampleColors(state);
      const expected = samplePaletteCurve(
        state.stops.map(fromHex),
        spaces[space],
        state.count,
        null,
        state.freeHandles,
      );
      assert.deepEqual(
        colors,
        expected.map((p) => hex(p.rgb)),
      );
      assert.equal(colors[0], state.stops[0]);
      assert.equal(colors.at(-1), state.stops[3]);
      orbit(camera, 80, -20);
      assert.notDeepEqual(curvePlot(state, camera).handles[index], [x, y, z]);
      assert.deepEqual(sampleColors(state), colors);
    }
    state.allowOutside = false;
    state.freeHandles.fill(null);
    for (const index of [0, 1, 2, 3]) {
      const { handle, color } = dragPoint(grabPoint(state, camera, index), 500, 400);
      assert.equal(handle, null);
      assert.ok(
        isEditablePosition(spaces[space], controlPosition(spaces[space], fromHex(color), null)),
      );
    }
  });
}
