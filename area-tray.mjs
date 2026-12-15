import { areaFormats, details, selectionFor } from './products.mjs';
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
    const box = card.el.getBoundingClientRect(),
      view = list.getBoundingClientRect();
    if (box.left < view.left) list.scrollLeft += box.left - view.left;
    if (box.right > view.right) list.scrollLeft += box.right - view.right;
  }
  function resize() {
    if (tray.hidden) return;
    const width = tray.clientWidth - $('area-controls').querySelector('.pin').offsetWidth - 30;
    const total = cards.reduce((n, c) => n + c.el.offsetWidth + 6, 0);
    prev.hidden = next.hidden = cards.length === 2 || total <= width;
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
  function createCard(area, sizes) {
    const el = document.createElement('div'),
      button = document.createElement('button');
    const img = new Image(),
      name = document.createElement('strong'),
      caption = document.createElement('span');
    el.className = 'area-card';
    button.dataset.area = area.key;
    img.alt = '';
    name.textContent = area.name;
    button.title = 'Edit ' + area.name;
    button.onclick = () => update({ area: area.key });
    button.append(img, name);
    const formats = areaFormats(area, sizes);
    const ratios = new Map();
    for (const entry of formats) {
      if (entry.ratio && !entry.preview && !ratios.has(entry.ratio))
        ratios.set(entry.ratio, entry.size);
    }
    el.append(button);
    if (ratios.size > 1) {
      const options = document.createElement('div');
      options.className = 'area-ratios';
      for (const [label, size] of ratios) {
        const option = document.createElement('button');
        option.textContent = label;
        option.dataset.ratio = label;
        option.setAttribute('aria-label', area.name + ' · ' + label);
        option.onclick = () =>
          update({
            area: area.key,
            ...(option.getAttribute('aria-pressed') === 'true' ? {} : { size }),
          });
        options.append(option);
      }
      el.append(options);
    } else button.append(caption);
    list.append(el);
    return { key: area.key, el, button, img, caption };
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
  return function render(state, d) {
    tray.hidden = !d || d.item.areas.length < 2;
    if (tray.hidden) {
      if (cards.length) clear();
      return;
    }
    const { product } = state;
    const key = JSON.stringify([product.id, d.color?.sizes]);
    if (key !== layout) {
      clear();
      layout = key;
      const main = selectionFor(d.item).area;
      cards = [...d.item.areas]
        .sort((a, b) => rank(a, main) - rank(b, main))
        .map((area) => createCard(area, d.color?.sizes ?? ['']));
    }
    const changed = selected !== product.area;
    selected = product.area;
    const designs = [snapshot(state), ...state.otherAreas];
    for (const card of cards) {
      const active = selected === card.key;
      card.design = designs.find((entry) => entry.product.area === card.key);
      const { w, h } = artboardSize(card.design);
      const label = ratio(w, h);
      const provisional = !details(card.design.product).dimensions && !card.design.customSize;
      card.el.classList.toggle('is-active', active);
      card.button.setAttribute('aria-pressed', String(active));
      card.caption.textContent = provisional ? 'Set size' : label;
      for (const b of card.el.querySelectorAll('[data-ratio]'))
        b.setAttribute('aria-pressed', String(b.dataset.ratio === label));
    }
    if (changed) resize();
    clearTimeout(timer);
    timer = setTimeout(paint, changed ? 0 : 110);
  };
}
