import { details, selectionFor } from './products.mjs';
import { artboardSize, ratio } from './artboard.mjs';
import { snapshot } from './compositions.mjs';
import { printSVG } from './save-panel.mjs';

const $ = (id) => document.getElementById(id);
const months =
  'january february march april may june july august september october november december'.split(
    ' ',
  );
function rank(area, main) {
  if (area.key === 'cover') return -2;
  const month = months.indexOf(area.key);
  if (month !== -1) return month;
  if (area.key === main) return -1;
  return (
    ['front', 'back', 'left', 'right', 'label'].findIndex((part) => area.key.includes(part)) + 1
  );
}

export function createAreaTray(update) {
  const tray = $('area-tray'),
    list = $('area-list'),
    prev = $('area-prev'),
    next = $('area-next');
  let cards = [],
    selected = '',
    layout = '',
    timer;
  function scrollToActive() {
    const card = cards.find((c) => c.key === selected);
    if (!card || tray.hidden) return;
    const box = card.button.getBoundingClientRect(),
      view = list.getBoundingClientRect();
    if (box.left < view.left) list.scrollLeft += box.left - view.left;
    if (box.right > view.right) list.scrollLeft += box.right - view.right;
  }
  function resize() {
    if (tray.hidden) return;
    const width = list.clientWidth + prev.offsetWidth + next.offsetWidth;
    const total = cards.reduce((n, c) => n + c.button.getBoundingClientRect().width, 0);
    prev.hidden = next.hidden = cards.length === 2 || total <= width + 1;
    scrollToActive();
  }
  new ResizeObserver(resize).observe(tray);
  function move(by) {
    const index = cards.findIndex((c) => c.key === selected);
    const card = cards[(index + by + cards.length) % cards.length];
    update({ area: card.key });
    card.button.focus({ preventScroll: true });
  }
  prev.onclick = () => move(-1);
  next.onclick = () => move(1);
  list.onkeydown = (e) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    move(e.key === 'ArrowRight' ? 1 : -1);
  };
  function clear() {
    clearTimeout(timer);
    for (const card of cards) if (card.url) URL.revokeObjectURL(card.url);
    list.replaceChildren();
    cards = [];
    layout = '';
    selected = '';
  }
  function createCard(area) {
    const button = document.createElement('button'),
      img = new Image(),
      name = document.createElement('strong'),
      caption = document.createElement('span');
    button.dataset.area = area.key;
    img.alt = '';
    name.textContent = area.name;
    button.title = 'Edit ' + area.name;
    button.onclick = () => update({ area: area.key });
    button.append(img, name, caption);
    list.append(button);
    return { key: area.key, button, img, caption };
  }
  function paint() {
    for (const card of cards) {
      const design = card.design;
      const key = JSON.stringify(design);
      if (card.cache === key) continue;
      card.cache = key;
      const { width, height } = artboardSize(design);
      const scale = 112 / Math.max(width, height);
      // Keep SVG IDs isolated from the main canvas and decode at thumbnail size.
      const source = printSVG(design).replace(
        /<svg ([^>]*?)width="[^"]+" height="[^"]+"/,
        '<svg $1width="' + width * scale + '" height="' + height * scale + '"',
      );
      if (card.url) URL.revokeObjectURL(card.url);
      card.url = URL.createObjectURL(new Blob([source], { type: 'image/svg+xml' }));
      card.img.src = card.url;
      card.img.style.backgroundColor = details(design.product).background ?? 'white';
      card.img.style.aspectRatio = width + '/' + height;
    }
  }
  return function render(state, d, ratioInPicker) {
    tray.hidden = !d || d.item.areas.length < 2;
    if (tray.hidden) {
      if (cards.length) clear();
      return;
    }
    const { product } = state;
    if (product.id !== layout) {
      clear();
      layout = product.id;
      const main = selectionFor(d.item).area;
      cards = [...d.item.areas].sort((a, b) => rank(a, main) - rank(b, main)).map(createCard);
    }
    const changed = selected !== product.area;
    selected = product.area;
    const designs = new Map(
      [snapshot(state), ...state.otherAreas].map((entry) => [entry.product.area, entry]),
    );
    const captions = new Set();
    for (const card of cards) {
      const design = designs.get(card.key);
      card.design = design;
      const { w, h } = artboardSize(design);
      const provisional = !details(design.product).dimensions && !design.customSize;
      const label = provisional ? 'Preview' : ratio(w, h);
      captions.add(label);
      card.button.setAttribute('aria-pressed', String(selected === card.key));
      card.caption.textContent = label;
    }
    // Don't repeat a shared ratio from the size selector on every surface.
    const hideCaption = captions.size === 1 && (ratioInPicker || captions.has('Preview'));
    for (const card of cards) card.caption.hidden = hideCaption;
    if (changed) resize();
    clearTimeout(timer);
    timer = setTimeout(paint, changed ? 0 : 110);
  };
}
