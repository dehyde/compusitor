import { artboardSize } from './artboard.mjs';
import { tagPNG } from './png.mjs';
import { renderFlat } from './flat.mjs';
import { outputPalette } from './palette.mjs';
import {
  metadataId,
  readSnapshot,
  savedCompositions,
  saveComposition,
  removeComposition,
} from './compositions.mjs';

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

export async function exportArtwork(state, ext) {
  const stem = state.mode === 'flat' ? 'memphis-' + state.flatSeed : 'box-matrix-' + state.seed;
  const svg = svgBlob();
  download(ext === 'svg' ? svg : await png(svg, state), stem + '.' + ext);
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
  function renderGallery() {
    clearGallery();
    let items;
    try {
      items = savedCompositions(localStorage);
    } catch {
      status.textContent = 'Saved compositions are unavailable. You can still save an SVG.';
      return;
    }
    if (!items.length) {
      gallery.textContent = 'Your saved compositions will appear here.';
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
      const remove = document.createElement('button');
      remove.className = 'icon-btn';
      remove.innerHTML = icon('trash');
      remove.setAttribute('aria-label', 'Delete ' + item.name);
      remove.onclick = () => {
        if (!window.confirm('Delete “' + item.name + '” from this browser?')) return;
        try {
          removeComposition(localStorage, item.id);
          renderGallery();
          status.textContent = 'Composition deleted.';
        } catch {
          status.textContent = 'Could not delete this composition.';
        }
      };
      card.append(open, remove);
      gallery.append(card);
      thumbs.set(img, item);
      observer.observe(img);
    }
  }

  $('save-form').onsubmit = (e) => {
    e.preventDefault();
    try {
      const item = saveComposition(localStorage, name.value, getState());
      name.value = '';
      name.blur();
      renderGallery();
      status.textContent = 'Saved “' + item.name + '” in this browser.';
    } catch {
      status.textContent =
        'This browser could not save the composition. Save an SVG to keep an editable copy.';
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
    renderGallery();
  }
  dialog.onclose = () => {
    if (dialog.open) return;
    document.body.classList.remove('save-open');
    $('mobile-save').setAttribute('aria-expanded', 'false');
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
  return { close, update };
}
