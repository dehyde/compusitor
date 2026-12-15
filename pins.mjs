import { motifs, weightLevels } from './flat.mjs';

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
    b.innerHTML = icon('pin');
    b.setAttribute('aria-label', 'Pin ' + label);
    b.title = 'Keep ' + label + ' when generating a variation';
    buttons.push(b);
    b.onclick = (e) => {
      e.stopPropagation();
      e.preventDefault();
      const pins = new Set(getState().pins);
      const group = parent(key);
      if (group && pins.has(group)) {
        pins.delete(group);
        for (const other of groups[group]) pins.add(other);
      }
      if (pins.has(key)) pins.delete(key);
      else pins.add(key);
      change({ pins: [...pins] });
    };
    return b;
  }
  for (const input of document.querySelectorAll('#grid-controls input,#palette-ranges input')) {
    const label = input.parentElement.querySelector('label');
    label.after(make(input.id, label.textContent));
  }
  for (const [id, key, label] of [
    ['product-size', 'productSize', 'product size'],
    ['color-choice', 'productColor', 'product color'],
  ]) {
    $(id).parentElement.querySelector('.variant-caption').append(make(key, label));
  }
  $('area-controls').prepend(make('productArea', 'print area'));
  $('seed').after(make('flatSeed', 'layout seed'));
  $('open-size').after(make('output', 'output format and product options'));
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
    for (const b of buttons) {
      const key = b.dataset.pin;
      b.hidden = state.mode !== 'flat' || (key === 'frameIndex' && !state.solidFrame);
      const effective = state.pins.includes(key) || state.pins.includes(parent(key));
      b.setAttribute('aria-pressed', String(effective));
      if (key.startsWith('stop:')) b.style.setProperty('--point', state.stops[Number(key.at(-1))]);
    }
  };
}
