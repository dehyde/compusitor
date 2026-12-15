import { details, sizeNote, areaSize, previewTrim } from './products.mjs';
import { formats } from './geometry.mjs';
import {
  artboardSize,
  ratio,
  matchingPreset,
  presets,
  trimPatch,
  validArtboard,
} from './artboard.mjs';

const $ = (id) => document.getElementById(id);
const decimal = (number) => Number(number.toFixed(4));
const factor = (unit, ppi) => (unit === 'in' ? ppi : unit === 'mm' ? ppi / 25.4 : 1);
const mmPerUnit = (unit, ppi) => (unit === 'mm' ? 1 : unit === 'in' ? 25.4 : 25.4 / ppi);

export function createSizePanel({ getState, change, mobileLayout, closeEditors, products }) {
  const panel = $('size-dialog');
  const picker = $('format');
  const preset = $('size-preset');
  const units = $('trim-unit');
  const bleedUnit = $('bleed-unit');
  const fields = [$('trim-width'), $('trim-height'), $('print-ppi'), $('bleed')];
  let currentMenu;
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
    select.add(new Option('Fourthwall…', 'catalog'));
    select.add(new Option('Custom…', 'custom'));
  }
  function productOptions(select, selected, product) {
    select.replaceChildren();
    const { item, color, area } = selected;
    const sizes = color?.sizes ?? [];
    const physical = sizes.some((s) => s.includes(' x '));
    const sizeGroup = document.createElement('optgroup');
    sizeGroup.label = 'Product size';
    for (const s of sizes) {
      const d = areaSize(area, sizes, s) ?? previewTrim(s);
      const label = physical
        ? ratio(d.width, d.height) + ' · ' + s.replaceAll('"', '').replace(' x ', ' × ')
        : s;
      sizeGroup.append(new Option(label, 'size:' + s));
    }
    const areas = document.createElement('optgroup');
    areas.label = 'Print area';
    for (const a of item.areas) {
      const d = areaSize(a, sizes, product.size);
      const label = d ? ratio(d.width, d.height) + ' · ' + a.name : a.name + ' · Preview';
      areas.append(new Option(label, 'area:' + a.key));
    }
    if (!area) areas.append(new Option('Preview · Set size', 'area:'));
    if (physical) select.append(sizeGroup);
    if (!physical || item.areas.length > 1) select.append(areas);
    if (!physical && sizes.length > 1) select.append(sizeGroup);
    select.add(new Option('Change product…', 'catalog'));
    select.add(new Option('Custom…', 'custom'));
  }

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
    if (patch.trim !== undefined && details(getState().product)?.dimensions) {
      patch.product = null;
      patch.colorTarget = 'screen';
      patch.bleedMm = 0;
    }
    if (!validArtboard({ ...getState(), ...patch })) {
      render();
      if (!panel.open) open();
      $('size-error').textContent =
        'Use positive dimensions up to 16,384 px, a ratio between 1∶9 and 9∶1, and 1–1200 ppi. Bleed can cover up to half the short side.';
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
    if (id === 'catalog') {
      render();
      return products.open(true);
    }
    if (id.startsWith('area:')) return products.update({ area: id.slice(5) });
    if (id.startsWith('size:')) return products.update({ size: id.slice(5) });
    if (id === 'custom') {
      if (!panel.open) open();
      render();
      $('trim-width').focus();
      $('trim-width').select();
      return;
    }
    const next = presets.find((p) => p.id === id);
    units.value = next.group === 'Aspect ratios' ? 'px' : 'in';
    apply({ ...trimPatch(next), customSize: false });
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
      apply({ ...trimPatch({ width, height, ppi: nextPpi }), customSize: true });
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
    const selected = flat ? details(state.product) : null;
    const menu = flat ? JSON.stringify(state.product) : 'cube';
    if (currentMenu !== menu) {
      currentMenu = menu;
      for (const select of [picker, preset]) {
        if (!selected) {
          populate(select, flat);
          continue;
        }
        productOptions(select, selected, state.product);
      }
      if (selected) units.value = 'px';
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
    const provisional = selected && !selected.dimensions && !state.customSize;
    $('dimensions').textContent =
      (provisional ? 'Preview · ' : '') +
      width +
      ' × ' +
      height +
      ' px' +
      (inset ? ' · ' + decimal(state.bleedMm) + ' mm bleed' : '');
    $('open-size').title =
      (provisional ? 'Preview · ' : '') +
      w +
      ' × ' +
      h +
      ' px · ' +
      ppi +
      ' ppi · ' +
      (inset ? decimal(state.bleedMm) + ' mm bleed' : 'No added bleed');
    $('open-size').classList.toggle('needs-size', Boolean(provisional));
    $('size-action').textContent = provisional ? 'Set size' : 'Size';
    $('open-size').setAttribute(
      'aria-label',
      provisional ? 'Set size and bleed' : 'Size and bleed',
    );
    $('open-size').querySelector('.size-suffix').hidden = Boolean(provisional);
    if (!flat) {
      close();
      picker.value = state.format;
      return;
    }
    for (const select of [picker, preset]) {
      if (selected) {
        const productSize = 'size:' + state.product.size;
        select.value = select.options[0].value.startsWith('size:')
          ? productSize
          : 'area:' + state.product.area;
        const active = select.selectedOptions[0];
        const summary = [ratio(w, h)];
        if (provisional) summary.push('Preview');
        if (state.product.size && state.product.size.toLowerCase() !== 'one size')
          summary.push(state.product.size.replaceAll('"', '').replace(' x ', ' × '));
        if (selected.area && selected.area.name !== 'Default') summary.push(selected.area.name);
        // Keep the closed picker legible on narrow screens. The full
        // description stays available in the size sheet and tooltip.
        if (active) active.text = (select === picker ? summary.slice(0, 2) : summary).join(' · ');
        select.title = summary.join(' · ') + ' · ' + $('open-size').title;
      } else {
        const predefined = state.customSize ? null : match;
        select.options[select.options.length - 1].text = predefined
          ? 'Custom…'
          : ratio(w, h) + ' · ' + label;
        select.value = predefined?.id ?? 'custom';
        select.title = select.selectedOptions[0]?.text ?? '';
      }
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
    $('size-note').textContent =
      selected && !inset
        ? sizeNote(selected, state)
        : inset
          ? (selected?.dimensions?.estimated ? sizeNote(selected, state) + ' ' : '') +
            'Trim to ' +
            w +
            ' × ' +
            h +
            ' px. The dashed line stays out of exports.'
          : 'Check the product template before adding bleed. Some print areas already include it.';
  }
  return { render, close, open };
}
