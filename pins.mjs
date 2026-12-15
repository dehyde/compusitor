import { motifs, weightLevels } from './flat.mjs';
import { curveStops, productLocks } from './palette.mjs';
import { parentPin, pinGroups, shuffleGroup } from './variation.mjs';

export function setupPins({ getState, change, icon, announce }) {
  const $ = (id) => document.getElementById(id);
  const buttons = [];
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
      const group = parentPin(key);
      if (group && pins.has(group)) {
        pins.delete(group);
        for (const other of pinGroups[group]) pins.add(other);
      }
      if (pins.has(key)) pins.delete(key);
      else pins.add(key);
      for (const child of pinGroups[key] ?? []) pins.delete(child);
      change({ pins: [...pins] });
    };
    return b;
  }
  for (const key of ['shape', 'placement', 'edgeStyle']) {
    const label = $(key + '-label');
    label.after(make(key, label.textContent));
  }
  for (const input of document.querySelectorAll(
    '#flat-controls input[type="range"],#palette-ranges input',
  )) {
    const label = input.parentElement.querySelector('label');
    label.after(make(input.id, label.textContent));
  }
  $('size-options').append(make('productSize', 'product size'));
  $('product-background').append(make('productColor', 'product color'));
  $('area-controls').prepend(make('productArea', 'print area'));
  $('seed').after(make('flatSeed', 'layout seed'));
  $('open-size').after(make('output', 'output format'));
  $('fill-mode').parentElement.after(make('fillMode', 'fill mode'));
  $('frame-colors').after(make('frameIndex', 'fill color'));
  $('extra-padding').parentElement.after(make('edgeToEdge', 'extra outer padding'));
  $('spaces').after(make('space', 'color space'));
  $('color-mode').before(make('colorMode', 'light and dark mode'));
  $('palette-heading').after(make('palette', 'Color Coordinates'));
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
  for (const k of ['fillMode', 'frameIndex', 'edgeToEdge']) {
    const pin = buttons.find((b) => b.dataset.pin === k),
      holder = document.createElement('div');
    holder.className = 'pin-line';
    const control = pin.previousElementSibling;
    control.before(holder);
    holder.append(control, pin);
  }
  for (const pin of buttons) {
    const { pin: key, label } = pin.dataset;
    const pair = document.createElement('span');
    pair.className = 'pin-actions';
    pin.replaceWith(pair);
    pair.append(pin);
    if (!['palette', 'motifs', 'weights'].includes(key)) continue;
    const shuffle = document.createElement('button');
    shuffle.type = 'button';
    shuffle.className = 'shuffle';
    shuffle.dataset.shuffle = key;
    shuffle.innerHTML = icon('shuffle');
    shuffle.setAttribute('aria-label', 'Shuffle ' + label);
    shuffle.onclick = (event) => {
      event.stopPropagation();
      const state = getState();
      const seed =
        (state.flatSeed + 1 + (crypto.getRandomValues(new Uint32Array(1))[0] % 4294967295)) >>> 0;
      const patch = shuffleGroup(state, key, seed);
      if (!Object.keys(patch).some((k) => JSON.stringify(patch[k]) !== JSON.stringify(state[k]))) {
        announce('No other option is available with these settings and pins.');
        return;
      }
      change(patch);
    };
    pair.prepend(shuffle);
  }
  return function render() {
    const state = getState();
    const stops = curveStops(state);
    for (const b of buttons) {
      const { pin: key, label } = b.dataset;
      const pair = b.parentElement,
        shuffle = pair.querySelector('.shuffle');
      pair.hidden = state.mode !== 'flat' || (key === 'frameIndex' && state.fillMode === 'none');
      const locked = productLocks(state, key);
      if (!b.firstChild || locked !== b.disabled) {
        b.disabled = locked;
        b.innerHTML = icon(locked ? 'lock' : 'pin');
      }
      const effective = locked || state.pins.includes(key) || state.pins.includes(parentPin(key));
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
      if (shuffle) {
        shuffle.disabled = effective;
        shuffle.title = effective ? 'Unpin ' + label + ' to shuffle' : 'Shuffle ' + label;
      }
      if (key.startsWith('stop:')) b.style.setProperty('--point', stops[Number(key.at(-1))]);
    }
  };
}
