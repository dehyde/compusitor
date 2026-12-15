import { createProductPreview } from './product-preview.mjs';
import { details } from './products.mjs';
import { artboardSize } from './artboard.mjs';
import { snapshot } from './compositions.mjs';
import { downloadProduct, artworkPNG } from './save-panel.mjs';

const $ = (id) => document.getElementById(id);
const api = '/api/fourthwall';

export function transferArea(design) {
  const { area, dimensions } = details(design.product);
  const { width, height } = artboardSize(design);
  let reason = '';
  if (!area?.region || !dimensions) reason = 'Manual only';
  else {
    const extra = Math.round((dimensions.bleedMm * 2 * dimensions.ppi) / 25.4);
    if (width !== dimensions.width + extra || height !== dimensions.height + extra)
      reason = 'Restore template bleed';
  }
  return { key: design.product.area, label: area?.name ?? 'Print', reason };
}

export function createTransfer(getState, menus) {
  const preview = createProductPreview(getState);
  const panel = $('transfer'),
    form = $('fw-login'),
    message = $('transfer-status'),
    download = $('download-product'),
    create = $('send-draft'),
    renderButton = $('fw-preview');
  const hosted = !!document.querySelector('meta[name="compusitor-account"]');
  let session = {},
    busy = false,
    version = '',
    result = null,
    active = '',
    choices = [],
    selected = new Set();
  const designs = () => [snapshot(getState()), ...getState().otherAreas];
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
    const allowed = choices.some((c) => !c.reason);
    const direct = allowed && session.enabled;
    $('fw-connect').hidden = !allowed || !session.canConnect || !!session.enabled;
    $('fw-session').hidden = !session.enabled;
    $('fw-store').textContent = session.store || 'Connected';
    $('fw-disconnect').hidden = !session.canConnect;
    $('fw-areas').hidden = !direct || choices.length < 2;
    $('fw-areas').disabled = busy;
    $('fw-disconnect').disabled = busy;
    $('fw-connect-submit').disabled = busy;
    $('send-note').textContent = direct
      ? 'Preview uploads artwork to a Fourthwall design. Create saves a hidden product. Nothing is published.'
      : !allowed
        ? 'This layout needs a manual upload. Open the template and use the downloaded artwork.'
        : session.canConnect
          ? 'Connect your shop to preview the selected print areas or create a hidden product with the artwork applied.'
          : 'Open this template and upload the downloaded artwork in Fourthwall.';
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
      return;
    }
    const identity = JSON.stringify(state.product);
    choices = designs().map(transferArea);
    const eligible = choices.filter((c) => !c.reason);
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
        input.disabled = !!c.reason;
        input.checked = selected.has(c.key);
        el.append(input, c.label + (c.reason ? ' · ' + c.reason : ''));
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
  if (hosted)
    readSession()
      .then((s) => {
        session = s;
        updatePanel();
      })
      .catch(() => {});
  function open() {
    clearForm();
    $('manual-transfer').open =
      (!session.enabled && !session.canConnect) || !choices.some((c) => !c.reason);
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
      if (!response.ok) throw Error();
      session = await readSession();
      if (Boolean(session.enabled) === disconnect) throw Error();
      clearForm();
      result = null;
      preview.render(details(getState().product), true);
      message.textContent = disconnect ? 'Shop disconnected.' : '';
    } catch {
      message.textContent = disconnect
        ? 'Could not confirm disconnection.'
        : 'Could not connect. Check the API credentials and allow site cookies.';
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
    download.disabled = true;
    try {
      await downloadProduct(getState(), report);
    } catch {
      report('Could not prepare all files. Try exporting each area separately.');
    } finally {
      download.disabled = false;
    }
  }
  download.onclick = $('product-link').onclick = () => {
    prepareFiles();
  };
  function showImages() {
    if (!result?.images?.length) return;
    menus.close();
    preview.showImages(result.images);
  }
  $('fw-view').onclick = showImages;
  async function submit(creating) {
    if (busy || !session.enabled || !selected.size || result?.id || result?.uncertain) return;
    const state = getState();
    const key = version;
    const areas = structuredClone(designs().filter((d) => selected.has(d.product.area)));
    busy = true;
    updatePanel();
    // Reserve a tab inside the click event. The editor URL only exists after
    // the upload. Keep a normal link in the app if the browser blocks it.
    const tab = creating ? window.open('about:blank', '_blank') : null;
    if (tab) {
      tab.opener = null;
      tab.document.title = 'Compusitor · Fourthwall';
      tab.document.body.style.cssText =
        'font:16px system-ui;color:#283025;background:#f8f8f4;padding:7vw';
      tab.document.body.textContent = 'Preparing artwork for Fourthwall…';
    }
    let sent = false;
    const report = (text) => {
      if (key === version) message.textContent = text;
      if (tab && !tab.closed) tab.document.body.textContent = text;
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
      report(creating ? 'Creating your hidden product…' : 'Rendering in Fourthwall…');
      sent = true;
      const response = await fetch(api + '?action=' + (creating ? 'create' : 'preview'), {
        method: 'POST',
        body,
      });
      const data = await response.json();
      if (!response.ok) {
        sent = response.status >= 500;
        throw Error(data.error || 'Fourthwall could not finish the request.');
      }
      if (creating && !data.id) throw Error();
      if (tab && !tab.closed) {
        if (data.editor) tab.location.replace(data.editor);
        else tab.location.replace($('fw-products').href);
      }
      if (version !== key) return;
      result = data;
      message.textContent = creating
        ? 'Hidden product created. Review the design before publishing.'
        : data.images.length
          ? 'Mockups ready.'
          : 'Design saved. Fourthwall returned no preview images.';
      if (!creating && menus.is(panel)) showImages();
    } catch (error) {
      tab?.close();
      if (version !== key) return;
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
  create.onclick = () => submit(true);
  renderButton.onclick = () => submit(false);
  return { open, render, clearForm };
}
