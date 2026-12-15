import { motifs, weightLevels } from './flat.mjs';
import { curveStops, productLocks } from './palette.mjs';

export function setupPins({ getState, change, icon }) {
  const $ = (id) => document.getElementById(id);
  const buttons = [];
  const groups = {
    motifs: motifs.map((m) => 'motifs:' + m),
    weights: weightLevels.map((w) => 'weights:' + w),
    palette: ['stop:0', 'stop:1', 'stop:2', 'stop:3', 'space', 'shift', 'count', 'colorMode'],
    output: ['productSize', 'productColor', 'productArea'],
  };
  const parent = (key) => Object.keys(groups).find((k) => groups[k].includes(key));
  function make(key, label) {
    const b = document.createElement('button');
    b.className = 'pin';
    b.type = 'button';
    b.dataset.pin = key;
    b.dataset.label = label;
    buttons.push(b);
    b.onclick = (e) => {
      e.stopPropagation();
      e.preventDefault();
      if (b.disabled) return;
      const pins = new Set(getState().pins);
      const group = parent(key);
      if (group && pins.has(group)) {
        pins.delete(group);
        for (const other of groups[group]) pins.add(other);
      }
      if (pins.has(key)) pins.delete(key);
      else pins.add(key);
      for (const child of groups[key] ?? []) pins.delete(child);
      change({ pins: [...pins] });
    };
    return b;
  }
  for (const key of ['shape', 'placement', 'edgeStyle']) {
    const label = $(key + '-label');
    label.after(make(key, label.textContent));
  }
  for (const input of document.querySelectorAll(
    '#grid-controls input,#shape-ranges input,#palette-ranges input',
  )) {
    const label = input.parentElement.querySelector('label');
    label.after(make(input.id, label.textContent));
  }
  $('size-options').append(make('productSize', 'product size'));
  $('product-background').append(make('productColor', 'product color'));
  $('area-controls').prepend(make('productArea', 'print area'));
  $('seed').after(make('flatSeed', 'layout seed'));
  $('open-size').after(make('output', 'output format'));
  $('solid-frame').parentElement.after(make('solidFrame', 'solid frame'));
  $('frame-colors').after(make('frameIndex', 'frame color'));
  $('edge-to-edge').parentElement.after(make('edgeToEdge', 'edge fill'));
  $('spaces').after(make('space', 'color space'));
  $('color-mode').before(make('colorMode', 'light and dark mode'));
  $('edit-palette').before(make('palette', 'whole palette'));
  $('palette-heading').after(make('palette', 'whole palette'));
  for (const [i, name] of ['start', 'first handle', 'second handle', 'end'].entries()) {
    const b = make('stop:' + i, name + ' point');
    b.classList.add('point-pin');
    $('point-pins').append(b);
  }
  for (const [key, items, attr] of [
    ['motifs', motifs, 'motif'],
    ['weights', weightLevels, 'weight'],
  ]) {
    const legend = $(key).parentElement.querySelector('legend');
    legend.append(make(key, legend.textContent));
    for (const item of items) {
      const control = $(key).querySelector('[data-' + attr + '="' + item + '"]');
      const cell = document.createElement('div');
      cell.className = 'choice-cell';
      cell.dataset[attr + 'Cell'] = item;
      control.before(cell);
      cell.append(control, make(key + ':' + item, control.textContent));
    }
  }
  for (const k of ['solidFrame', 'frameIndex', 'edgeToEdge']) {
    const pin = buttons.find((b) => b.dataset.pin === k),
      holder = document.createElement('div');
    holder.className = 'pin-line';
    const control = pin.previousElementSibling;
    control.before(holder);
    holder.append(control, pin);
  }
  return function render() {
    const state = getState();
    const stops = curveStops(state);
    for (const b of buttons) {
      const { pin: key, label } = b.dataset;
      b.hidden = state.mode !== 'flat' || (key === 'frameIndex' && !state.solidFrame);
      const locked = productLocks(state, key);
      if (!b.firstChild || locked !== b.disabled) {
        b.disabled = locked;
        b.innerHTML = icon(locked ? 'lock' : 'pin');
      }
      const effective = locked || state.pins.includes(key) || state.pins.includes(parent(key));
      const message = locked
        ? state.product.color + ' is locked to the product. Change it in the product color menu.'
        : '';
      const scope = state.otherAreas.length ? ' across all print areas' : '';
      b.title =
        message ||
        (effective
          ? 'Unpin ' + label + scope
          : 'Keep ' + label + scope + ' when generating a variation');
      b.setAttribute('aria-label', message || 'Pin ' + label);
      b.setAttribute('aria-pressed', String(effective));
      if (key.startsWith('stop:')) b.style.setProperty('--point', stops[Number(key.at(-1))]);
    }
  };
}
