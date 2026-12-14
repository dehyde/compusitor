import { textures, formats, renderPrint } from './geometry.mjs';
import { palettes, sampleColors, curvePlot, handleLocations, moveHandle } from './palette.mjs';

const $ = (id) => document.getElementById(id);
const storageKey = 'box-matrix-playground-v1';
const defaults = {
  seed: 81427,
  cubes: 28,
  spacing: 0,
  angle: 45,
  textures: [...textures],
  format: 'Landscape',
  stops: [...palettes[0].stops],
  space: 'rgb',
  count: 5,
  shift: 0,
  coverage: 36,
  paper: '#FCFBF5',
  ink: '#232521',
};
const ranges = {
  cubes: ['Cube count', 1, 64, ''],
  spacing: ['Spacing', 0, 90, '%'],
  angle: ['Rotation', 0, 359, '°'],
  count: ['Curve samples', 2, 9, ''],
  shift: ['Sample shift', -100, 100, '%'],
  coverage: ['Accent coverage', 0, 100, '%'],
};
const colorValid = (c) => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c);
function restore() {
  try {
    const s = JSON.parse(localStorage.getItem(storageKey));
    if (
      !s ||
      !Number.isInteger(s.seed) ||
      s.seed < 0 ||
      s.seed > 4294967295 ||
      !Object.hasOwn(formats, s.format)
    )
      return structuredClone(defaults);
    if (
      !Array.isArray(s.textures) ||
      !s.textures.length ||
      !s.textures.every((x) => textures.includes(x))
    )
      return structuredClone(defaults);
    if (
      !Array.isArray(s.stops) ||
      s.stops.length !== 4 ||
      !s.stops.every(colorValid) ||
      !['rgb', 'hsl', 'lab'].includes(s.space) ||
      ![s.paper, s.ink].every(colorValid)
    )
      return structuredClone(defaults);
    for (const [key, [, min, max]] of Object.entries(ranges)) {
      if (!Number.isInteger(s[key]) || s[key] < min || s[key] > max)
        return structuredClone(defaults);
    }
    return Object.fromEntries(Object.keys(defaults).map((key) => [key, s[key]]));
  } catch {
    return structuredClone(defaults);
  }
}
let state = restore();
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
    save();
  }
  pending = null;
  updateHistory();
}
function save() {
  try {
    localStorage.setItem(storageKey, JSON.stringify(state));
  } catch {}
}
function change(patch) {
  begin();
  Object.assign(state, patch);
  commit();
  draw();
}
function history(from, to) {
  commit();
  if (!from.length) return;
  to.push(state);
  state = from.pop();
  save();
  draw();
}
function updateHistory() {
  $('undo').disabled = !undo.length;
  $('redo').disabled = !redo.length;
}

const iconPaths = {
  undo: '<path d="M8 5 3 10l5 5M4 10h9c5 0 7 3 7 7"/>',
  redo: '<path d="m16 5 5 5-5 5m4-5h-9c-5 0-7 3-7 7"/>',
  download: '<path d="M12 3v12m-4-4 4 4 4-4M4 16v4h16v-4"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  arrow: '<path d="M4 12h15m-6-6 6 6-6 6"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  shuffle:
    '<path d="M3 6h3c5 0 7 12 12 12h3m-4-4 4 4-4 4M3 18h3c2 0 3.5-2 5-5m2-3c1.5-3 3-4 5-4h3m-4-4 4 4-4 4"/>',
  frame:
    '<path d="M3 9V4h5m8 0h5v5m0 6v5h-5M8 20H3v-5"/><rect x="7" y="8" width="10" height="8" rx=".5"/>',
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
      draw();
    });
    $(key).addEventListener('change', commit);
    $(key).addEventListener('blur', commit);
  }
}
setupRanges('geometry-controls', ['cubes', 'spacing', 'angle']);
setupRanges('palette-ranges', ['count', 'shift', 'coverage']);
$('textures').innerHTML = textures
  .map(
    (name) =>
      '<button class="texture-btn" data-texture="' + name + '">' + icon(name) + name + '</button>',
  )
  .join('');
$('textures').addEventListener('click', (e) => {
  const name = e.target.closest('[data-texture]')?.dataset.texture;
  if (!name) return;
  const next = state.textures.includes(name)
    ? state.textures.filter((x) => x !== name)
    : [...state.textures, name];
  if (next.length) change({ textures: next });
  else announce('Keep at least one face texture selected.');
});
$('generate').onclick = () =>
  change({
    seed: (state.seed + 1 + (crypto.getRandomValues(new Uint32Array(1))[0] % 4294967295)) >>> 0,
  });
$('undo').onclick = () => history(undo, redo);
$('redo').onclick = () => history(redo, undo);
$('seed').onchange = () => {
  const raw = $('seed').value.trim();
  if (/^\d{1,10}$/.test(raw) && Number(raw) <= 4294967295) change({ seed: Number(raw) });
  else {
    $('seed').value = state.seed;
    announce('Enter a seed from 0 to 4294967295.');
  }
};
$('seed').onkeydown = (e) => {
  if (e.key === 'Enter') $('seed').blur();
};
$('format').onchange = () => change({ format: $('format').value });

let drag;
const print = $('print');
print.onpointerdown = (e) => {
  if (e.button !== 0 || !e.isPrimary) return;
  drag = { id: e.pointerId, x: e.clientX, angle: state.angle };
  print.setPointerCapture(e.pointerId);
};
print.onpointermove = (e) => {
  if (!drag || drag.id !== e.pointerId) return;
  const delta = Math.round((e.clientX - drag.x) * 0.6);
  if (!delta && !pending) return;
  begin();
  state.angle = (((drag.angle + delta) % 360) + 360) % 360;
  print.classList.add('dragging');
  draw();
};
function endDrag() {
  if (drag) {
    drag = null;
    print.classList.remove('dragging');
    commit();
  }
}
print.onlostpointercapture = endDrag;
print.onpointerup = endDrag;
print.onpointercancel = endDrag;

const dialog = $('palette-dialog');
$('edit-palette').onclick = () => {
  dialog.showModal();
  drawPalette();
};
$('done').onclick = $('close-palette').onclick = () => dialog.close();
dialog.addEventListener('click', (event) => {
  const r = dialog.getBoundingClientRect();
  if (
    event.target === dialog &&
    (event.clientX < r.left ||
      event.clientX > r.right ||
      event.clientY < r.top ||
      event.clientY > r.bottom)
  )
    dialog.close();
});
dialog.addEventListener('close', commit);
$('preset').innerHTML =
  palettes.map((p, i) => '<option value="' + i + '">' + p.name + '</option>').join('') +
  '<option disabled value="custom">Custom curve</option>';
$('preset').onchange = () => change({ stops: [...palettes[Number($('preset').value)].stops] });
$('spaces').innerHTML = ['rgb', 'hsl', 'lab']
  .map(
    (s) =>
      '<button data-space="' + s + '">' + (s === 'lab' ? 'Lab' : s.toUpperCase()) + '</button>',
  )
  .join('');
$('spaces').onclick = (e) => {
  if (e.target.dataset.space) change({ space: e.target.dataset.space });
};
const names = ['Start', 'Handle 1', 'Handle 2', 'End'];
$('handles').innerHTML = names
  .map((n, i) => '<label>' + n + '<input type="color" id="color-' + i + '"></label>')
  .join('');
function setupColor(id, update) {
  const input = $(id);
  input.oninput = () => {
    begin();
    update(input.value.toUpperCase());
    draw();
  };
  input.onchange = () => {
    begin();
    update(input.value.toUpperCase());
    commit();
    draw();
  };
  input.onblur = commit;
}
names.forEach((_, i) =>
  setupColor('color-' + i, (c) => {
    state.stops[i] = c;
  }),
);
for (const key of ['paper', 'ink'])
  setupColor(key, (c) => {
    state[key] = c;
  });

const plotWrap = $('plot-wrap');
$('plot-handles').innerHTML = names
  .map(
    (name, i) =>
      '<button type="button" class="plot-point" data-point="' +
      i +
      '" aria-label="' +
      name +
      ' curve point. Move with arrow keys." title="' +
      name +
      ' · drag or use arrow keys"></button>',
  )
  .join('');
let plotDrag = null;
plotWrap.addEventListener('pointerdown', (e) => {
  const point = e.target.closest('[data-point]');
  if (!point || !e.isPrimary || e.button !== 0) return;
  const index = Number(point.dataset.point);
  point.focus();
  plotDrag = { id: e.pointerId, index, color: state.stops[index], x: e.clientX, y: e.clientY };
  plotWrap.setPointerCapture(e.pointerId);
});
plotWrap.addEventListener('pointermove', (e) => {
  if (!plotDrag || e.pointerId !== plotDrag.id) return;
  const ratio = 310 / plotWrap.getBoundingClientRect().width;
  begin();
  state.stops[plotDrag.index] = moveHandle(
    plotDrag.color,
    state.space,
    (e.clientX - plotDrag.x) * ratio,
    (e.clientY - plotDrag.y) * ratio,
  );
  draw();
});
plotWrap.addEventListener('lostpointercapture', () => {
  if (plotDrag) {
    plotDrag = null;
    commit();
  }
});
plotWrap.addEventListener('keydown', (e) => {
  const point = e.target.closest('[data-point]');
  const direction = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] }[
    e.key
  ];
  if (!point || !direction) return;
  e.preventDefault();
  const i = Number(point.dataset.point),
    step = e.shiftKey ? 8 : 2;
  const stops = [...state.stops];
  stops[i] = moveHandle(stops[i], state.space, direction[0] * step, direction[1] * step);
  change({ stops });
});

function drawPalette() {
  const idx = palettes.findIndex((p) => p.stops.every((c, i) => c === state.stops[i]));
  const name = idx < 0 ? 'Custom curve' : palettes[idx].name;
  $('palette-name').textContent = name;
  $('space-label').textContent =
    (state.space === 'lab' ? 'Lab' : state.space.toUpperCase()) + ' · ' + state.count + ' samples';
  const colors = [state.ink, ...sampleColors(state), state.paper];
  const strip = colors
    .map((c) => '<span style="background:' + c + '" title="' + c + '"></span>')
    .join('');
  $('swatches').innerHTML = strip;
  const plot = curvePlot(state);
  $('mini-plot').innerHTML = plot;
  if (!dialog.open) return;
  $('dialog-swatches').innerHTML = strip;
  $('preset').value = idx < 0 ? 'custom' : idx;
  for (const btn of $('spaces').children)
    btn.setAttribute('aria-pressed', String(btn.dataset.space === state.space));
  $('plot').innerHTML = plot;
  handleLocations(state).forEach(([x, y], i) => {
    const btn = $('plot-handles').children[i];
    btn.style.left = (x / 310) * 100 + '%';
    btn.style.top = (y / 174) * 100 + '%';
    btn.style.setProperty('--point', state.stops[i]);
  });
  names.forEach((_, i) => {
    $('color-' + i).value = state.stops[i];
  });
  $('paper').value = state.paper;
  $('ink').value = state.ink;
}
function draw() {
  for (const [key, [, min, max, suffix]] of Object.entries(ranges)) {
    const input = $(key);
    input.value = state[key];
    input.style.setProperty('--progress', ((state[key] - min) / (max - min)) * 100 + '%');
    $(key + '-value').textContent = state[key] + suffix;
  }
  for (const btn of $('textures').children)
    btn.setAttribute('aria-pressed', String(state.textures.includes(btn.dataset.texture)));
  $('seed').value = state.seed;
  $('format').value = state.format;
  const [w, h] = formats[state.format];
  print.style.setProperty('--ratio', w / h);
  print.innerHTML = renderPrint(state, sampleColors(state));
  print.title = 'Drag horizontally to rotate';
  $('dimensions').textContent = w + ' × ' + h + ' px';
  drawPalette();
  updateHistory();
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
  if (e.target.matches('input,textarea,select,[contenteditable]')) return;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
    e.preventDefault();
    if (e.shiftKey) history(redo, undo);
    else history(undo, redo);
  }
});
function download(blob, name) {
  const url = URL.createObjectURL(blob),
    link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
async function png(blob, width, height) {
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    canvas.getContext('2d').drawImage(img, 0, 0);
    return await new Promise((resolve, reject) =>
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('PNG encoding failed'))),
        'image/png',
      ),
    );
  } finally {
    URL.revokeObjectURL(url);
  }
}
exportOptions.onclick = async (e) => {
  const ext = e.target.closest('button')?.dataset.export;
  if (!ext) return;
  setExport(false);
  $('export').focus();
  const name = 'box-matrix-' + state.seed + '.' + ext;
  const blob = new Blob([print.innerHTML], { type: 'image/svg+xml;charset=utf-8' });
  try {
    download(ext === 'svg' ? blob : await png(blob, ...formats[state.format]), name);
  } catch {
    announce('The image could not be exported. Please try again.');
  }
};
draw();
