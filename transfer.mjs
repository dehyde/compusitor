import { createProductPreview } from './product-preview.mjs';
import { details, productArtwork, templateURL } from './products.mjs';
import { snapshot } from './compositions.mjs';
import { downloadProduct, artworkPNG } from './save-panel.mjs';

const $ = (id) => document.getElementById(id);
const api = '/api/fourthwall';

export function createTransfer(getState, menus) {
  const preview = createProductPreview(getState);
  const panel = $('transfer'),
    form = $('fw-login'),
    message = $('transfer-status'),
    download = $('download-product'),
    upload = $('fw-upload'),
    designer = $('fw-designer'),
    create = $('send-draft'),
    renderButton = $('fw-preview');
  const hosted = !!document.querySelector('meta[name="compusitor-account"]');
  let session = {},
    busy = false,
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
    const response = await fetch(api, { cache: 'no-store' });
    if (!response.ok) throw Error();
    return response.json();
  }
  function updatePanel() {
    const d = details(getState().product);
    if (!d || !choices.length) return;
    const allowed = !!d.color && !!d.area;
    const connected = allowed && session.enabled;
    const direct = connected && !manual;
    $('fw-connect').hidden = !allowed || !session.canConnect || !!session.enabled;
    $('fw-session').hidden = !session.enabled;
    $('fw-store').textContent = session.store || 'Connected';
    $('fw-disconnect').hidden = !session.canConnect;
    $('fw-areas').hidden = (!connected && !manual) || choices.length < 2 || !!result?.uploaded;
    $('fw-legend').textContent = manual ? 'Artwork to transfer' : 'Include in this design';
    $('fw-areas').disabled = busy;
    $('fw-disconnect').disabled = busy;
    $('fw-connect-submit').disabled = busy;
    let note;
    if (!allowed)
      note =
        'Fourthwall has no available print area or variant for this template. You can still download the artwork.';
    else if (manual) {
      const where = d.item.desktopDesigner ? 'desktop designer' : 'designer';
      const why =
        choices[0].reason === 'Restore template bleed'
          ? 'Custom bleed prevents automatic placement.'
          : 'Place the artwork manually in Fourthwall’s ' + where + '.';
      const next = connected
        ? d.item.desktopDesigner
          ? 'Upload saves a library copy and downloads your artwork. Use Add image in the desktop designer.'
          : 'Upload saves your files to the shop library for placement in the designer.'
        : session.canConnect
          ? 'Connect to upload artwork to your media library, or download it below.'
          : 'Download the artwork and fit it to the template.';
      note =
        result?.uploaded || result?.editor
          ? d.item.desktopDesigner
            ? 'Use Add image in the desktop designer to place the PNG. Unzip multi-area downloads first.'
            : 'Choose the artwork from your shop library or import the PNG.'
          : why + ' ' + next;
    } else
      note = direct
        ? 'Preview uploads artwork to a Fourthwall design. Create saves a hidden product. Nothing is published.'
        : session.canConnect
          ? 'Connect your shop to preview the selected print areas or create a hidden product with the artwork applied.'
          : 'Open this template and upload the downloaded artwork in Fourthwall.';
    $('send-note').textContent = session.unavailable
      ? 'Shop connection unavailable. You can still download the artwork.'
      : note;
    const count = downloadAreas().length;
    const link = $('product-link');
    link.href = templateURL(d.item);
    link.textContent = count ? 'Open product & download' : 'Open product';
    link.style.pointerEvents = downloading ? 'none' : '';
    download.disabled = !count || downloading;
    $('download-title').textContent = count > 1 ? 'Download ZIP' : 'Download PNG';
    $('manual-heading').textContent = manual ? 'Download artwork' : 'Manual upload';
    $('fw-edit-size').hidden = !manual || !!d.dimensions;
    $('fw-edit-size').textContent = 'Set size & bleed for ' + choices[0].label;
    $('product-note').hidden = manual;
    $('fw-art-note').hidden = !manual;
    $('fw-art-note').textContent = choices[0].provisional
      ? 'Fourthwall doesn’t list this panel’s print size. Fit the artwork to its guides.'
      : 'Check size and bleed against the guides in Designer.';
    upload.hidden = !connected || !manual || !!result?.uploaded;
    upload.disabled = busy || !selected.size;
    designer.hidden = !connected || !manual || !!result?.editor;
    designer.disabled = busy;
    designer.textContent = result?.uploaded
      ? 'Retry designer without uploading'
      : 'Open designer without uploading';
    renderButton.hidden = !direct || !!result;
    create.hidden = !direct || !!result?.id || !!result?.uncertain;
    create.disabled = renderButton.disabled = busy || !selected.size;
    $('fw-editor').hidden = !result?.editor;
    if (result?.editor) $('fw-editor').href = result.editor;
    else $('fw-editor').removeAttribute('href');
    $('fw-view').hidden = !result?.images?.length;
    $('fw-products').hidden = !result?.id && !result?.uncertain;
    menus.position();
  }
  function render(d) {
    const state = getState();
    const key = d ? JSON.stringify([snapshot(state), state.otherAreas]) : '';
    const changed = version !== key;
    preview.render(d, changed);
    if (!changed) return;
    version = key;
    result = null;
    message.textContent = '';
    if (!d) {
      active = '';
      choices = [];
      return;
    }
    choices = designs().map(productArtwork);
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
    result = null;
    preview.render(details(getState().product), true);
    message.textContent = '';
    updatePanel();
  };
  async function checkConnection() {
    try {
      session = await readSession();
      updatePanel();
    } catch {
      session = { unavailable: true };
    }
  }
  if (hosted) checkConnection();
  function open() {
    clearForm();
    if (session.unavailable) checkConnection();
    $('manual-transfer').open =
      (!session.enabled && !session.canConnect) ||
      (manual && !session.enabled) ||
      !details(getState().product)?.area;
    updatePanel();
    if (!hosted) $('product-link').click();
  }
  async function connection(disconnect) {
    if (busy) return;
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
      session = await readSession();
      if (Boolean(session.enabled) === disconnect) {
        message.textContent = disconnect
          ? 'Could not confirm disconnection.'
          : 'Fourthwall verified your shop, but the session was lost. Allow cookies for this site and reconnect.';
        return;
      }
      clearForm();
      result = null;
      preview.render(details(getState().product), true);
      $('manual-transfer').open = disconnect && manual;
      message.textContent = disconnect ? 'Shop disconnected.' : '';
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
  download.onclick = prepareFiles;
  $('product-link').onclick = (e) => {
    if (downloading) return e.preventDefault();
    if (downloadAreas().length) prepareFiles();
  };
  function showImages() {
    if (!result?.images?.length) return;
    menus.close();
    preview.showImages(result.images);
  }
  $('fw-view').onclick = showImages;
  async function submit(action) {
    const creating = action === 'create',
      media = action === 'media',
      openOnly = action === 'designer';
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
    const embedded = details(state.product).item.desktopDesigner;
    const key = version;
    const areas = openOnly
      ? []
      : structuredClone(designs().filter((d) => selected.has(d.product.area)));
    busy = true;
    updatePanel();
    // Reserve a tab inside the click event. The editor URL only exists after
    // the upload. Keep a normal link in the app if the browser blocks it.
    const tab = creating || media || openOnly ? window.open('./fourthwall.html', '_blank') : null;
    if (tab) tab.opener = null;
    let sent = false;
    const report = (text) => {
      if (key === version) message.textContent = text;
    };
    try {
      const body = new FormData();
      body.set('selection', JSON.stringify(state.product));
      let size = 0;
      for (const design of areas) {
        const area = details(design.product).area;
        report('Preparing ' + area.name + '…');
        const file = await artworkPNG(design);
        size += file.size;
        if (size > 25 * 1024 * 1024)
          throw Error('Choose fewer print areas. The upload limit is 25 MB.');
        body.set(area.key, file, area.key + '.png');
      }
      if (version !== key) {
        tab?.close();
        return;
      }
      // The embedded Printful editor uses a local file picker. Give it the
      // exact same PNGs sent to the library, without re-rendering them.
      if (media && embedded) await downloadProduct(areas, report, body);
      report(
        openOnly
          ? 'Opening the designer…'
          : media
            ? 'Uploading artwork to your Fourthwall library…'
            : creating
              ? 'Creating your hidden product…'
              : 'Rendering in Fourthwall…',
      );
      sent = true;
      const response = await fetch(api + '?action=' + action, {
        method: 'POST',
        body,
      });
      const data = await response.json();
      if (!response.ok) {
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
      if (tab && !tab.closed) {
        if (data.editor) tab.location.replace(data.editor);
        else tab.close();
      }
      if (version !== key) return;
      if (openOnly) {
        result = { ...result, editor: data.editor };
        message.textContent = 'Designer ready. No files uploaded.';
        return;
      }
      result = data;
      if (media) {
        message.textContent =
          data.uploaded +
          (data.uploaded === 1 ? ' file' : ' files') +
          ' uploaded. ' +
          (data.editor
            ? 'Designer ready.'
            : 'Fourthwall could not start the designer. Your files are saved.');
        if (!data.editor) $('manual-transfer').open = true;
        return;
      }
      message.textContent = creating
        ? 'Hidden product created. Review the design before publishing.'
        : data.images.length
          ? 'Mockups ready.'
          : 'Design saved. Fourthwall returned no preview images.';
      if (!creating && menus.is(panel)) showImages();
    } catch (error) {
      tab?.close();
      if (version !== key) return;
      if (openOnly) $('manual-transfer').open = true;
      if (creating && sent) {
        result = { uncertain: true };
        message.textContent =
          'Creation could not be confirmed. Check your products before retrying.';
      } else message.textContent = error.message || 'Could not prepare the design.';
    } finally {
      busy = false;
      updatePanel();
    }
  }
  upload.onclick = () => submit('media');
  designer.onclick = () => submit('designer');
  create.onclick = () => submit('create');
  renderButton.onclick = () => submit('preview');
  return { open, render, clearForm };
}
