import { divisions } from './grid-rim.mjs';
import { bandSample, borderGroups, borderMotifs } from './ornament-borders.mjs';

// One chooser for all the rows. Keep it inside the inspector so opening it
// never covers the artwork, even on a small screen.
export function setupBorderPicker({ container, getState, change, icon }) {
  const chooser = document.createElement('section');
  chooser.id = 'border-choices';
  chooser.hidden = true;
  const options = [];
  let active;

  function close(focus = false) {
    if (!active) return;
    const { button } = active;
    active = null;
    chooser.hidden = true;
    button.setAttribute('aria-expanded', 'false');
    if (focus) button.focus({ preventScroll: true });
  }

  function option(name) {
    const button = document.createElement('button');
    button.type = 'button';
    button.value = name;
    button.innerHTML = bandSample(name) + '<span>' + name + '</span>';
    button.onclick = () => {
      const { key, index } = active;
      const values = getState()[key];
      close(true);
      if (name !== values[index]) change({ [key]: values.map((v, i) => (i === index ? name : v)) });
    };
    options.push(button);
    return button;
  }

  const none = option('None');
  none.textContent = 'No edge trim';
  chooser.append(none);
  for (const [group, names] of Object.entries(borderGroups)) {
    const title = document.createElement('strong');
    title.textContent = group;
    const list = document.createElement('div');
    list.setAttribute('role', 'group');
    list.setAttribute('aria-label', group);
    list.append(...names.map(option));
    chooser.append(title, list);
  }
  function open(control) {
    const same = active === control;
    close();
    if (same) return;
    const { button, key, index } = control;
    active = control;
    button.setAttribute('aria-expanded', 'true');
    chooser.setAttribute('aria-label', control.label);
    none.hidden = key !== 'bandTrim';
    none.textContent = getState().gridBorders ? 'No tile border' : 'No edge trim';
    const current = getState()[key][index];
    for (const option of options)
      option.setAttribute('aria-pressed', String(option.value === current));
    button.parentElement.after(chooser);
    chooser.hidden = false;
    chooser.scrollTop = 0;
    chooser.scrollIntoView?.({ block: 'nearest' });
    (options.find((o) => o.value === current) ?? options[1]).focus({ preventScroll: true });
  }

  chooser.onkeydown = (event) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      close(true);
    }
  };
  for (const event of ['click', 'focusin'])
    document.addEventListener(event, (e) => {
      if (active && !chooser.contains(e.target) && !active.button.contains(e.target)) close();
    });

  const rows = Array.from({ length: 6 }, (_, index) => {
    const row = document.createElement('div');
    row.className = 'band-row';
    row.append(String(index + 1));
    const controls = ['bands', 'bandTrim'].map((key) => {
      const button = document.createElement('button');
      button.type = 'button';
      const label = (key === 'bands' ? 'Motif' : 'Edge trim') + ' for border ' + (index + 1);
      const control = { key, index, label, button };
      button.setAttribute('aria-expanded', 'false');
      button.setAttribute('aria-controls', chooser.id);
      button.onclick = () => open(control);
      row.append(button);
      return control;
    });
    const size = document.createElement('select');
    size.setAttribute('aria-label', 'Subtile size for border ' + (index + 1));
    for (const n of divisions) size.add(new Option('1/' + n, n));
    size.onchange = () =>
      change({
        divisions: getState().divisions.map((v, i) => (index === i ? Number(size.value) : v)),
      });
    row.append(size);
    container.append(row);
    return { row, controls, size };
  });
  container.append(chooser);

  return function drawBorders(count) {
    const state = getState();
    if (active) close();
    container.classList.toggle('has-grid', !!state.gridBorders);
    document.getElementById('trim-label').textContent = state.gridBorders
      ? 'Tile border'
      : 'Edge trim';
    document.getElementById('division-label').hidden = !state.gridBorders;
    rows.forEach(({ row, controls, size }, i) => {
      row.hidden = i >= count;
      if (row.hidden) return;
      size.hidden = !state.gridBorders;
      size.disabled = state.bandTrim[i] === 'None';
      size.value = state.divisions?.[i] ?? 5;
      for (const { key, button, label } of controls) {
        const name = state[key][i];
        const caption = name === 'None' || borderMotifs.includes(name) ? name : 'Saved motif';
        button.setAttribute(
          'aria-label',
          (state.gridBorders ? label.replace('Edge trim', 'Tile border') : label) + ', ' + caption,
        );
        if (button.value === caption) continue;
        button.value = caption;

        button.innerHTML =
          '<i>' + bandSample(name) + '</i><span>' + caption + '</span>' + icon('down');
      }
    });
  };
}
