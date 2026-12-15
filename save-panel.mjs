import { details } from './products.mjs';
import { listPrints, savePrint, deletePrint, site } from './account.mjs';
import { artboardSize } from './artboard.mjs';
import { tagPNG, pngArchive } from './png.mjs';
import { renderFlat } from './flat.mjs';
import { outputPalette } from './palette.mjs';
import { metadataId, snapshot, readSnapshot, savedCompositions } from './compositions.mjs';

const $ = (id) => document.getElementById(id);
const svgBlob = () =>
  new Blob([$('print').firstElementChild.outerHTML], { type: 'image/svg+xml;charset=utf-8' });

function download(blob, name) {
  const url = URL.createObjectURL(blob),
    link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
async function png(blob, state) {
  const { width, height, ppi } = artboardSize(state);
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    canvas.getContext('2d').drawImage(img, 0, 0);
    const file = await new Promise((resolve, reject) =>
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('PNG encoding failed'))),
        'image/png',
      ),
    );
    canvas.width = canvas.height = 0;
    return state.mode === 'flat' ? tagPNG(file, ppi) : file;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function printSVG(design) {
  const { colors, base } = outputPalette(design);
  return renderFlat({ ...design, ...base }, colors);
}
export async function downloadProduct(state, progress) {
  const { item } = details(state.product);
  const designs = [snapshot(state), ...structuredClone(state.otherAreas ?? [])];
  const files = [],
    missing = [],
    failed = [];
  for (const design of designs) {
    const { dimensions, area } = details(design.product);
    const label = area?.name ?? item.name;
    if (!dimensions && !design.customSize) {
      missing.push(label);
      continue;
    }
    const { width, height } = artboardSize(design);
    const name = [item.slug, area?.key, width + 'x' + height].filter(Boolean).join('-') + '.png';
    progress('Preparing ' + label + ' · ' + width + ' × ' + height + ' px');
    try {
      const svg = new Blob([printSVG(design)], { type: 'image/svg+xml;charset=utf-8' });
      files.push({ name, blob: await png(svg, { ...design, mode: 'flat' }) });
    } catch {
      failed.push(label);
    }
  }
  if (files.length === 1) download(files[0].blob, files[0].name);
  if (files.length > 1) download(await pngArchive(files), item.slug + '-print-areas.zip');
  const notes = [];
  if (files.length)
    notes.push(
      files.length === 1
        ? 'PNG prepared.'
        : files.length + ' PNGs prepared. Unzip them before uploading.',
    );
  if (missing.length) notes.push('Set dimensions before exporting ' + missing.join(', ') + '.');
  if (failed.length)
    notes.push('Could not encode ' + failed.join(', ') + '. Try another device or export SVG.');
  progress(notes.join(' '));
}

export const artworkPNG = (state) => png(svgBlob(), state);
export async function exportArtwork(state, ext, filename) {
  const stem =
    state.mode === 'flat'
      ? ['memphis', state.flatSeed, state.product?.area]
          .filter((x) => x !== undefined && x !== '')
          .join('-')
      : 'box-matrix-' + state.seed;
  const svg = svgBlob();
  download(ext === 'svg' ? svg : await png(svg, state), (filename ?? stem) + '.' + ext);
}

export function createSavePanel({ getState, load, closeEditors, mobileLayout, icon, announce }) {
  const dialog = $('save-dialog');
  const gallery = $('library');
  const status = $('save-status');
  const name = $('save-name');
  const imageAction = $('save-image');
  let preview;
  let imageFile, canShare;
  const thumbs = new Map();

  // Only render library artwork as it scrolls into view. Blob images isolate
  // each drawing from the live SVG and don't need persistent thumbnail storage.
  const observer = new IntersectionObserver((entries) => {
    for (const { target, isIntersecting } of entries) {
      const item = thumbs.get(target);
      if (!isIntersecting || !item || item.url) continue;
      observer.unobserve(target);
      const { colors, base } = outputPalette(item.settings);
      const svg = renderFlat({ ...item.settings, ...base }, colors);
      item.url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
      target.style.background = details(item.settings.product)?.background ?? '';
      target.src = item.url;
    }
  });
  function clearGallery() {
    observer.disconnect();
    for (const { url } of thumbs.values()) if (url) URL.revokeObjectURL(url);
    thumbs.clear();
    gallery.replaceChildren();
  }
  function openComposition(settings) {
    close();
    load(settings);
    announce('Composition opened');
  }
  const submit = $('save-submit');
  const more = $('more-prints');
  const retry = $('retry-prints');
  const hosted = !!document.querySelector('meta[name="compusitor-account"]');
  let requestId = 0;
  let items = [];
  let cursor = null;
  let saving = false;
  let loading = false;
  function renderGallery() {
    clearGallery();
    submit.disabled = saving;
    more.hidden = !cursor;
    more.disabled = loading;
    if (!items.length) {
      gallery.textContent = loading
        ? 'Loading your prints…'
        : hosted
          ? 'Your saved compositions will appear here.'
          : 'Open the signed-in site to see your account library.';
      return;
    }
    for (const item of items) {
      const card = document.createElement('div');
      card.className = 'saved-print';
      const open = document.createElement('button');
      open.className = 'open-print';
      open.title = 'Open ' + item.name;
      const img = document.createElement('img');
      img.alt = '';
      const label = document.createElement('span');
      label.textContent = item.name;
      open.append(img, label);
      open.onclick = () => openComposition(item.settings);
      card.append(open);
      if (hosted) {
        const remove = document.createElement('button');
        remove.className = 'icon-btn';
        remove.innerHTML = icon('trash');
        remove.setAttribute('aria-label', 'Delete ' + item.name);
        remove.onclick = async () => {
          if (!window.confirm('Delete “' + item.name + '” from your account on all devices?'))
            return;
          remove.disabled = true;
          try {
            await deletePrint(item.id);
            items = items.filter((entry) => entry.id !== item.id);
            if (dialog.open) {
              renderGallery();
              status.textContent = 'Composition deleted from your account.';
            }
          } catch {
            remove.disabled = false;
            status.textContent = 'Could not delete this composition. Please retry.';
          }
        };
        card.append(remove);
      }
      gallery.append(card);
      thumbs.set(img, item);
      observer.observe(img);
    }
  }

  async function refresh(append = false) {
    const id = ++requestId;
    if (!append) {
      items = [];
      cursor = null;
    }
    retry.hidden = true;
    if (!hosted) {
      try {
        items = savedCompositions(localStorage);
      } catch {
        items = [];
      }
      $('library-title').textContent = items.length ? 'Previous browser saves' : 'Account library';
      $('save-hint').textContent = items.length
        ? 'Open an old print, then continue to your account to save it online. The original stays here.'
        : 'Continue to the private site with your composition to save it online.';
      renderGallery();
      return;
    }
    loading = true;
    renderGallery();
    try {
      const result = await listPrints(cursor);
      if (id !== requestId) return;
      const byId = new Map(items.map((item) => [item.id, item]));
      for (const item of result.entries) byId.set(item.id, item);
      items = [...byId.values()];
      cursor = result.cursor;
    } catch (error) {
      if (id !== requestId) return;
      retry.hidden = false;
      status.textContent = error.message;
    } finally {
      if (id === requestId) {
        loading = false;
        renderGallery();
        if (!retry.hidden && !items.length) gallery.textContent = 'Library unavailable.';
      }
    }
  }
  more.onclick = () => refresh(true);
  retry.onclick = () => {
    status.textContent = '';
    refresh();
  };
  $('save-form').onsubmit = async (e) => {
    e.preventDefault();
    if (saving) return;
    const settings = readSnapshot(getState());
    if (!hosted) {
      // A fragment stays out of the HTTP request. The destination requires
      // confirmation in the signed-in editor before writing anything.
      const handoff = encodeURIComponent(JSON.stringify({ name: name.value, settings }));
      window.open(site + '#composition=' + handoff, '_blank', 'noopener,noreferrer');
      return;
    }
    saving = true;
    submit.disabled = true;
    status.textContent = 'Saving to your account…';
    try {
      const item = await savePrint(name.value, settings);
      if (dialog.open) {
        items = [item, ...items.filter((entry) => entry.id !== item.id)];
        name.value = '';
        name.blur();
        renderGallery();
        status.textContent = 'Saved “' + item.name + '” to your account.';
      } else announce('Saved “' + item.name + '” to your account.');
    } catch {
      const message = 'Save not confirmed. Check your library or retry.';
      if (dialog.open) status.textContent = message;
      else announce(message);
    } finally {
      saving = false;
      submit.disabled = false;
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
      if (dialog.open) openComposition(settings);
    } catch {
      status.textContent =
        'Choose a Memphis SVG saved with editable settings from this playground.';
    }
  };

  function clearPreview() {
    if (preview) {
      URL.revokeObjectURL(preview.src);
      preview.remove();
      preview = undefined;
    }
    imageFile = undefined;
    canShare = false;
    $('press-hint').hidden = true;
  }
  async function updatePreview(state) {
    clearPreview();
    imageAction.querySelector('span').textContent = 'Save PNG';
    if (!mobileLayout.matches) return;
    // A real image lets embedded browsers offer their own long-press save.
    const img = document.createElement('img');
    img.alt = 'Current composition';
    preview = img;
    try {
      const blob = await png(svgBlob(), state);
      if (preview !== img) return;
      img.src = URL.createObjectURL(blob);
      $('print').append(img);
      $('press-hint').hidden = false;
      imageFile = new File([blob], 'memphis-' + state.flatSeed + '.png', { type: 'image/png' });
      if (navigator.share && navigator.canShare?.({ files: [imageFile] })) {
        canShare = true;
        imageAction.querySelector('span').textContent = 'Save or share';
      }
    } catch {
      // PNG and SVG downloads remain available if previewing is unsupported.
    }
  }
  imageAction.onclick = async () => {
    const file = imageFile;
    if (file && canShare) {
      try {
        await navigator.share({ files: [file] });
        return;
      } catch (e) {
        if (e.name === 'AbortError') return;
        // Some embedded browsers advertise sharing but block the share sheet.
      }
    }
    try {
      if (file) download(file, file.name);
      else await exportArtwork(getState(), 'png');
    } catch {
      status.textContent = 'Could not save this image. Try Download PNG under Export.';
    }
  };
  $('save-svg').onclick = async () => {
    try {
      await exportArtwork(getState(), 'svg');
    } catch {
      status.textContent = 'Could not download the SVG. Please try again.';
    }
  };

  function update() {
    const state = getState();
    const flat = state.mode === 'flat';
    $('save').hidden = $('mobile-save').hidden = !flat;
    if (!flat) close();
    if (!dialog.open) return;
    name.placeholder = 'Memphis ' + state.flatSeed;
    status.textContent = '';
    updatePreview(state);
  }
  function close() {
    if (dialog.open) dialog.close();
  }
  function toggle() {
    if (dialog.open) return close();
    closeEditors();
    if (mobileLayout.matches) {
      dialog.show();
      document.body.classList.add('save-open');
      $('mobile-save').setAttribute('aria-expanded', 'true');
    } else dialog.showModal();
    dialog.querySelector('.dialog-body').scrollTop = 0;
    update();
    refresh();
  }
  dialog.onclose = () => {
    if (dialog.open) return;
    document.body.classList.remove('save-open');
    $('mobile-save').setAttribute('aria-expanded', 'false');
    requestId++;
    loading = false;
    name.value = '';
    clearPreview();
    clearGallery();
  };
  dialog.onclick = (e) => {
    if (e.target !== dialog) return;
    const bounds = dialog.getBoundingClientRect();
    if (
      e.clientX < bounds.left ||
      e.clientX > bounds.right ||
      e.clientY < bounds.top ||
      e.clientY > bounds.bottom
    )
      close();
  };
  $('save').onclick = $('mobile-save').onclick = toggle;
  $('close-save').onclick = close;
  function receivePrint(title) {
    name.value = title;
    toggle();
    status.textContent = 'Print ready. Choose Save to account to keep it.';
  }
  return { close, update, receivePrint };
}
