import { createProductPreview } from './product-preview.mjs';
import { createPreviewQueue } from './preview-queue.mjs';
import { ratio } from './artboard.mjs';
import { details, productArtwork, templateURL } from './products.mjs';
import { snapshot } from './compositions.mjs';
import { downloadProduct, artworkPNG } from './save-panel.mjs';

const $ = (id) => document.getElementById(id);
const api = '/api/fourthwall';

export function createTransfer(getState, menus) {
  const preview = createProductPreview(getState, (opened) => updatePanel(opened));
  const queue = createPreviewQueue((key) => {
    if (preview.active && key === version && !busy && !result) submit('preview', true);
  });
  const recent = new Map();
  const panel = $('transfer'),
    form = $('fw-login'),
    message = $('transfer-status'),
    download = $('download-product'),
    local = $('fw-local'),
    upload = $('fw-upload'),
    library = $('fw-library'),
    place = $('fw-place'),
    designer = $('fw-designer'),
    create = $('send-draft'),
    renderButton = $('fw-preview');
  const hosted = !!document.querySelector('meta[name="compusitor-account"]');
  let session = {},
    connectionCheck = 0,
    busy = false,
    previewStatus = '',
    version = '',
    result = null,
    active = '',
    manual = false,
    downloading = false,
    choices = [],
    selected = new Set();
  const designs = () => [snapshot(getState()), ...(getState().otherAreas ?? [])];
  // Manual designs can be exported one area at a time. For the automatic
  // workflow the independent backup still contains every sized print area.
  const downloadAreas = () =>
    choices.filter((c) => (manual ? selected.has(c.key) : !c.provisional));
  const clearForm = () => {
    form.reset();
    $('fw-connect').open = false;
  };
  async function readSession() {
    let response = await fetch(api, { cache: 'no-store' });
    let data = await response.json();
    if (response.ok && data.temporary) {
      // Only the server can read and migrate a verified, unexpired cookie.
      response = await fetch(api + '?action=persist', { method: 'POST' });
      data = await response.json();
    }
    return response.ok ? data : { unavailable: true, canDisconnect: data.canDisconnect };
  }
  function updatePanel(immediate = false) {
    const d = details(getState().product);
    if (!d || !choices.length) return queue.cancel();
    const allowed = !!d.color && !!d.area;
    const connected = allowed && session.enabled;
    const direct = connected && !manual;
    const areas = choices
      .filter((c) => selected.has(c.key) && c.label !== 'Default')
      .map((c) => c.label);
    const canRender = direct && !result && selected.has(d.area.key);
    const needsSelection = direct && !result && !canRender;
    const connect = !manual && !connected && session.canConnect;
    const automatic = canRender && preview.active && !previewStatus && !busy && selected.size <= 20;
    let queued = '';
    if (automatic) queued = queue.schedule(version, selected.size, immediate);
    else queue.cancel();
    $('preview-toggle').title = preview.active
      ? 'Back to artwork'
      : canRender
        ? 'Automatically upload selected areas and save a Fourthwall design after edits'
        : 'Preview product';
    preview.controls(
      canRender && !busy && !automatic
        ? 'Retry render'
        : needsSelection
          ? 'Choose print areas'
          : connect
            ? 'Connect Fourthwall'
            : '',
      previewStatus ||
        queued ||
        (canRender
          ? ['Preparing Fourthwall preview', areas.join(' + ')].filter(Boolean).join(' · ')
          : connect
            ? 'Get official mockups'
            : ''),
      busy,
    );
    $('fw-connect').hidden = !allowed || !session.canConnect || !!session.enabled;
    $('fw-session').hidden = !session.enabled && !session.canDisconnect;
    $('fw-store').hidden = !session.enabled;
    $('fw-store').textContent = session.store || 'Connected';
    $('fw-disconnect').hidden = !session.canConnect && !session.canDisconnect;
    $('fw-areas').hidden = (!connected && !manual) || choices.length < 2 || !!result?.uploaded;
    $('fw-legend').textContent = manual ? 'Artwork to transfer' : 'Include in this design';
    $('fw-areas').disabled = busy;
    $('fw-disconnect').disabled = busy;
    $('fw-connect-submit').disabled = busy;
    const desktop = manual && d.item.desktopDesigner;
    const selectedFiles = downloadAreas();
    const count = selectedFiles.length;
    const sized = manual && count > 0 && selectedFiles.every((area) => area.templateSized);
    const restore = choices[0].reason === 'Restore template bleed';
    const alternatives = $('fw-alternatives');
    alternatives.hidden = !manual || restore;
    alternatives.disabled = $('fw-restore').disabled = busy;
    $('fw-restore').hidden = !restore;
    $('fw-mode').textContent = !d.color
      ? 'Unavailable'
      : !d.area
        ? 'Limited · Artwork only'
        : manual
          ? desktop
            ? 'Manual placement on desktop'
            : 'Manual placement'
          : 'Automatic placement';
    let note;
    if (!d.color) note = 'Fourthwall has no available color and size combination for this product.';
    else if (!d.area)
      note =
        'Fourthwall lists no usable print areas for this product. Download your artwork and check the template in Fourthwall.';
    else if (sized) {
      const match =
        count === 1
          ? 'Your PNG matches Fourthwall’s listed ' +
            ratio(selectedFiles[0].width, selectedFiles[0].height) +
            ' print ratio. '
          : 'Each PNG matches its print area. ';
      note =
        match +
        (desktop
          ? 'Download the artwork and use Add image in the desktop designer.'
          : connected
            ? 'Save to your library, then place the artwork in the designer without stretching.'
            : 'Download the artwork and place it in the designer without stretching.');
    } else if (desktop)
      note =
        'Download the artwork, then choose Add image in the blank designer. Fourthwall can’t place files from your library on this template.';
    else if (manual) {
      const why = restore ? 'Custom bleed prevents automatic placement. ' : '';
      note =
        why +
        (connected
          ? 'Save the artwork to your library, then add it to the blank designer yourself.'
          : 'Download the artwork and add it in the Fourthwall designer.');
    } else
      note = direct
        ? 'Open with artwork starts an editable design. Create also saves a hidden product. Nothing is published.'
        : session.canConnect
          ? 'Connect your shop to open a design with the artwork applied.'
          : 'Open this template and upload the downloaded artwork in Fourthwall.';
    $('send-note').textContent = session.unavailable
      ? 'Shop connection unavailable. You can still download the artwork.'
      : note;
    const link = $('product-link');
    link.href = templateURL(d.item);
    link.textContent = count && (!desktop || !hosted) ? 'Open product & download' : 'Open product';
    link.style.pointerEvents = downloading ? 'none' : '';
    local.hidden = !desktop;
    download.hidden = !!desktop;
    download.disabled = local.disabled = !count || downloading || busy;
    $('download-title').textContent = local.querySelector('span').textContent =
      count > 1 ? 'Download ZIP' : 'Download PNG';
    $('manual-heading').textContent = desktop ? 'More options' : 'Download artwork';
    $('fw-edit-size').hidden = !manual || !!d.dimensions;
    $('fw-edit-size').textContent = 'Set size & bleed for ' + choices[0].label;
    $('product-note').hidden = manual;
    $('fw-art-note').hidden = !manual;
    $('fw-art-note').textContent = choices[0].provisional
      ? 'Fourthwall doesn’t list this panel’s print size. Fit the artwork to its guides.'
      : 'Check size and bleed against the guides in Designer.';
    const canUpload = connected && manual && !result?.uploaded;
    upload.hidden = !canUpload || desktop;
    library.hidden = !canUpload || !desktop;
    upload.disabled = library.disabled = busy || !selected.size;
    designer.hidden = !connected || !manual || !!result?.editor;
    designer.disabled = busy;
    place.hidden = renderButton.hidden = !direct || !!result;
    create.hidden = !direct || !!result?.id || !!result?.uncertain;
    place.disabled = create.disabled = renderButton.disabled = busy || !selected.size;
    const editor = $('fw-editor');
    editor.hidden = !result?.editor;
    editor.querySelector('span').textContent = manual ? 'Reopen designer' : 'Open with artwork';
    if (result?.editor) editor.href = result.editor;
    else editor.removeAttribute('href');
    $('fw-view').hidden = !result?.images?.length;
    $('fw-products').hidden = !result?.id && !result?.uncertain;
    menus.position();
  }
  function render(d) {
    const state = getState();
    if (!d) {
      queue.cancel();
      preview.render(null, !!version);
      version = '';
      result = null;
      active = '';
      choices = [];
      return;
    }
    const all = designs();
    choices = all.map(productArtwork);
    manual = !!choices[0].reason;
    const identity = JSON.stringify([state.product, manual]);
    const eligible = choices.filter((c) => manual || !c.reason);
    if (active !== identity) {
      active = identity;
      // Never silently send every alternate placement (or switch sides).
      selected = new Set(eligible.filter((c) => c.key === state.product.area).map((c) => c.key));
    } else {
      selected = new Set(eligible.filter((c) => selected.has(c.key)).map((c) => c.key));
      if (choices.length === 1 && eligible.length === 1) selected.add(eligible[0].key);
    }
    // Pinning a control or editing a different, excluded side does not
    // change the printed files. Never save another sketch for those events.
    const key = JSON.stringify([
      state.product,
      [...selected],
      all
        .filter(
          (area) => selected.has(area.product.area) || area.product.area === state.product.area,
        )
        .map(({ pins, ...design }) => design),
    ]);
    if (version === key) return;
    version = key;
    result = session.enabled ? (recent.get(key) ?? null) : null;
    previewStatus = '';
    message.textContent = '';
    preview.render(d, true);
    if (result) showImages(false);
    $('fw-choices').replaceChildren(
      ...choices.map((c) => {
        const el = document.createElement('label'),
          input = document.createElement('input');
        input.type = 'checkbox';
        input.value = c.key;
        input.disabled = !manual && !!c.reason;
        input.checked = selected.has(c.key);
        el.append(input, c.label + (input.disabled ? ' · ' + c.reason : ''));
        el.title = c.width + ' × ' + c.height + ' px' + (c.provisional ? ' artwork' : '');
        return el;
      }),
    );
    updatePanel();
  }
  $('fw-choices').onchange = (e) => {
    const { checked, value } = e.target;
    if (checked) selected.add(value);
    else selected.delete(value);
    render(details(getState().product));
  };
  async function checkConnection() {
    const check = ++connectionCheck;
    const next = await readSession().catch(() => ({ unavailable: true }));
    if (check !== connectionCheck) return;
    if (session.enabled && (!next.enabled || next.store !== session.store)) {
      recent.clear();
      result = null;
      preview.render(details(getState().product), true);
    }
    session = next;
    updatePanel();
  }
  if (hosted) checkConnection();
  function open() {
    clearForm();
    if (hosted && !busy) checkConnection();
    const d = details(getState().product);
    $('manual-transfer').open =
      !d?.area ||
      (!session.enabled && (!session.canConnect || (manual && !d.item.desktopDesigner)));
    updatePanel();
    if (!hosted) $('product-link').click();
  }
  async function connection(disconnect) {
    if (busy) return;
    connectionCheck++;
    busy = true;
    updatePanel();
    message.textContent = disconnect ? 'Disconnecting…' : 'Checking shop access…';
    try {
      const request = disconnect
        ? { method: 'POST' }
        : {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              username: $('fw-username').value.trim(),
              password: $('fw-password').value,
            }),
          };
      form.reset();
      const response = await fetch(
        api + '?action=' + (disconnect ? 'disconnect' : 'connect'),
        request,
      );
      if (!response.ok) {
        const data = await response.json().catch(() => null);
        message.textContent = data?.error || 'Reopen the signed-in site and try again.';
        return;
      }
      const data = await response.json();
      if (data.enabled !== !disconnect) throw Error();
      session = { ...data, canConnect: true };
      recent.clear();
      clearForm();
      result = null;
      previewStatus = '';
      preview.render(details(getState().product), true);
      $('manual-transfer').open = disconnect && manual;
      message.textContent = disconnect
        ? 'Shop disconnected on all devices.'
        : 'Shop connected to your account.';
    } catch {
      message.textContent = disconnect
        ? 'Could not confirm disconnection.'
        : 'Could not reach Compusitor to confirm the connection. Check your network and reload.';
    } finally {
      busy = false;
      updatePanel();
    }
  }
  form.onsubmit = (e) => {
    e.preventDefault();
    connection(false);
  };
  $('fw-disconnect').onclick = () => connection(true);
  async function prepareFiles() {
    if (download.disabled) return;
    const key = version;
    const report = (text) => {
      if (key === version) message.textContent = text;
    };
    downloading = true;
    updatePanel();
    try {
      const keys = new Set(downloadAreas().map((c) => c.key));
      await downloadProduct(
        structuredClone(designs().filter((d) => keys.has(d.product.area))),
        report,
      );
    } catch {
      report('Could not prepare all files. Try exporting each area separately.');
    } finally {
      downloading = false;
      updatePanel();
    }
  }
  local.onclick = download.onclick = prepareFiles;
  $('product-link').onclick = (e) => {
    if (downloading) return e.preventDefault();
    if ((!download.hidden || !hosted) && downloadAreas().length) prepareFiles();
  };
  function showImages(open = true) {
    if (!result?.images?.length) return;
    if (open && menus.is(panel)) menus.close();
    if (!preview.showImages(result.images, open)) {
      previewStatus =
        'Fourthwall returned no images for this color and size. Check the design in Send.';
      message.textContent = previewStatus;
    }
  }
  $('fw-view').onclick = () => showImages();
  $('preview-render').onclick = () => {
    if (busy) return;
    if (!session.enabled || !selected.has(getState().product.area)) {
      $('send').click();
      if (!session.enabled) $('fw-connect').open = true;
      return;
    }
    submit('preview');
  };
  async function submit(action, automatic = false) {
    const creating = action === 'create',
      media = action === 'media',
      openOnly = action === 'designer',
      withArtwork = action === 'place';
    if ((media || openOnly) !== manual || (result?.uploaded && !openOnly)) return;
    if (
      busy ||
      !session.enabled ||
      (!openOnly && !selected.size) ||
      result?.id ||
      result?.uncertain
    )
      return;
    const state = getState();
    const key = version;
    if (action === 'preview') previewStatus = '';
    const areas = openOnly
      ? []
      : structuredClone(designs().filter((d) => selected.has(d.product.area)));
    busy = true;
    updatePanel();
    // Reserve a tab inside the click event. The editor URL only exists after
    // the upload. Keep a normal link in the app if the browser blocks it.
    const tab =
      creating || withArtwork || openOnly
        ? window.open('./fourthwall.html' + (openOnly ? '#blank' : ''), '_blank')
        : null;
    if (tab) tab.opener = null;
    let sent = false;
    const report = (text) => {
      if (key !== version) return;
      message.textContent = text;
      if (action === 'preview') {
        previewStatus = text;
        updatePanel();
      }
    };
    try {
      const body = new FormData();
      body.set('selection', JSON.stringify(state.product));
      let size = 0;
      for (const design of areas) {
        const area = details(design.product).area;
        report('Preparing ' + area.name + '…');
        const file = await artworkPNG(design);
        if (automatic && (key !== version || !preview.active)) {
          if (key === version) previewStatus = '';
          return;
        }
        size += file.size;
        if (size > 25 * 1024 * 1024)
          throw Error('Choose fewer print areas. The upload limit is 25 MB.');
        body.set(area.key, file, area.key + '.png');
      }
      if (version !== key) {
        tab?.close();
        return;
      }
      report(
        openOnly
          ? 'Opening the blank designer…'
          : media
            ? 'Uploading artwork to your Fourthwall library…'
            : creating
              ? 'Creating your hidden product…'
              : automatic
                ? 'Saving design and rendering in Fourthwall…'
                : 'Rendering in Fourthwall…',
      );
      sent = true;
      if (action === 'preview' || withArtwork || creating) queue.record(areas.length);
      // Both preview and Open with artwork create a region-backed design.
      // Only the explicit Create action is allowed to make a shop product.
      const response = await fetch(api + '?action=' + (withArtwork ? 'preview' : action), {
        method: 'POST',
        body,
      });
      const data = await response.json();
      if (!response.ok) {
        if (response.status === 429) queue.pause();
        sent = response.status >= 500;
        if (response.status === 403) await checkConnection();
        throw Error(data.error || 'Fourthwall could not finish the request.');
      }
      if (
        (creating && !data.id) ||
        (media && data.uploaded !== areas.length) ||
        (openOnly && !data.editor)
      )
        throw Error('Fourthwall did not confirm the transfer.');
      const editor = openOnly || (!media && data.placed) ? data.editor : undefined;
      if (tab && !tab.closed) {
        if (editor && version === key) tab.location.replace(editor);
        else tab.close();
      }
      if (version !== key) return;
      if (openOnly) {
        result = { ...result, editor };
        message.textContent = 'Blank designer ready. Add the artwork there.';
        return;
      }
      if (media) {
        result = { ...result, uploaded: data.uploaded };
        message.textContent =
          data.uploaded +
          (data.uploaded === 1 ? ' file saved' : ' files saved') +
          ' to your library. Placement is still manual.';
        return;
      }
      result = { ...data, editor };
      if (!data.placed) {
        // Retain a confirmed product ID to prevent duplicate listings, but
        // leave the preview controls available after an empty sketch.
        if (!creating) result = null;
        message.textContent = creating
          ? 'Hidden product created. Fourthwall did not confirm artwork placement. Check your products.'
          : 'Fourthwall did not confirm artwork placement. No designer opened. Check your library or download the artwork.';
        if (action === 'preview')
          previewStatus =
            'Fourthwall could not confirm placement. Check your library before retrying.';
        $('manual-transfer').open = true;
        return;
      }
      if (creating)
        message.textContent = editor
          ? 'Hidden product created. Review the design before publishing.'
          : 'Hidden product created. Open it from your products to review the design.';
      else
        message.textContent = !editor
          ? 'Artwork applied. Fourthwall did not provide a designer link.'
          : data.images.length
            ? 'Mockups ready.'
            : 'Design ready.';
      previewStatus = data.images.length
        ? ''
        : 'Design saved without mockup images. Open it in Send.';
      showImages(!automatic && action === 'preview' && menus.is(panel));
      if (!creating && data.images.length && !previewStatus) {
        recent.set(key, result);
        if (recent.size > 6) recent.delete(recent.keys().next().value);
      }
    } catch (error) {
      tab?.close();
      if (version !== key) return;
      if (openOnly) $('manual-transfer').open = true;
      if (creating && sent) {
        result = { uncertain: true };
        message.textContent =
          'Creation could not be confirmed. Check your products before retrying.';
      } else report(error.message || 'Could not prepare the design.');
    } finally {
      busy = false;
      updatePanel();
    }
  }
  place.onclick = () => submit('place');
  library.onclick = upload.onclick = () => submit('media');
  designer.onclick = () => submit('designer');
  create.onclick = () => submit('create');
  renderButton.onclick = () => submit('preview');
  return { open, render, clearForm };
}
