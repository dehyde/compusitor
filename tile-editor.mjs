import { divisions, maxNesting } from './grid-rim.mjs';
import { borderGroups } from './ornament-borders.mjs';
import { fixedMotifs } from './flat.mjs';

// A sibling SVG handles selection. The first SVG remains the exact print file,
// even when the product uses a knockout mask or the trim includes bleed.
const $ = (id) => document.getElementById(id);

export function createTileEditor({ print, getState, change, mobileLayout, beforeSelect }) {
  const panel = $('tile-controls');
  const sidebar = panel.closest('.controls');
  let tiles = [],
    selected,
    layer,
    output,
    area,
    savedScroll = 0;

  // Use the same icons and scales as Structure, without its pin controls or
  // multiple-selection handlers. Eligibility follows the rendered tile.
  for (const key of ['weights', 'motifs']) {
    const group = $('tile-' + key);
    for (const child of $(key).children) group.append(child.cloneNode(true));
    for (const button of group.querySelectorAll('.texture-btn')) {
      button.onclick = () =>
        update(
          key === 'weights'
            ? { level: Number(button.dataset.weight) }
            : { motif: button.dataset.motif },
        );
    }
  }

  function update(patch) {
    const edits = getState().tileEdits;
    // Keep entries scoped to the current layout, even after many generations.
    const next = {};
    // Preserve the other modes' edits and any faces turned away from the camera.
    const { mode, seed } = getState();
    const cube = mode === 'cube';
    for (const [id, edit] of Object.entries(edits)) {
      const owner = id.startsWith('m:') ? 'cube' : id.startsWith('o:') ? 'ornament' : 'flat';
      if (owner !== mode || (cube && id.startsWith('m:' + seed + ':')))
        next[id] = edit;
    }
    if (!cube) for (const { id } of tiles) if (edits[id]) next[id] = edits[id];
    if (patch) next[selected.id] = { ...edits[selected.id], ...patch };
    else delete next[selected.id];
    change({ tileEdits: next });
  }

  function swap() {
    update({ background: selected.foreground, foreground: selected.background });
  }
  $('tile-fill').onclick = (e) => {
    const value = e.target.closest('button')?.value;
    if (value && selected.solid !== (value === 'solid')) {
      // A solid fallback has no eligible generated motif to bring back.
      if (value !== 'solid' && !selected.motif) update({ solid: false, motif: 'Stripes' });
      else update({ solid: value === 'solid' });
    }
  };
  const border=$('tile-border'), size=$('tile-division');
  for(const [group,names] of Object.entries(borderGroups)){
    const section=document.createElement('optgroup');
    section.label=group;
    for(const name of names)section.append(new Option(name,name));
    border.append(section);
  }
  for(const n of divisions)size.add(new Option('1/'+n,n));
  border.onchange=()=>update({border:border.value});
  size.onchange=()=>update({division:Number(size.value)});
  $('tile-swap').onclick = swap;
  $('tile-reset').onclick = () => update(null);
  $('tile-done').onclick = () => {
    close();
    print.focus({ preventScroll: true });
  };

  function paint(slot) {
    if (slot === -1) return output.base.paper;
    if (!slot) return output.base.ink;
    return output.colors[Math.min(output.colors.length, slot) - 1];
  }
  for (const name of ['foreground', 'background']) {
    $('tile-' + name).onclick = (e) => {
      const button = e.target.closest('button');
      if (!button) return;
      const slot = Number(button.dataset.slot);
      if (paint(slot) === paint(selected[name])) return;
      const other = name === 'foreground' ? 'background' : 'foreground';
      // A tap on the opposite swatch reverses the motif without erasing it.
      if (paint(slot) === paint(selected[other])) swap();
      else update({ [name]: slot });
    };
  }

  function swatches(name) {
    const group = $('tile-' + name);
    const slots = [0, ...output.colors.map((_, i) => i + 1), -1];
    const seen = new Set();
    const colors = slots.filter((i) => {
      const hex = paint(i).toUpperCase();
      if (seen.has(hex)) return false;
      seen.add(hex);
      return true;
    });
    if (group.dataset.slots !== colors.join()) {
      group.dataset.slots = colors.join();
      group.replaceChildren(
        ...colors.map((i) => {
          const button = document.createElement('button');
          button.type = 'button';
          button.dataset.slot = i;
          return button;
        }),
      );
    }
    for (const button of group.children) {
      const slot = Number(button.dataset.slot);
      const color = paint(slot);
      const label =
        color === output.surface
          ? 'Product color · unprinted'
          : slot === -1
            ? 'Paper'
            : slot
              ? 'Sample ' + slot
              : 'Ink';
      button.style.setProperty('--chip', color);
      button.title = label + ' · ' + color;
      button.setAttribute('aria-label', button.title);
      button.setAttribute(
        'aria-pressed',
        String(color.toUpperCase() === paint(selected[name]).toUpperCase()),
      );
    }
  }
  function refresh() {
    for (const rect of layer.querySelectorAll('[data-tile]'))
      rect.setAttribute('aria-pressed', String(rect.dataset.tile === selected?.id));
    if (!selected) return;
    const { solid, motif, level, edited } = selected;
    const rim = selected.border && selected.border !== 'None';
    const state=getState();
    $('tile-border-controls').hidden=state.mode==='cube'||(state.mode==='ornament'&&!state.gridBorders)||selected.depth>=maxNesting;
    border.value=selected.border??'None';
    size.value=selected.division??5;
    size.parentElement.hidden=!rim;
    const copies = tiles.filter((tile) => tile.id === selected.id).length;
    $('selected-heading').textContent = copies > 1 ? copies + ' linked tiles'
      : selected.polygon ? 'Selected face tile' : selected.depth ? 'Selected subtile'
      : selected.role==='rosette' ? 'Rosette tile' : selected.role==='corner' ? 'Corner tile'
      : selected.role==='border' ? 'Border tile' : 'Selected tile';
    for (const button of $('tile-fill').children)
      button.setAttribute('aria-pressed', String((button.value === 'solid') === solid));
    $('tile-background-label').textContent = solid ? 'Fill color' : 'Background';
    $('tile-foreground-row').hidden = $('tile-swap').hidden = solid && !rim;
    $('tile-motif-group').hidden = solid;
    $('tile-weight-group').hidden = !rim && (solid || fixedMotifs.includes(motif));
    $('tile-fill').hidden = selected.shapeRequired;
    for (const group of $('tile-motifs').children)
      group.hidden = group.getAttribute('aria-label') === 'Shapes'
        ? !selected.shapesAllowed
        : selected.shapeRequired;
    swatches('background');
    if (!solid || rim) swatches('foreground');
    for (const button of $('tile-motifs').querySelectorAll('[data-motif]'))
      button.setAttribute('aria-pressed', String(!solid && button.dataset.motif === motif));
    for (const button of $('tile-weights').children)
      button.setAttribute('aria-pressed', String(Number(button.dataset.weight) === level));
    $('tile-reset').disabled = !edited;
  }

  function close() {
    if (!selected) return;
    selected = null;
    refresh();
    panel.hidden = true;
    document.body.classList.remove('tile-editing', 'structure-open');
    $('mobile-structure').setAttribute('aria-expanded', 'false');
    sidebar.scrollTop = savedScroll;
  }
  function select(id, next = tiles.find((tile) => tile.id === id)) {
    if (!next) return close();
    if (!selected) {
      beforeSelect();
      savedScroll = sidebar.scrollTop;
      document.body.classList.add('tile-editing');
      if (mobileLayout.matches) document.body.classList.add('structure-open');
      panel.hidden = false;
      sidebar.scrollTop = $('structure-panel').scrollTop = 0;
    }
    selected = next;
    refresh();
  }

  function render(next, palette) {
    const product = getState().product;
    const path = [product?.id, product?.area].join('/');
    if (selected && (area !== path || !next.some((t) => t.id === selected.id))) close();
    area = path;
    if (!next.length) {
      tiles = [];
      return;
    }
    output = palette;
    const artwork = print.firstElementChild;
    const circle = artwork.querySelector('#disc circle');
    // Clip the hit regions to the same clean disc as the artwork. Omit
    // entirely hidden cells from the keyboard order, too.
    tiles = next;
    if (circle) {
      const cx = Number(circle.getAttribute('cx')),
        cy = Number(circle.getAttribute('cy'));
      const radius = Number(circle.getAttribute('r'));
      tiles = next.filter(
        ({ left, top, width, height }) =>
          Math.hypot(
            Math.max(left - cx, 0, cx - left - width),
            Math.max(top - cy, 0, cy - top - height),
          ) < radius,
      );
    }
    if (selected && !tiles.some((t) => t.id === selected.id)) close();
    // Stay on the same physical occurrence when editing a reflected tile.
    if (selected) selected = tiles.find((t) => t.id === selected.id &&
      t.left === selected.left && t.top === selected.top) ?? tiles.find((t) => t.id === selected.id);
    layer = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    layer.id = 'tile-map';
    layer.setAttribute('viewBox', artwork.getAttribute('viewBox'));
    layer.setAttribute('role', 'group');
    layer.setAttribute('aria-label', 'Select a tile to edit');
    const rects = tiles
      .map(({ id, left, top, width, height, motif, solid, polygon, plane }, i) => {
        const region = polygon ? `polygon points="${polygon}"` :
          `rect x="${left}" y="${top}" width="${width}" height="${height}"`;
        const backing = plane ? `<polygon points="${plane}" pointer-events="fill" fill="transparent"/>` : '';
        return backing + `<${region} data-tile="${id}" role="button" aria-label="Tile ${i + 1} · ${solid ? 'Solid' : motif}"/>`;
      })
      .join('');
    layer.innerHTML = circle
      ? `<defs><clipPath id="tile-disc">${circle.outerHTML}</clipPath></defs><g clip-path="url(#tile-disc)">${rects}</g>`
      : rects;
    print.append(layer);
    refresh();
  }
  function keydown(event) {
    if (!tiles.length) return false;
    if (event.key === 'Enter' || event.key === ' ') {
      if (selected) $('tile-done').focus();
      else select(tiles[0].polygon ? tiles.at(-1).id : tiles[0].id);
      return true;
    }
    if (!selected || !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key))
      return false;
    const horizontal = ['ArrowLeft', 'ArrowRight'].includes(event.key);
    const sign = ['ArrowLeft', 'ArrowUp'].includes(event.key) ? -1 : 1;
    let best = Infinity,
      next;
    for (const t of tiles) {
      const dx = t.left - selected.left + (t.width - selected.width) / 2;
      const dy = t.top - selected.top + (t.height - selected.height) / 2;
      const forward = sign * (horizontal ? dx : dy);
      if (forward <= 0.001) continue;
      const distance = forward + 2 * Math.abs(horizontal ? dy : dx);
      if (distance < best) {
        best = distance;
        next = t;
      }
    }
    if (next) select(next.id, next);
    return true;
  }
  return { render, select, close, keydown };
}
