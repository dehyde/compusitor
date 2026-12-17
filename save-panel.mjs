import { details, productArtwork } from './products.mjs';
import { createGallery } from './gallery.mjs';
import { savePrint, site } from './account.mjs';
import { artboardSize } from './artboard.mjs';
import { tagPNG, pngArchive } from './png.mjs';
import { renderFlat } from './flat.mjs';
import { renderOrnament } from './ornament.mjs';
import { renderMatrix } from './matrix.mjs';
import { outputPalette } from './palette.mjs';
import { readSnapshot, printName } from './compositions.mjs';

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
async function png(blob, state, size = artboardSize(state)) {
  const { width, height, ppi } = size;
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
    return tagPNG(file, ppi);
  } finally {
    URL.revokeObjectURL(url);
  }
}

// All previews, downloads, gallery entries and the live canvas share a renderer.
export function rendererFor(design) {
  if (design.mode === 'ornament') return renderOrnament;
  return design.mode === 'cube' ? renderMatrix : renderFlat;
}

export function printSVG(design) {
  const { colors, base } = outputPalette(design);
  const render = rendererFor(design);
  return render({ ...design, ...base }, colors);
}
export async function downloadProduct(designs, progress) {
  const { item } = details(designs[0].product);
  const files = [],
    failed = [];
  const slug = item.slug.replace(/-+$/, '');
  for (const design of designs) {
    const { width, height, label, key, provisional } = productArtwork(design);
    const name =
      [slug, key, provisional ? 'artwork' : '', width + 'x' + height].filter(Boolean).join('-') +
      '.png';
    progress('Preparing ' + label + ' · ' + width + ' × ' + height + ' px');
    try {
      files.push({ name, blob: await artworkPNG(design) });
    } catch {
      failed.push(label);
    }
  }
  if (files.length === 1) download(files[0].blob, files[0].name);
  if (files.length > 1) download(await pngArchive(files), slug + '-print-areas.zip');
  const notes = [];
  if (files.length)
    notes.push(
      files.length === 1
        ? 'PNG prepared.'
        : files.length + ' PNGs prepared. Unzip them before uploading.',
    );
  if (failed.length)
    notes.push('Could not encode ' + failed.join(', ') + '. Try another device or export SVG.');
  progress(notes.join(' '));
}

export function artworkPNG(state) {
  const size = productArtwork(state);
  let svg = printSVG(state);
  // Render directly from the original viewBox at export resolution. Changing
  // trim here would reroll geometry and scale the bleed incorrectly.
  if (size.provisional)
    svg = svg.replace(
      /width="\d+" height="\d+"/,
      'width="' + size.width + '" height="' + size.height + '"',
    );
  return png(
    new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }),
    state,
    size,
  );
}
export async function exportArtwork(state, ext, filename) {
  const stem =
    state.mode !== 'cube'
      ? [state.mode === 'ornament' ? 'ornament' : 'memphis', state.flatSeed, state.product?.area]
          .filter((x) => x !== undefined && x !== '')
          .join('-')
      : 'box-matrix-' + state.seed;
  const svg = svgBlob();
  download(ext === 'svg' ? svg : await png(svg, state), (filename ?? stem) + '.' + ext);
}

export function createSavePanel({ getState, load, closeEditors, mobileLayout, announce }) {
  const dialog = $('save-dialog');
  const status = $('save-status');
  const name = $('save-name');
  const imageAction = $('save-image');
  let preview;
  let imageFile, canShare;
  const submit = $('save-submit');
  const hosted = !!document.querySelector('meta[name="compusitor-account"]');
  const gallery = createGallery({
    hosted,
    mobileLayout,
    printSVG,
    beforeOpen() {
      closeSave();
      closeEditors();
    },
    openComposition(settings) {
      load(settings);
      announce('Composition opened');
    },
  });
  if (!hosted)
    $('save-hint').textContent =
      'Continue to the private site with your composition to save it online.';
  let saving = false;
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
      gallery.saved(item);
      if (dialog.open) {
        name.value = '';
        name.blur();
        status.textContent = 'Saved “' + item.name + '” to your account.';
      } else announce('Saved “' + item.name + '” to your account.');
    } catch {
      const message = 'Save not confirmed. Check Gallery or retry.';
      if (dialog.open) status.textContent = message;
      else announce(message);
    } finally {
      saving = false;
      submit.disabled = false;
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
      imageFile = new File([blob], printName(state).toLowerCase().replaceAll(' ', '-') + '.png', { type: 'image/png' });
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
    if (!dialog.open) return;
    name.placeholder = printName(state);
    status.textContent = '';
    updatePreview(state);
  }
  function closeSave() {
    if (!dialog.open) return;
    dialog.close();
    clearSave();
  }
  function close() {
    closeSave();
    gallery.close();
  }
  function toggle() {
    if (dialog.open) return close();
    gallery.close();
    closeEditors();
    if (mobileLayout.matches) {
      dialog.show();
      document.body.classList.add('save-open');
      $('mobile-save').setAttribute('aria-expanded', 'true');
    } else dialog.showModal();
    dialog.querySelector('.dialog-body').scrollTop = 0;
    update();
  }
  function clearSave() {
    document.body.classList.remove('save-open');
    $('mobile-save').setAttribute('aria-expanded', 'false');
    name.value = '';
    clearPreview();
  }
  dialog.onclose = () => {
    if (!dialog.open && !gallery.isOpen()) clearSave();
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
