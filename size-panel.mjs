import { formats } from './geometry.mjs';
import { artboardSize, matchingPreset, presets, trimPatch, validArtboard } from './artboard.mjs';

const $ = (id) => document.getElementById(id);
const decimal = (number) => Number(number.toFixed(4));
const factor = (unit, ppi) => (unit === 'in' ? ppi : unit === 'mm' ? ppi / 25.4 : 1);
const mmPerUnit = (unit, ppi) => (unit === 'mm' ? 1 : unit === 'in' ? 25.4 : 25.4 / ppi);

export function createSizePanel({ getState, change, mobileLayout, closeEditors }) {
  const panel = $('size-dialog');
  const picker = $('format');
  const preset = $('size-preset');
  const units = $('trim-unit');
  const bleedUnit = $('bleed-unit');
  const fields = [$('trim-width'), $('trim-height'), $('print-ppi'), $('bleed')];
  let onFlat;
  function populate(select, flat) {
    select.replaceChildren();
    if (!flat) {
      for (const format of Object.keys(formats)) select.add(new Option(format));
      return;
    }
    let group;
    for (const p of presets) {
      if (group?.label !== p.group) {
        group = document.createElement('optgroup');
        group.label = p.group;
        select.append(group);
      }
      group.append(new Option(p.name, p.id));
    }
    select.add(new Option('Custom…', 'custom'));
  }
  populate(preset, true);

  function close() {
    if (panel.open) panel.close();
  }
  function open() {
    closeEditors();
    $('size-error').hidden = true;
    $('open-size').setAttribute('aria-expanded', 'true');
    if (mobileLayout.matches) {
      document.body.classList.add('size-open');
      panel.show();
    } else panel.showModal();
    panel.querySelector('.dialog-body').scrollTop = 0;
    render();
  }
  $('open-size').onclick = open;
  $('size-done').onclick = $('close-size').onclick = close;
  panel.onclose = () => {
    if (panel.open) return;
    document.body.classList.remove('size-open');
    $('open-size').setAttribute('aria-expanded', 'false');
  };
  panel.onclick = (e) => {
    if (e.target !== panel) return;
    const r = panel.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)
      close();
  };

  function apply(patch) {
    if (!validArtboard({ ...getState(), ...patch })) {
      render();
      if (!panel.open) open();
      $('size-error').textContent =
        'Use positive dimensions up to 16,384 px, a ratio between 1∶4 and 4∶1, and 1–1200 ppi. Bleed can cover up to half the short side.';
      $('size-error').hidden = false;
      $('size-error').scrollIntoView({ block: 'nearest' });
      return;
    }
    $('size-error').hidden = true;
    change(patch);
  }

  function choose(e) {
    const id = e.target.value;
    if (getState().mode === 'cube') return change({ format: id });
    if (id === 'custom') {
      if (!panel.open) open();
      render();
      $('trim-width').focus();
      $('trim-width').select();
      return;
    }
    const next = presets.find((p) => p.id === id);
    units.value = next.group === 'Aspect ratios' ? 'px' : 'in';
    apply(trimPatch(next));
  }
  picker.onchange = preset.onchange = choose;
  $('swap-size').onclick = () => {
    const { w, h, ppi } = artboardSize(getState());
    apply(trimPatch({ width: h, height: w, ppi }));
  };
  units.onchange = bleedUnit.onchange = () => render();
  for (const input of fields) {
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') input.blur();
    });
    input.onchange = () => {
      const value = input.valueAsNumber;
      const state = getState();
      const { w, h, ppi } = artboardSize(state);
      if (input.id === 'bleed') return apply({ bleedMm: value * mmPerUnit(bleedUnit.value, ppi) });
      const nextPpi = input.id === 'print-ppi' ? value : ppi;
      const scale = units.value === 'px' ? 1 : nextPpi / ppi;
      const px = Math.round(value * factor(units.value, ppi));
      const width = input.id === 'trim-width' ? px : Math.round(w * scale);
      const height = input.id === 'trim-height' ? px : Math.round(h * scale);
      apply(trimPatch({ width, height, ppi: nextPpi }));
    };
  }
  $('bleed-choices').onclick = (e) => {
    if (!e.target.dataset.mm) return;
    const mm = Number(e.target.dataset.mm);
    if (mm) bleedUnit.value = mm === 3.175 ? 'in' : 'mm';
    apply({ bleedMm: mm });
  };
  $('edge-to-edge').onchange = (e) => apply({ edgeToEdge: e.target.checked });
  $('show-trim').onchange = () => render();

  function render() {
    const state = getState();
    const flat = state.mode === 'flat';
    if (onFlat !== flat) {
      populate(picker, flat);
      onFlat = flat;
    }
    const size = artboardSize(state);
    const { w, h, ppi, width, height, inset } = size;
    const match = matchingPreset(size);
    const rotated = !match && matchingPreset({ w: h, h: w, ppi });
    const label = rotated
      ? 'Rotated · ' + decimal(w / ppi) + ' × ' + decimal(h / ppi) + ' in'
      : 'Custom · ' + w + ' × ' + h;
    const print = $('print');
    print.style.setProperty('--ratio', width / height);
    print.style.setProperty('--cut-x', (100 * inset) / width + '%');
    print.style.setProperty('--cut-y', (100 * inset) / height + '%');
    print.classList.toggle('cut-guide', !!inset && $('show-trim').checked);
    $('open-size').hidden = !flat;
    $('dimensions').textContent = width + ' × ' + height + ' px' + (inset ? ' incl. bleed' : '');
    if (!flat) {
      close();
      picker.value = state.format;
      return;
    }
    for (const select of [picker, preset]) {
      select.options[select.options.length - 1].text = match ? 'Custom…' : label;
      select.value = match?.id ?? 'custom';
    }
    $('swap-size').disabled = w === h;
    const unit = factor(units.value, ppi);
    fields[0].value = decimal(w / unit);
    fields[1].value = decimal(h / unit);
    fields[2].value = ppi;
    fields[3].value = decimal(state.bleedMm / mmPerUnit(bleedUnit.value, ppi));
    for (const b of $('bleed-choices').children)
      b.setAttribute(
        'aria-pressed',
        String(Math.abs(Number(b.dataset.mm) - state.bleedMm) < 0.00001),
      );
    $('edge-to-edge').checked = state.edgeToEdge;
    $('fill-note').textContent = state.edgeToEdge
      ? state.solidFrame && state.gutter
        ? 'The frame extends through the bleed.'
        : 'The pattern fills the trim without stretching. The edges reflect into the bleed.'
      : 'The paper border extends through the bleed.';
    $('trim-toggle').hidden = !inset;
    $('file-size').textContent = width + ' × ' + height + ' px · ' + ppi + ' ppi';
    $('size-note').textContent = inset
      ? 'Trim to ' + w + ' × ' + h + ' px. The dashed line stays out of exports.'
      : 'Check the product template before adding bleed. Some print areas already include it.';
  }
  return { render, close };
}
