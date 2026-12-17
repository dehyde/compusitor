import {gridSettings} from './ornament-grid.mjs';
import { readDraft, rememberDraft } from './draft.mjs';
import { createProductPanel } from './product-panel.mjs';
import { details, methodName } from './products.mjs';
import { variation } from './variation.mjs';
import { chooseAccent } from './accent.mjs';
import { setupBalance } from './motif-balance.mjs';
import { shapeDefaults, isFloating, shapeGrid, moveShape } from './silhouette.mjs';
import { artboardSize } from './artboard.mjs';
import { setupBorderPicker } from './border-picker.mjs';
import { setupPins } from './pins.mjs';
import { materialDots } from './print-colors.mjs';
import { createSizePanel } from './size-panel.mjs';
import { textures, cubeRanges } from './geometry.mjs';
import {
  ornamentDefaults, ornamentRanges, ornamentChoices, upgradeDraftBorders, gridUpgrade,
  validOrnament, ornamentSpanLimit, ornamentStudy,
} from './ornament.mjs';
import {
  motifGroups,
  drawMotif,
  tileSpanLimit,
  motifs,
  frameSwatches,
  weightLevels,
  originalWeights,
  strokeWidth,
} from './flat.mjs';
import { palettes, outputPalette, luminance } from './palette.mjs';
import { targets, garmentAdvice } from './print-colors.mjs';
import {
  defaultPins,
  flatRanges,
  metadataId,
  snapshot,
  readSnapshot,
  selectProduct,
  syncAreaPins,
  isColorMode,
  isFreeHandle,
} from './compositions.mjs';
import { createSavePanel, exportArtwork, rendererFor } from './save-panel.mjs';
import { createCurveEditor } from './curve-editor.mjs';
import { createTileEditor } from './tile-editor.mjs';

const $ = (id) => document.getElementById(id);
const defaults = {
  ...shapeDefaults,
  ...ornamentDefaults,
  mode: 'flat',
  colorMode: 'pure',
  colorTarget: 'screen',
  flatSeed: 60518,
  columns: 6,
  span: 3,
  gutter: 4,
  fillMode: 'none',
  frameIndex: 0,
  motifs: [...motifs],
  motifBalance: null,
  singleCellShapes: false,
  requireSquareShapes: false,
  tileEdits: {},
  weights: [...weightLevels],
  roundWaveStyle: 'symmetric',
  seed: 81427,
  cubes: 28,
  faceGrid: 1,
  faceSpan: 1,
  cubeStyle: 'motifs',
  spacing: 0,
  angle: 45,
  textures: [...textures],
  format: 'Landscape',
  trim: null,
  product: null,
  otherAreas: [],
  pins: defaultPins,
  paletteSeed: null,
  customSize: false,
  bleedMm: 0,
  edgeToEdge: false,
  stops: [...palettes[0].stops],
  allowOutside: true,
  freeHandles: [null, null, null, null],
  space: 'rgb',
  count: 5,
  shift: 0,
  coverage: 36,
  accentContrast: true,
  contrastMode: 'auto',
  paper: '#FCFBF5',
  ink: '#232521',
};
const ranges = { ...flatRanges, ...cubeRanges, ...ornamentRanges, rosetteCount:['Rosettes across',1,4,''] };
let upgradeBorders = false, upgradeGrid = false;
function restore() {
  try {
    const saved = readDraft();
    upgradeBorders = saved && !saved.borderLibrary;
    upgradeGrid = saved && !saved.gridRevision && saved.bands?.length === 5;
    if (upgradeGrid) saved.gridBorders = false;
    // Keep the user's previously chosen paper and ink when migrating saved work.
    if (saved && !Object.hasOwn(saved, 'colorMode')) saved.colorMode = 'custom';
    // Older saves contain the cube settings, with no flat editor fields yet.
    const s = { ...structuredClone(defaults), ...saved };
    if (saved?.mode === 'cube' && !saved.cubeStyle) {
      s.cubeStyle = 'classic';
      s.gutter = 0;
      s.fillMode = 'background';
      s.frameIndex = -1;
    }
    if (saved && !Object.hasOwn(saved, 'accentContrast')) s.accentContrast = null;
    // Apply the symmetry fix to an existing draft. Explicitly saved prints
    // open through readSnapshot and retain their original concentric arcs.
    if (s.roundWaveStyle === 'bands') s.roundWaveStyle = defaults.roundWaveStyle;
    // Retiring Steps must not reset the seed, palette or other controls.
    if (Array.isArray(s.motifs) && s.motifs.includes('Steps')) {
      s.motifs = s.motifs.filter((name) => name !== 'Steps');
      if (!s.motifs.length) s.motifs = ['Round waves'];
    }
    if (
      !['flat', 'cube', 'ornament'].includes(s.mode) ||
      !validOrnament(s) ||
      !['classic', 'motifs'].includes(s.cubeStyle) ||
      !Number.isInteger(s.seed) ||
      s.seed < 0 ||
      s.seed > 4294967295 ||
      !Array.isArray(s.textures) ||
      !s.textures.length ||
      !s.textures.every((x) => textures.includes(x))
    )
      return structuredClone(defaults);
    if (!isColorMode(s.colorMode)) s.colorMode = 'pure';
    if (saved?.solidFrame === true && saved.fillMode === undefined) s.fillMode = 'frame';
    if (!Number.isInteger(s.frameIndex) || s.frameIndex < -1 || s.frameIndex > s.count)
      s.frameIndex = 0;
    // Inner curve handles remain free to move beyond the display gamut.
    s.allowOutside = true;
    if (!Array.isArray(s.freeHandles) || s.freeHandles.length !== 4) {
      s.freeHandles = [null, null, null, null];
    }
    s.freeHandles = s.freeHandles.map((handle, i) => (isFreeHandle(handle, i) ? handle : null));
    Object.assign(s, readSnapshot(s));
    for (const [key, [, min, max]] of Object.entries(cubeRanges)) {
      if (!Number.isInteger(s[key]) || s[key] < min || s[key] > max)
        return structuredClone(defaults);
    }
    return Object.fromEntries(Object.keys(defaults).map((key) => [key, s[key]]));
  } catch {
    return structuredClone(defaults);
  }
}
function openArtwork(value) {
  return { ...value, mode: value.mode ?? 'flat', ...selectProduct(value, value.product) };
}
let state = openArtwork(restore());
const requestedMode = new URLSearchParams(location.search).get('mode');
if (['flat', 'cube', 'ornament'].includes(requestedMode)) state.mode = requestedMode;
const seedKey = () => (state.mode === 'cube' ? 'seed' : 'flatSeed');
let pending = null;
const undo = [],
  redo = [];
function begin() {
  pending ??= structuredClone(state);
}
function commit() {
  if (pending && JSON.stringify(pending) !== JSON.stringify(state)) {
    undo.push(pending);
    if (undo.length > 80) undo.shift();
    redo.length = 0;
  }
  pending = null;
  updateHistory();
}
function change(patch) {
  begin();
  if (Object.hasOwn(patch, 'product') && !Object.hasOwn(patch, 'otherAreas')) {
    const selection = selectProduct(state, patch.product);
    if (selection.product) state.mode = selection.mode ?? 'flat';
    Object.assign(state, selection);
  }
  Object.assign(state, patch);
  commit();
  draw();
}
function history(from, to) {
  commit();
  if (!from.length) return;
  to.push(state);
  state = from.pop();
  draw();
}
function updateHistory() {
  $('undo').disabled = !undo.length;
  $('redo').disabled = !redo.length;
}

const iconPaths = {
  unlock: '<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0M12 15v2"/>',
  lock: '<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3M12 15v2"/>',
  gallery:
    '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  pin: '<path d="M8 3h8l-1 7 4 4v1H5v-1l4-4-1-7Zm4 12v6"/>',
  eye: '<path d="M2 12Q12-3 22 12Q12 27 2 12Z"/><circle cx="12" cy="12" r="3"/>',
  bag: '<path d="M5 7h14l1 14H4L5 7Zm4 1V6a3 3 0 0 1 6 0v2"/>',
  flat: '<rect x="3" y="3" width="18" height="18" rx="1"/><path d="M3 13h18M13 3v10m-6 0v8"/>',
  ornament: '<circle cx="12" cy="12" r="10"/><path d="M12 4l2.4 5.6L20 12l-5.6 2.4L12 20l-2.4-5.6L4 12l5.6-2.4Z"/>',
  cube: '<path d="m12 2 9 5v10l-9 5-9-5V7Zm0 10 9-5m-9 5L3 7m9 5v10"/>',
  Rings: '<circle cx="12" cy="12" r="7" stroke-width="4"/>',
  'Spread arcs':
    '<path d="M2 13A20 20 0 0 1 13 2M2 22A20 20 0 0 1 22 2M8 22A14 14 0 0 1 22 8M14 22A8 8 0 0 1 22 14" stroke-width="2.8" stroke-linecap="butt"/>',
  Stripes:
    '<path d="M2 4h9M2 12h9M2 20h9M15 2v20M21 2v20" stroke-width="3" stroke-linecap="butt"/>',
  Diagonals: '<path d="m3 13 10-10M4 20 20 4m-8 17 9-9" stroke-width="3"/>',
  Pills: '<rect x="2" y="7" width="20" height="10" rx="5" fill="currentColor" stroke="none"/>',
  Crosses: '<path d="m6 6 12 12M18 6 6 18" stroke-width="4"/>',
  Dots: '<g fill="currentColor" stroke="none"><circle cx="7" cy="7" r="2.5"/><circle cx="17" cy="7" r="2.5"/><circle cx="7" cy="17" r="2.5"/><circle cx="17" cy="17" r="2.5"/></g>',
  Checker:
    '<path fill="currentColor" stroke="none" d="M3 3h6v6H3zM15 3h6v6h-6zM9 9h6v6H9zM3 15h6v6H3zM15 15h6v6h-6z"/>',
  Grid: '<path d="M3 3h18v18H3zM9 3v18M15 3v18M3 9h18M3 15h18" stroke-width="2"/>',
  Waves: '<path d="M2 8q2.5-7 5 0t5 0t5 0t5 0M2 16q2.5-7 5 0t5 0t5 0t5 0" stroke-width="2.5"/>',
  'Round waves':
    '<path d="M2 5c5 0 5 3 10 3s5-3 10-3M2 10.5c5 0 5 3 10 3s5-3 10-3M2 16c5 0 5 3 10 3s5-3 10-3" stroke-width="2.75" stroke-linecap="butt"/>',
  'Cropped waves':
    '<path d="M2 2h20v20H2z" stroke-width="1.5"/><path d="M2 7q5-4 10 0t10 0M2 12q5-4 10 0t10 0M2 17q5-4 10 0t10 0" stroke-width="2.5" stroke-linecap="butt"/>',
  '1:1 waves':
    '<path d="M2 3a9 9 0 0 1 9 9a1 1 0 0 0 1 1a1 1 0 0 0 1-1a9 9 0 0 1 9-9M2 7a5 5 0 0 1 5 5a5 5 0 0 0 10 0a5 5 0 0 1 5-5M2 11a1 1 0 0 1 1 1a9 9 0 0 0 18 0a1 1 0 0 1 1-1" stroke-width="2" stroke-linecap="butt"/>',
  undo: '<path d="M8 5 3 10l5 5M4 10h9c5 0 7 3 7 7"/>',
  redo: '<path d="m16 5 5 5-5 5m4-5h-9c-5 0-7 3-7 7"/>',
  bookmark: '<path d="M6 3h12v18l-6-4-6 4z"/>',
  trash: '<path d="M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7"/>',
  open: '<path d="M3 18V5h7l2 3h8v3M3 19l3-8h16l-3 8Z"/>',
  download: '<path d="M12 3v12m-4-4 4 4 4-4M4 16v4h16v-4"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  filter: '<path d="M3 5h18l-7 8v5l-4 2v-7Z"/>',
  arrow: '<path d="M4 12h15m-6-6 6 6-6 6"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  shuffle:
    '<path d="M3 6h3c5 0 7 12 12 12h3m-4-4 4 4-4 4M3 18h3c2 0 3.5-2 5-5m2-3c1.5-3 3-4 5-4h3m-4-4 4 4-4 4"/>',
  frame:
    '<path d="M3 9V4h5m8 0h5v5m0 6v5h-5M8 20H3v-5"/><rect x="7" y="8" width="10" height="8" rx=".5"/>',
  swap: '<path d="M3 7h18l-4-4M21 17H3l4 4" />',
  ratio: '<rect x="3" y="5" width="18" height="14" rx="1.5"/>',
  sliders:
    '<path d="M3 7h5m5 0h8M3 17h10m5 0h3"/><circle cx="10.5" cy="7" r="2.5"/><circle cx="15.5" cy="17" r="2.5"/>',
  curve:
    '<path d="M3 18c9 1 8-15 17-13"/><circle cx="3.5" cy="18" r="2" fill="currentColor"/><circle cx="20" cy="5" r="2" fill="currentColor"/>',
  Arcs: '<path d="M2 21A19 19 0 0 1 21 2M7 21A14 14 0 0 1 21 7M12 21a9 9 0 0 1 9-9" stroke-width="3"/>',
  Dot: '<circle cx="12" cy="12" r="5" fill="currentColor" stroke="none"/>',
  Solid: '<rect x="4" y="4" width="16" height="16" fill="currentColor" stroke="none"/>',
};
function icon(key) {
  return (
    '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round">' +
    iconPaths[key] +
    '</svg>'
  );
}
document.querySelectorAll('[data-icon]').forEach((el) => {
  el.innerHTML = icon(el.dataset.icon);
});
function setupRanges(parent, keys) {
  const container = $(parent);
  for (const key of keys) {
    const [label, min, max] = ranges[key];
    const row = document.createElement('div');
    row.innerHTML =
      '<div class="range-label"><label for="' +
      key +
      '">' +
      label +
      '</label><output for="' +
      key +
      '" id="' +
      key +
      '-value"></output></div><input type="range" id="' +
      key +
      '" min="' +
      min +
      '" max="' +
      max +
      '">';
    container.append(row);
    $(key).addEventListener('input', () => {
      begin();
      state[key] = Number($(key).value);
      if (key === 'count') state.frameIndex = Math.min(state.frameIndex, state.count);
      draw();
    });
    $(key).addEventListener('change', commit);
    $(key).addEventListener('blur', commit);
  }
}
setupRanges('shape-ranges', ['shapeSize', 'scatter']);
setupRanges('grid-controls', ['columns', 'span']);
setupRanges('gutter-controls', ['gutter']);
setupRanges('ornament-ranges', [...Object.keys(ornamentRanges), 'rosetteCount']);
const shapeKeys = ['shape', 'placement', 'edgeStyle', ...Object.keys(ornamentChoices)];
for (const key of shapeKeys) {
  $(key).onclick = (event) => {
    const value = event.target.closest('button')?.value;
    if (!value || value === state[key]) return;
    const patch = { [key]: value };
    // Side presets start at a chest-logo size. Preserve a custom logo size
    // when moving between sides, and always honor a pinned size.
    if (key === 'placement' && !state.pins.includes('shapeSize')) {
      if (value === 'center') patch.shapeSize = shapeDefaults.shapeSize;
      else if (
        state.placement === 'center' ||
        (Array.isArray(state.placement) && state.shapeSize > 45)
      )
        patch.shapeSize = 28;
    }
    change(patch);
  };
}
$('extra-padding').onchange = (e) => change({ edgeToEdge: !e.target.checked });
const drawBorders = setupBorderPicker({
  container: $('band-selectors'), getState: () => state, change, icon,
});
$('grid-upgrade').onclick = () => change(gridUpgrade(state));
function drawOrnament() {
  const grid = state.gridBorders && gridSettings(state);
  const count = grid ? grid.layers : state.layers;
  $('grid-upgrade').hidden = !!grid;
  $('rosetteCount').parentElement.hidden = !grid || state.inlay !== 'rosette';
  for (const key of ['borderWidth', 'rhythm', 'curvature'])
    $(key).parentElement.hidden = !!grid;
  document.querySelector('label[for="layers"]').textContent = grid ? 'Border rows' : 'Border layers';
  $('bands-label').parentElement.hidden = $('band-selectors').hidden = !count;
  drawBorders(count);
  if (grid) {
    const link = state.symmetry === 'free' ? 'Edit each tile independently.' :
      state.symmetry === 'mirror' ? 'Edits follow mirrored tiles.' : 'Edits follow repeated tiles.';
    const hint = state.inlay === 'rosette' ? 'Four corners form each rosette.' :
      'Select a tile to add its own border.';
    $('symmetry-hint').textContent = grid.cols + ' × ' + grid.rows + ' grid · ' + hint + ' ' + link;
    return;
  }
  const tiles = state.inlay === 'tiles';
  const triptych = state.ornamentLayout === 'triptych';
  const hints = {
    mirror: tiles ? (triptych ? 'Edits mirror across the center of the triptych.'
      : 'Edit one tile to change all four mirrored copies.') : 'Opposite sides reflect each other.',
    repeat: tiles ? 'Edit one tile to change all its copies.' : 'Repeat the same motif and color in each band.',
    free: tiles ? 'Select any tile to edit it independently.' : 'Vary the details independently around the border.',
  };
  $('symmetry-hint').textContent = hints[state.symmetry];
}
function drawComposition() {
  const floating = isFloating(state);
  const cube = state.mode === 'cube';
  const classic = cube && state.cubeStyle === 'classic';
  const labels = cube ? ['Fit matrix', 'Floating', 'Sphere'] : ['Full grid', 'Square', 'Circle'];
  for (const [i, label] of [...$('shape').querySelectorAll('button span')].entries())
    label.textContent = labels[i];
  $('edgeStyle-label').parentElement.hidden = $('edgeStyle').hidden = cube;
  const ornament = state.mode === 'ornament';
  const noTiles = ornament && state.inlay !== 'tiles';
  $('ornament-controls').hidden = !ornament;
  const parent = $(ornament && state.gridBorders ? 'ornament-ranges' : 'grid-controls');
  if ($('columns').parentElement.parentElement !== parent) parent.prepend($('columns').parentElement);
  if (ornament) drawOrnament();
  $('shape').hidden = $('shape-label').parentElement.hidden = ornament;
  $('grid-controls').hidden = cube || noTiles;
  $('cube-controls').hidden = !cube;
  $('classic-controls').hidden = !classic;
  $('face-controls').hidden = classic;
  $('faceSpan').parentElement.hidden = state.faceGrid === 1;
  for (const button of $('cube-style').children)
    button.setAttribute('aria-pressed', String(button.value === state.cubeStyle));
  $('cube-hint').textContent = classic
    ? 'The original mix of arcs, dots and solid faces. Drag to rotate.'
    : 'Select a tile to edit it. Drag a face to rotate.' + (floating ? ' Drag the space around it to move.' : '');
  $('weights').parentElement.hidden = classic;
  $('motifs').parentElement.hidden = classic || noTiles;
  $('single-cell-shapes').parentElement.hidden = cube && state.faceGrid === 1;
  $('grid-fill').hidden = floating;
  $('extra-padding').checked = !state.edgeToEdge;
  $('floating-controls').hidden = !floating;
  if (floating) {
    const { w, h } = artboardSize(state);
    const { left, top, side } = shapeGrid(w, h, state);
    $('placement-hint').textContent = Array.isArray(state.placement)
      ? 'X ' +
        Math.round(((left + side / 2) * 100) / w) +
        '% · Y ' +
        Math.round(((top + side / 2) * 100) / h) +
        '%'
      : cube ? 'Drag empty space' : 'Drag on canvas';
  }
  $('scatter').parentElement.hidden = cube || state.edgeStyle !== 'scatter';
  for (const key of shapeKeys)
    for (const button of $(key).children)
      button.setAttribute('aria-pressed', String(button.value === state[key]));
}
setupRanges('geometry-controls', ['cubes', 'spacing', 'angle']);
setupRanges('face-controls', ['faceGrid', 'faceSpan']);
$('cube-style').onclick = (e) => {
  const cubeStyle = e.target.closest('button')?.value;
  if (!cubeStyle || cubeStyle === state.cubeStyle) return;
  change({ cubeStyle });
};
setupRanges('palette-ranges', ['count', 'shift', 'coverage']);
function setupChoices(key, choices, attribute, hint, group = $(key)) {
  for (const name of choices) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'texture-btn';
    button.dataset[attribute] = name;
    if (name === 'Round waves')
      button.title = 'Shallow, overlapping waves with equal bands of both colors';
    if (name === 'Cropped waves') button.title = 'Round waves that extend past all four tile edges';
    if (name === '1:1 waves') button.title = 'The gap between waves equals the line width';
    if (name === 'Chevrons') button.title = 'A centered stack with an even inset';
    if (name === 'Chevron strip') button.title = 'A centered stripe continuing beyond both ends';
    if (name === 'Full chevrons') button.title = 'Full-width chevrons repeating past both ends';
    if (name === 'Chevron field') button.title = 'A repeating zigzag covering the tile';
    // Use the actual drawing for the new symbols, including their optical weights.
    const preview = iconPaths[name] ? icon(name) : key === 'motifs'
      ? '<svg aria-hidden="true" viewBox="0 0 120 120" overflow="hidden" fill="currentColor">' +
        drawMotif(name, 120, 120, 'currentColor', 0, /chevron/i.test(name) ? 2 : 3) + '</svg>'
      : '';
    button.innerHTML = preview + name;
    button.addEventListener('click', () => {
      const next = state[key].includes(name)
        ? state[key].filter((value) => value !== name)
        : [...state[key], name];
      if (!next.length) return announce(hint);
      if (name === 'Round waves') change({ motifs: next, roundWaveStyle: defaults.roundWaveStyle });
      else change({ [key]: next });
    });
    group.append(button);
  }
}
const weightLabels = ['Heavy', 'Bold', 'Regular', 'Light', 'Fine'];
for (const level of [...weightLevels].reverse()) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'texture-btn';
  button.dataset.weight = level;
  button.textContent = weightLabels[level - 1];
  button.style.setProperty('--weight', strokeWidth(level) + 'px');
  button.onclick = () => {
    const current = state.weights ?? originalWeights;
    const next = weightLevels.filter((n) =>
      n === level ? !current.includes(n) : current.includes(n),
    );
    if (!next.length) return announce('Keep at least one stroke weight selected.');
    change({ weights: next });
  };
  $('weights').append(button);
}
$('single-cell-shapes').onchange = (e) => change({ singleCellShapes: e.target.checked });
const drawBalance = setupBalance({ getState: () => state, begin, commit, draw, change });
$('require-square-shapes').onchange = (e) => change({ requireSquareShapes: e.target.checked });
for (const [label, names] of Object.entries(motifGroups)) {
  const row = document.createElement('div');
  row.className = 'motif-group';
  row.setAttribute('role', 'group');
  row.setAttribute('aria-label', label);
  setupChoices('motifs', names, 'motif', 'Keep at least one tile motif selected.', row);
  $('motifs').append(row);
}
setupChoices('textures', textures, 'texture', 'Keep at least one face texture selected.');
$('modes').onclick = (event) => {
  const mode = event.target.closest('[data-mode]')?.dataset.mode;
  if (mode && mode !== state.mode) change({ mode });
};
$('generate').onclick = () => {
  const key = seedKey();
  const seed =
    (state[key] + 1 + (crypto.getRandomValues(new Uint32Array(1))[0] % 4294967295)) >>> 0;
  change(variation(state, seed));
};
$('undo').onclick = () => history(undo, redo);
$('redo').onclick = () => history(redo, undo);
$('seed').onchange = () => {
  const raw = $('seed').value.trim();
  if (/^\d{1,10}$/.test(raw) && Number(raw) <= 4294967295)
    change({
      [seedKey()]: Number(raw),
      paletteSeed:
        state.pins.includes('palette') || state.pins.includes('colorMode')
          ? (state.paletteSeed ?? state[seedKey()])
          : null,
    });
  else {
    $('seed').value = state[seedKey()];
    announce('Enter a seed from 0 to 4294967295.');
  }
};
$('seed').onkeydown = (e) => {
  if (e.key === 'Enter') $('seed').blur();
};
$('fill-mode').onclick = (event) => {
  const fillMode = event.target.closest('button')?.value;
  if (fillMode && fillMode !== state.fillMode) change({ fillMode });
};
$('frame-colors').onclick = (e) => {
  const btn = e.target.closest('button');
  if (btn) change({ frameIndex: Number(btn.dataset.index) });
};
function drawFrame({ colors, base, surface }) {
  const { fillMode, frameIndex, gutter } = state;
  for (const btn of $('fill-mode').children)
    btn.setAttribute('aria-pressed', String(fillMode === btn.value));
  $('zero-gutter').hidden = fillMode !== 'frame' || gutter > 0;
  const group = $('frame-colors');
  group.hidden = fillMode === 'none';
  if (group.hidden) return;
  const swatches = frameSwatches(base, colors, surface);
  const selected = swatches.has(frameIndex) ? frameIndex : 0;
  const indices = Array.from(swatches.keys());
  if (group.dataset.indices !== indices.join()) {
    group.dataset.indices = indices.join();
    group.replaceChildren(
      ...indices.map((index) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.dataset.index = index;
        return btn;
      }),
    );
  }
  for (const btn of group.children) {
    const i = Number(btn.dataset.index);
    const color = swatches.get(i);
    const label = (i === -1 ? 'Paper' : i ? 'Sample ' + i : 'Ink') + ' ' + color;
    btn.style.setProperty('--chip', color);
    btn.title = label;
    btn.setAttribute('aria-label', label);
    btn.setAttribute('aria-pressed', String(i === selected));
  }
}

let drag, tilePress;
const print = $('print');
print.onpointerdown = (e) => {
  if (e.button !== 0 || !e.isPrimary) return;
  tilePress = {
    id: e.pointerId, x: e.clientX, y: e.clientY,
    tile: e.target.closest('[data-tile]')?.dataset.tile,
  };
  if (state.mode === 'cube' && (!isFloating(state) || (!e.shiftKey &&
      (tilePress.tile || (state.cubeStyle === 'classic' && e.target.closest('g')))))) {
    drag = { id: e.pointerId, x: e.clientX, angle: state.angle };
  } else {
    if (!isFloating(state)) return;
    const size = artboardSize(state);
    const box = print.getBoundingClientRect();
    const grid = shapeGrid(size.w, size.h, state);
    const scale = size.width / box.width;
    const x = (e.clientX - box.left) * scale - size.inset - grid.left;
    const y = (e.clientY - box.top) * scale - size.inset - grid.top;
    const padding = 8 * scale;
    if (state.mode === 'flat' && Math.min(x, y, grid.side - x, grid.side - y) < -padding) return;
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, size, scale, settings: { ...state } };
  }
  print.setPointerCapture(e.pointerId);
};
print.onpointermove = (e) => {
  if (!drag || drag.id !== e.pointerId) return;
  if (drag.size) {
    const dx = e.clientX - drag.x,
      dy = e.clientY - drag.y;
    if (!pending && Math.hypot(dx, dy) < (e.pointerType === 'touch' ? 7 : 3)) return;
    begin();
    state.placement = moveShape(drag.settings, drag.size, dx * drag.scale, dy * drag.scale);
  } else {
    const delta = Math.round((e.clientX - drag.x) * 0.6);
    if (!pending && Math.abs(e.clientX - drag.x) < (e.pointerType === 'touch' ? 7 : 3)) return;
    begin();
    state.angle = (((drag.angle + delta) % 360) + 360) % 360;
  }
  tilePress = null;
  print.classList.add('dragging');
  draw();
};
function endDrag(event) {
  if (event.type === 'pointercancel') tilePress = null;
  if (drag) {
    drag = null;
    print.classList.remove('dragging');
    commit();
  }
}
print.onlostpointercapture = endDrag;
print.onpointerup = endDrag;
print.onpointercancel = endDrag;
print.onclick = (e) => {
  // Wait for the tap to finish before resizing the canvas for the mobile
  // sheet. Pointer capture during placement can retarget clicks to #print.
  const tap = tilePress;
  tilePress = null;
  if (e.detail === 0) tileEditor.select(e.target.closest('[data-tile]')?.dataset.tile);
  else if (tap && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) < 8) tileEditor.select(tap.tile);
};
print.onkeydown = (e) => {
  if (!drag && tileEditor.keydown(e)) {
    e.preventDefault();
    return;
  }
  if (!isFloating(state) || drag) return;
  const direction = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[
    e.key
  ];
  if (!direction) return;
  e.preventDefault();
  const size = artboardSize(state);
  const step = Math.min(size.w, size.h) * (e.shiftKey ? 0.05 : 0.005);
  change({ placement: moveShape(state, size, direction[0] * step, direction[1] * step) });
};

const mobileLayout = matchMedia('(max-width: 720px), (max-height: 500px) and (pointer: coarse)');
const tileEditor = createTileEditor({
  print,
  getState: () => state,
  change,
  mobileLayout,
  beforeSelect() {
    productPanel.close();
    sizePanel.close();
    savePanel.close();
    closeColors();
    commit();
  },
});
$('stage').addEventListener('click', (event) => {
  if (event.target === $('stage')) tileEditor.close();
});
$('preview-toggle').addEventListener('click', tileEditor.close);
function closeStructure() {
  tileEditor.close();
  document.body.classList.remove('structure-open');
  $('mobile-structure').setAttribute('aria-expanded', 'false');
}
function closeColors() {
  if (!document.body.classList.contains('colors-open')) return;
  document.body.classList.remove('colors-open');
  $('mobile-colors').setAttribute('aria-expanded', 'false');
  commit();
}
const renderPins = setupPins({ getState: () => state, change, icon, announce });
const productPanel = createProductPanel({
  icon,
  getState: () => state,
  change,
  mobileLayout,
  openSize: () => sizePanel.open(),
  closeEditors() {
    sizePanel.close();
    savePanel.close();
    closeStructure();
    closeColors();
    commit();
  },
});
const sizePanel = createSizePanel({
  getState: () => state,
  change,
  mobileLayout,
  closeEditors() {
    productPanel.close();
    savePanel.close();
    closeStructure();
    closeColors();
    commit();
  },
});
const savePanel = createSavePanel({
  getState: () => state,
  load: (settings) => change(openArtwork(settings)),
  closeEditors: () => {
    productPanel.close();
    sizePanel.close();
    closeStructure();
    closeColors();
    commit();
  },
  mobileLayout,
  announce,
});

$('mobile-structure').onclick = () => {
  tileEditor.close();
  if (document.body.classList.contains('structure-open')) {
    closeStructure();
    return;
  }
  productPanel.close();
  sizePanel.close();
  savePanel.close();
  closeColors();
  document.body.classList.add('structure-open');
  $('mobile-structure').setAttribute('aria-expanded', 'true');
};
$('close-structure').onclick = closeStructure;
$('mobile-colors').onclick = () => {
  if (document.body.classList.contains('colors-open')) return closeColors();
  productPanel.close();
  sizePanel.close();
  savePanel.close();
  closeStructure();
  document.body.classList.add('colors-open');
  $('mobile-colors').setAttribute('aria-expanded', 'true');
  $('color-panel').scrollTop = 0;
};
$('close-palette').onclick = closeColors;
// Keep the layout switch reachable without using up mobile canvas height.
const modeHome = $('modes').parentElement;
function placeModes() {
  if (mobileLayout.matches) $('structure-heading').after($('modes'));
  else modeHome.append($('modes'));
}
placeModes();
mobileLayout.addEventListener('change', () => {
  productPanel.close();
  sizePanel.close();
  savePanel.close();
  closeColors();
  closeStructure();
  placeModes();
});
$('color-mode').onchange = () => change({ colorMode: $('color-mode').value });
$('accent-contrast').onchange = (event) => change({ accentContrast: event.target.checked });
$('contrast-mode').onchange = (event) => change({ contrastMode: event.target.value, accentContrast: true });
$('spaces').innerHTML = ['rgb', 'hsl', 'lab']
  .map(
    (s) =>
      '<button data-space="' + s + '">' + (s === 'lab' ? 'Lab' : s.toUpperCase()) + '</button>',
  )
  .join('');
$('spaces').onclick = (e) => {
  if (e.target.dataset.space) change({ space: e.target.dataset.space });
};
const renderCurveView = createCurveEditor({
  getSettings: () => state,
  edit({ index, color, handle }) {
    begin();
    state.stops[index] = color;
    state.freeHandles[index] = handle;
    draw();
  },
  commit,
  cancel() {
    if (!pending) return;
    state = pending;
    pending = null;
    draw();
  },
});

const limits = $('color-targets');
for (const [key, name] of Object.entries(targets)) {
  const button = document.createElement('button');
  button.type = 'button';
  button.dataset.target = key;
  button.innerHTML = name + '<span></span>';
  button.onclick = () => {
    if (!state.product) change({ colorTarget: key });
  };
  limits.append(button);
}
const modeLabels = Array.from($('color-mode').options, (o) => o.textContent);
function updateLimits({ matches, target, requested, surface }, colors) {
  $('mode-label').textContent = surface ? 'Ink' : 'Light & dark';
  const labels = surface
    ? ['Black or white', 'Curve start', 'Random sample', 'Lightest or darkest', 'Saved ink']
    : modeLabels;
  for (const [i, label] of labels.entries()) $('color-mode').options[i].textContent = label;
  $('color-mode').disabled = false;
  const product = details(state.product);
  const total = matches.wanted.length;
  const inks = colors.filter((c) => c.toUpperCase() !== surface);
  $('color-mode').disabled = product?.method === 'LASER_ETCHED';
  $('material-bank').hidden = !['thread', 'knit'].includes(target);
  if (!$('material-bank').hidden) {
    const picked = new Set(inks);
    $('material-bank').innerHTML = materialDots[target]
      .map(
        (c) =>
          '<span class="' +
          (picked.has(c) ? 'picked' : '') +
          '" title="' +
          c +
          '" style="background:' +
          c +
          '"></span>',
      )
      .join('');
  }
  limits.hidden = !!product;
  $('product-limit').hidden = !product;
  if (product) {
    const method = methodName(product.method);
    writeLimit('print-method', method);
    $('product-limit').setAttribute('aria-label', method + ' pinned to this print area');
    writeLimit(
      'print-guide',
      {
        print: 'CMYK estimate · sRGB export',
        thread: '15 thread colors',
        knit: '36 yarn colors',
        etch: 'Single color',
      }[target],
    );
  } else {
    for (const btn of limits.children) {
      const key = btn.dataset.target;
      btn.setAttribute('aria-pressed', String(key === target));
      const n = matches.counts[key];
      btn.lastElementChild.textContent = key === 'screen' ? 'Original' : n + '/' + total + ' close';
      btn.classList.toggle('all-close', n === total);
      btn.title =
        key === 'screen'
          ? 'Original sRGB colors'
          : targets[key] + ' · ' + n + ' of ' + total + ' original colors are close';
    }
  }
  const n = new Set(inks).size;
  const adjusted = new Set(
    requested
      .filter((c, i) => c.toUpperCase() !== colors[i].toUpperCase())
      .map((c) => c.toUpperCase()),
  ).size;
  const descriptions = {
    screen: 'Close to original · ΔE76 ≤ 5',
    print: product
      ? adjusted
        ? adjusted + ' of ' + total + ' colors adjusted'
        : 'No adjustments'
      : 'Coated paper guide · sRGB output',
    thread: n + ' of 6 threads · Swatch estimate',
    knit: n + ' of 4 yarns · Swatch estimate',
    etch: 'Monochrome artwork',
  };
  writeLimit(
    'match-note',
    target !== 'screen' && colors[0] === colors.at(-1)
      ? 'Ink and paper match'
      : descriptions[target],
  );
  const merges = Math.max(0, total - n);
  const guidance = {
    DTFX: 'Film transfers hold bright colors well, even on dark fabric.',
    DTG: 'Bright reds and yellows can soften on dark fabric.',
    SUBLIMATION: 'Dye colors can appear darker after transfer.',
    ALL_OVER_PRINT: 'Dye colors can appear darker on polyester.',
    HOLO_STICKER: 'White areas reveal the holographic backing.',
  };
  const notes = {
    screen: garmentAdvice(inks),
    print: product
      ? (guidance[product.method] ?? 'Check color with a physical sample.') +
        ' CMYK estimates use coated paper.'
      : 'FOGRA39 simulates coated offset paper. Check Fourthwall shirts, posters and mugs with a sample.',
    thread: 'Fourthwall lists 15 thread colors. Actual stitches can vary.',
    knit: 'Based on Fourthwall’s 36 yarn swatches. Trim and base count toward the limit.',
    etch: 'The curve uses one contrasting color to show where the surface will be etched.',
  };
  const changeNote = merges
    ? merges === 1
      ? 'One fewer color. '
      : merges + ' fewer colors. '
    : '';
  writeLimit('product-advice', changeNote + notes[target]);
  if (target !== 'screen' && target !== 'etch')
    $('color-mode').options[0].textContent = surface
      ? 'Nearest black or white'
      : 'Nearest black & white';
  $('swatches').classList.toggle('limited', target !== 'screen');
  for (const [i, swatch] of Array.from($('swatches').children).entries()) {
    const from = requested[i];
    if (!from || from.toUpperCase() === colors[i].toUpperCase()) continue;
    swatch.style.setProperty('--requested', from);
    swatch.title = from + ' → ' + colors[i];
  }
}
function writeLimit(id, value) {
  if ($(id).textContent !== value) $(id).textContent = value;
}
function drawPalette(output) {
  const {
    colors: samples,
    base: { ink, paper },
    surface,
    anchor,
  } = output;
  const colors = [ink, ...samples, paper];
  // A colored mug interior is an extra physical swatch, never the paper
  // or an extra ink used in print-limit calculations.
  const interior = anchor && !surface;
  const displayed = interior ? [...colors, anchor] : colors;
  const available = output.target !== 'etch';
  const enabled = state.accentContrast !== false;
  const accent = available && state.accentContrast && chooseAccent(samples, output.base, state.contrastMode);
  $('accent-options').hidden = !available;
  $('accent-contrast').checked = enabled;
  $('contrast-mode').value = state.contrastMode;
  $('contrast-mode').disabled = !enabled;
  $('accent-note').hidden = !enabled;
  $('accent-note').textContent = !state.coverage
    ? 'Raise accent coverage to use color on the tiles.'
    : state.accentContrast === null
      ? 'Your saved colors stay intact until you shuffle the palette.'
      : !accent || accent.score < 1
        ? state.pins.includes('palette')
          ? 'Unpin the palette to shuffle for stronger contrast.'
          : 'Shuffle the palette for a stronger accent.'
        : 'The dot marks the accent. Shuffle to try another palette.';
  const strip = displayed
    .map((c, i) => {
      if (anchor && i === displayed.length - 1) {
        const contrast = luminance(c) > 0.179 ? 'black' : 'white';
        return `<span class="product-anchor" style="background-color:${c};color:${contrast}" title="Locked ${interior ? 'mug interior' : 'product color'} · ${c}">${icon('lock')}</span>`;
      }
      if (accent?.slot === i)
        return `<span class="accent-swatch" style="background-color:${c};color:${luminance(c) > 0.179 ? 'black' : 'white'}" title="Accent · ${c}"></span>`;
      return '<span style="background-color:' + c + '" title="' + c + '"></span>';
    })
    .join('');
  const label =
    'Print palette. Ink ' +
    ink +
    ', curve samples ' +
    samples.join(', ') +
    (surface
      ? (anchor ? ', locked product color ' : ', product color ') + state.product.color + ' '
      : ', paper ') +
    paper;
  $('swatches').innerHTML = strip;
  $('swatches').setAttribute(
    'aria-label',
    label + (accent ? ', accent ' + colors[accent.slot] : '') +
      (interior ? ', locked mug interior ' + state.product.color + ' ' + anchor : ''),
  );
  renderCurveView(output);
  updateLimits(output, colors);
  for (const btn of $('spaces').children)
    btn.setAttribute('aria-pressed', String(btn.dataset.space === state.space));
  $('color-mode').value = state.colorMode;
}
function draw() {
  // Continuous edits (sliders, dragging and curve points) also update previews,
  // saves and print files before the next area switch.
  syncAreaPins(state);
  for (const [key, [, min, max, suffix]] of Object.entries(ranges)) {
    if (!$(key)) continue;
    const input = $(key);
    const limit = key === 'span'
      ? state.mode === 'ornament' ? ornamentSpanLimit(state) : tileSpanLimit(state)
      : key === 'layers' ? (state.gridBorders ? gridSettings(state).maxRows : 5)
      : key === 'faceSpan' ? state.faceGrid : max;
    const floor = key === 'layers' && (!state.gridBorders || state.inlay==='open') ? 1 : min;
    const value = Math.max(floor,Math.min(state[key] ?? floor, limit));
    input.min = floor;
    input.max = limit;
    input.disabled = limit === Number(input.min);
    input.value = value;
    input.style.setProperty('--progress', ((value - floor) / Math.max(1, limit - floor)) * 100 + '%');
    $(key + '-value').textContent = value + suffix;
  }
  const cube = state.mode === 'cube';
  drawComposition();
  const name = cube ? 'Box Matrix Patterns' : state.mode === 'ornament' ? 'Ornament' : 'Memphis Patterns';
  const mark = cube ? './favicon.svg' : './memphis.svg';
  if ($('studio-mark').getAttribute('src') !== mark) {
    $('studio-mark').src = mark;
    $('site-icon').href = mark;
  }
  $('studio-name').textContent = name;
  document.title = name + ' · Composition playground';
  const url = new URL(location.href);
  if (url.searchParams.has('mode') && url.searchParams.get('mode') !== state.mode) {
    url.searchParams.set('mode', state.mode);
    window.history.replaceState(null, '', url);
  }
  for (const btn of $('modes').children)
    btn.setAttribute('aria-pressed', String(state.mode === btn.dataset.mode));
  for (const btn of $('weights').querySelectorAll('[data-weight]'))
    btn.setAttribute(
      'aria-pressed',
      String((state.weights ?? originalWeights).includes(Number(btn.dataset.weight))),
    );
  $('single-cell-shapes').checked = state.singleCellShapes;
  drawBalance();
  $('require-square-shapes').checked = state.requireSquareShapes;
  $('shape-needed').hidden =
    !state.requireSquareShapes || state.motifs.some((name) => motifGroups.Shapes.includes(name));
  $('shape-fallback').hidden =
    (state.mode === 'cube' && state.faceGrid === 1) || !state.singleCellShapes || state.motifs.some((name) => !motifGroups.Shapes.includes(name));
  for (const btn of $('motifs').querySelectorAll('[data-motif]'))
    btn.setAttribute('aria-pressed', String(state.motifs.includes(btn.dataset.motif)));
  for (const btn of $('textures').children)
    btn.setAttribute('aria-pressed', String(state.textures.includes(btn.dataset.texture)));
  $('seed').value = state[seedKey()];
  productPanel.render();
  print.dataset.mode = state.mode;
  const render = rendererFor(state);
  const output = outputPalette(state, true);
  const movable = isFloating(state);
  print.classList.toggle(
    'transparent-sheet',
    !output.surface && !details(state.product)?.interior,
  );
  print.classList.toggle('movable', movable || cube);
  print.tabIndex = 0;
  const { colors, base } = output;
  const tiles = [];
  print.innerHTML = render({ ...state, ...base }, colors, tiles);
  drawFrame(output);
  const metadata = document.createElementNS('http://www.w3.org/2000/svg', 'metadata');
  metadata.id = metadataId;
  metadata.textContent = JSON.stringify(snapshot(state));
  print.firstElementChild.prepend(metadata);
  sizePanel.render();
  tileEditor.render(tiles, output);
  savePanel.update();
  print.title = cube ? $('cube-hint').textContent : state.mode === 'ornament'
    ? $('symmetry-hint').textContent : movable
    ? 'Select a tile to edit. Drag the composition to move it.'
    : 'Select a tile to edit. Use Enter and the arrow keys to browse tiles.';
  drawPalette(output);
  renderPins();
  updateHistory();
  rememberDraft({ ...state, borderLibrary: true, gridRevision: 1 });
}
let noticeTimer;
function announce(message) {
  clearTimeout(noticeTimer);
  $('notice').textContent = message;
  noticeTimer = setTimeout(() => {
    $('notice').textContent = '';
  }, 3000);
}
const exportOptions = $('export-options');
function setExport(open) {
  exportOptions.hidden = !open;
  $('export').setAttribute('aria-expanded', String(open));
  if (open) exportOptions.querySelector('button').focus();
}
$('export').onclick = () => setExport(exportOptions.hidden);
document.addEventListener('click', (e) => {
  if (!e.target.closest('.export-wrap')) setExport(false);
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !exportOptions.hidden) {
    setExport(false);
    $('export').focus();
  }
  if (e.key === 'Escape' && !e.defaultPrevented) {
    closeColors();
    closeStructure();
  }
  if (e.target.matches('input,textarea,select,[contenteditable]')) return;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
    e.preventDefault();
    if (e.shiftKey) history(redo, undo);
    else history(undo, redo);
  }
});
exportOptions.onclick = async (e) => {
  const ext = e.target.closest('button')?.dataset.export;
  if (!ext) return;
  setExport(false);
  $('export').focus();
  try {
    await exportArtwork(state, ext);
  } catch {
    announce('The image could not be exported. Please try again.');
  }
};
// Upgrade the working copy once. An explicit saved print always uses its
// original geometry. Undo is available for drafts from the first beta.
if (upgradeBorders || upgradeGrid) {
  begin();
  for (const area of [state, ...state.otherAreas]) {
    if (upgradeBorders) upgradeDraftBorders(area);
    if (upgradeGrid && area.bands?.length === 5) Object.assign(area, gridUpgrade(area));
  }
  commit();
}
// Load a study once. Refresh keeps subsequent edits and Undo restores the previous draft.
const studyURL = new URL(location.href);
const study = ornamentStudy(studyURL.searchParams.get('ornament'));
if (study && !location.hash.startsWith('#composition=')) {
  begin();
  state = { ...structuredClone(defaults), ...study };
  commit();
  studyURL.searchParams.delete('ornament');
  window.history.replaceState(window.history.state, '', studyURL);
}
let received = null;
if (location.hash.startsWith('#composition=')) {
  try {
    const value = JSON.parse(decodeURIComponent(location.hash.slice('#composition='.length)));
    const print = readSnapshot(value.settings);
    if (typeof value.name !== 'string' || value.name.length > 60) throw Error();
    state = { ...state, ...openArtwork(print) };
    received = value.name;
  } catch {
    announce('Could not open that print. Try Open SVG.');
  }
  window.history.replaceState(null, '', location.pathname + location.search);
}
draw();
if (received !== null) savePanel.receivePrint(received);
