import { details, sizeNote } from './products.mjs';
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

export function createSizePanel({ getState, change, mobileLayout, closeEditors }) {
  const panel = $('size-dialog');
  const picker = $('format');
  const preset = $('size-preset');
  const units = $('trim-unit');
  const bleedUnit = $('bleed-unit');
  const fields = [$('trim-width'), $('trim-height'), $('print-ppi'), $('bleed')];
  let currentMenu, currentProduct;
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
    if (select === preset) select.add(new Option('Custom…', 'custom'));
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
    if (patch.bleedMm > 0) $('show-trim').checked = true;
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
  for (const button of $('bleed-choices').children) {
    $('quick-bleed').append(button.cloneNode(true));
  }
  $('quick-bleed').onclick = $('bleed-choices').onclick = (e) => {
    if (!e.target.dataset.mm) return;
    const mm = Number(e.target.dataset.mm);
    if (mm) bleedUnit.value = mm === 3.175 ? 'in' : 'mm';
    apply({ bleedMm: mm });
  };
  $('edge-to-edge').onchange = (e) => apply({ edgeToEdge: e.target.checked });
  $('restore-bleed').onclick = () => {
    const template = details(getState().product)?.dimensions;
    if (template) apply({ bleedMm: template.bleedMm });
  };
  $('show-trim').onchange = () => render();
  $('quick-guide').onchange = () => {
    $('show-trim').checked = $('quick-guide').checked;
    render();
  };

  function render() {
    const state = getState();
    const flat = state.mode === 'flat';
    const selected = flat ? details(state.product) : null;
    if (currentMenu !== state.mode) {
      currentMenu = state.mode;
      populate(picker, flat);
      populate(preset, flat);
    }
    preset.hidden = !!selected;
    $('size-context').hidden = !selected;
    if (currentProduct !== state.product?.id) {
      currentProduct = state.product?.id;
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
    const guideVisible = !!inset && $('show-trim').checked;
    print.classList.toggle('cut-guide', guideVisible);
    $('bleed-control').hidden = !flat;
    $('bleed-control').classList.toggle('with-bleed', guideVisible);
    $('bleed-status').textContent =
      'Bleed ' + decimal(state.bleedMm) + ' mm' + (inset && !guideVisible ? ' · Hidden' : '');
    $('bleed-control').title = guideVisible
      ? 'Shaded border is bleed. Dashed line is trim.'
      : 'Set bleed per side';
    const template = selected?.dimensions;
    const customBleed = template && Math.abs(state.bleedMm - template.bleedMm) > 0.00001;
    $('restore-bleed').hidden = !customBleed;
    if (customBleed)
      $('restore-bleed').textContent = 'Restore template · ' + decimal(template.bleedMm) + ' mm';
    $('bleed-hint').textContent = customBleed
      ? 'Custom bleed changes the file size. Check the finished size in Fourthwall.'
      : selected && !inset
        ? sizeNote(selected, state)
        : template?.estimated
          ? 'Estimated from the print area and finished size. Verify the trim in Fourthwall.'
          : 'The shaded border extends past the dashed trim line. Both guides stay out of exports.';
    $('quick-guide').checked = $('show-trim').checked;
    $('quick-guide').parentElement.hidden = !inset;
    $('print-ratio').hidden = !selected || (!template && !state.customSize);
    $('print-ratio').textContent = ratio(w, h);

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
    if (selected) {
      $('size-context').textContent = [ratio(w, h), selected.item.name, selected.area?.name]
        .filter(Boolean)
        .join(' · ');
    } else {
      for (const select of [picker, preset]) {
        const predefined = state.customSize ? null : match;
        if (select === preset)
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
    for (const b of document.querySelectorAll('#bleed-choices button,#quick-bleed button'))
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
    $('size-note').textContent = customBleed
      ? $('bleed-hint').textContent
      : selected && !inset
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
