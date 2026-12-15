import { listPrints, deletePrint } from './account.mjs';
import { metadataId, previousGallery, readSnapshot } from './compositions.mjs';
import { details } from './products.mjs';

const $ = (id) => document.getElementById(id);

export function createGallery({ hosted, mobileLayout, printSVG, beforeOpen, openComposition }) {
  const dialog = $('gallery-dialog');
  const grid = $('library');
  const viewer = $('gallery-view');
  const selection = $('gallery-selection');
  const art = $('gallery-art');
  const search = $('gallery-search');
  const more = $('more-prints');
  const retry = $('retry-prints');
  const status = $('gallery-status');
  const remove = $('delete-print');
  const images = new Map();
  const urls = new Map();
  const cards = new Map();
  let items = [],
    matches = [],
    selected;
  let cursor,
    loading,
    unavailable,
    generation = 0;

  // Keep each URL until its print is deleted or the gallery closes. Filtering
  // and pagination rebuild the cards without invalidating previously seen art.
  function artwork(item) {
    if (!urls.has(item)) {
      const blob = new Blob([printSVG(item.settings)], { type: 'image/svg+xml' });
      urls.set(item, URL.createObjectURL(blob));
    }
    return urls.get(item);
  }
  const lazy = new IntersectionObserver(
    (entries) => {
      for (const { target, isIntersecting } of entries) {
        const item = images.get(target);
        if (!isIntersecting || !item) continue;
        lazy.unobserve(target);
        target.src = artwork(item);
      }
    },
    { root: $('gallery-scroll'), rootMargin: '150px' },
  );

  function show(item, scroll = false) {
    if (selected) cards.get(selected)?.setAttribute('aria-pressed', 'false');
    selected = item;
    selection.hidden = viewer.hidden = !item;
    if (!item) {
      art.removeAttribute('src');
      return;
    }
    const card = cards.get(item);
    card.setAttribute('aria-pressed', 'true');
    if (scroll) {
      const container = $('gallery-scroll');
      const rect = card.getBoundingClientRect(),
        bounds = container.getBoundingClientRect();
      if (rect.top < bounds.top) container.scrollTop += rect.top - bounds.top - 3;
      else if (rect.bottom > bounds.bottom) container.scrollTop += rect.bottom - bounds.bottom + 3;
    }
    art.src = artwork(item);
    art.alt = item.name;
    const product = details(item.settings.product);
    art.style.backgroundColor = product?.background ?? '';
    $('gallery-name').textContent = item.name;
    $('gallery-info').textContent = [
      matches.indexOf(item) + 1 + ' / ' + matches.length + (cursor ? '+' : ''),
      item.legacy ? 'On this device' : (product?.item.name ?? item.settings.format),
    ].join(' · ');
    $('gallery-prev').hidden = $('gallery-next').hidden = matches.length < 2;
    remove.hidden = !!item.legacy;
    remove.disabled = false;
    remove.setAttribute('aria-label', 'Delete ' + item.name);
  }

  function render() {
    const query = search.value.trim().toLowerCase();
    matches = items.filter(
      (item) =>
        !query ||
        item.name.toLowerCase().includes(query) ||
        details(item.settings.product)?.item.name.toLowerCase().includes(query),
    );
    lazy.disconnect();
    cards.clear();
    images.clear();
    grid.replaceChildren();
    for (const item of matches) {
      const card = document.createElement('button');
      card.className = 'open-print';
      card.title = 'Preview ' + item.name;
      card.setAttribute('aria-pressed', 'false');
      const img = document.createElement('img');
      img.alt = '';
      img.style.backgroundColor = details(item.settings.product)?.background ?? '';
      const label = document.createElement('span');
      label.textContent = item.name;
      card.append(img, label);
      card.onclick = () => show(item);
      cards.set(item, card);
      images.set(img, item);
      grid.append(card);
      if (urls.has(item)) img.src = urls.get(item);
      else lazy.observe(img);
    }
    search.hidden = !items.length && !query;
    if (!matches.length) {
      grid.textContent = loading
        ? 'Loading your prints…'
        : !retry.hidden
          ? ''
          : query
            ? 'No matching prints.'
            : hosted
              ? 'Use Save to add your first print.'
              : 'Open the signed-in site to see your account gallery.';
    }
    show(matches.includes(selected) ? selected : matches[0]);
    more.hidden = !cursor || !retry.hidden;
    more.disabled = loading;
    if (retry.hidden)
      status.textContent = unavailable
        ? unavailable +
          (unavailable === 1 ? ' print couldn’t be read.' : ' prints couldn’t be read.') +
          ' Originals kept.'
        : '';
  }

  async function loadPage() {
    if (loading || !dialog.open || !hosted) return;
    const id = generation;
    const firstPage = !cursor;
    retry.hidden = true;
    loading = true;
    more.disabled = true;
    try {
      const result = await listPrints(cursor);
      if (id !== generation) return;
      const byId = new Map(items.map((item) => [item.id, item]));
      for (const item of result.entries) if (!byId.has(item.id)) byId.set(item.id, item);
      items = [...byId.values()].sort((a, b) => Number(!!a.legacy) - Number(!!b.legacy));
      if (firstPage && selected?.legacy && result.entries.length && !search.value)
        selected = undefined;
      unavailable += result.unavailable;
      cursor = result.cursor;
    } catch (error) {
      if (id !== generation) return;
      retry.hidden = false;
      status.textContent = error.message;
    } finally {
      if (id === generation) {
        loading = false;
        render();
        if (cursor && retry.hidden && (search.value.trim() || !matches.length)) loadPage();
      }
    }
  }

  function step(amount) {
    if (matches.length < 2) return;
    const index = matches.indexOf(selected);
    show(matches[(index + amount + matches.length) % matches.length], true);
    if (cursor && index + amount >= matches.length - 2 && retry.hidden) loadPage();
  }
  $('gallery-prev').onclick = () => step(-1);
  $('gallery-next').onclick = () => step(1);
  let touch;
  viewer.ontouchstart = (e) => {
    touch = e.touches.length === 1 ? e.touches[0] : null;
  };
  viewer.ontouchend = (e) => {
    if (!touch) return;
    const dx = e.changedTouches[0].clientX - touch.clientX;
    const dy = e.changedTouches[0].clientY - touch.clientY;
    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) step(dx < 0 ? 1 : -1);
    touch = null;
  };
  document.addEventListener('keydown', (e) => {
    if (!dialog.open) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      close();
      return;
    }
    if (e.target.matches('input, textarea, select')) return;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      step(e.key === 'ArrowLeft' ? -1 : 1);
    }
  });
  search.oninput = () => {
    $('gallery-scroll').scrollTop = 0;
    render();
    if (search.value.trim() && cursor && retry.hidden) loadPage();
  };
  more.onclick = retry.onclick = loadPage;
  $('gallery-scroll').onscroll = ({ target }) => {
    if (
      cursor &&
      retry.hidden &&
      target.scrollHeight - target.scrollTop - target.clientHeight < 100
    )
      loadPage();
  };
  $('open-in-editor').onclick = () => {
    if (!selected) return;
    const { settings } = selected;
    close();
    openComposition(settings);
  };
  remove.onclick = async () => {
    const item = selected;
    if (
      !item ||
      item.legacy ||
      !window.confirm('Delete “' + item.name + '” from your account on all devices?')
    )
      return;
    const id = generation;
    remove.disabled = true;
    try {
      await deletePrint(item.id);
      if (generation !== id) return;
      const index = matches.indexOf(item);
      if (selected === item) selected = matches[index + 1] ?? matches[index - 1];
      items = items.filter((entry) => entry !== item);
      if (urls.has(item)) URL.revokeObjectURL(urls.get(item));
      urls.delete(item);
      render();
      if (!matches.length && cursor) loadPage();
    } catch {
      if (generation === id) {
        remove.disabled = false;
        status.textContent = 'Could not delete this print. Please retry.';
      }
    }
  };
  $('open-svg').onclick = () => $('svg-file').click();
  $('svg-file').onchange = async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    try {
      const doc = new DOMParser().parseFromString(await file.text(), 'application/xml');
      const data = doc.querySelector('svg:root > metadata#' + metadataId);
      const settings = readSnapshot(JSON.parse(data.textContent));
      if (dialog.open) {
        close();
        openComposition(settings);
      }
    } catch {
      status.textContent =
        'Choose a Memphis SVG saved with editable settings from this playground.';
    }
  };
  function cleanup() {
    generation++;
    loading = false;
    document.body.classList.remove('gallery-open');
    $('mobile-gallery').setAttribute('aria-expanded', 'false');
    show(null);
    selection.prepend(viewer);
    lazy.disconnect();
    images.clear();
    cards.clear();
    grid.replaceChildren();
    for (const url of urls.values()) URL.revokeObjectURL(url);
    urls.clear();
    items = matches = [];
  }
  function close() {
    if (!dialog.open) return;
    dialog.close();
    cleanup();
  }
  dialog.oncancel = (event) => {
    event.preventDefault();
    close();
  };
  dialog.onclick = (e) => {
    if (e.target !== dialog) return;
    const rect = dialog.getBoundingClientRect();
    if (
      e.clientX < rect.left ||
      e.clientX > rect.right ||
      e.clientY < rect.top ||
      e.clientY > rect.bottom
    )
      close();
  };
  $('close-gallery').onclick = close;
  $('gallery').onclick = $('mobile-gallery').onclick = () => {
    if (dialog.open) return close();
    beforeOpen();
    if (mobileLayout.matches) {
      $('stage').append(viewer);
      document.body.classList.add('gallery-open');
      $('mobile-gallery').setAttribute('aria-expanded', 'true');
      dialog.show();
    } else dialog.showModal();
    search.value = '';
    $('gallery-scroll').scrollTop = 0;
    retry.hidden = true;
    unavailable = 0;
    cursor = null;
    // Only original, browser-era snapshots are read here. Account saves never
    // write to local storage or silently copy old files between devices.
    try {
      const old = previousGallery(localStorage);
      items = old.entries.map((entry) => ({ ...entry, legacy: true }));
      unavailable = old.unavailable;
    } catch {
      items = [];
    }
    loadPage();
    render();
  };
  return {
    close,
    isOpen: () => dialog.open,
    saved(item) {
      if (!dialog.open) return;
      items = [item, ...items.filter((entry) => entry.id !== item.id)];
      render();
    },
  };
}
