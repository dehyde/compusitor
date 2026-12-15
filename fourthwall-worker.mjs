import { details, selectionFor } from './products.mjs';
import {
  clearSession,
  connect,
  sessionAvailable,
  shopSession,
  storeSlug,
} from './fourthwall-session.mjs';
const endpoint = 'https://api.fourthwall.com/open-api/v1.0/';
const maxBytes = 25 * 1024 * 1024;
const json = (body, status = 200, headers = {}) =>
  Response.json(body, { status, headers: { 'Cache-Control': 'private, no-store', ...headers } });

const validId = (s) => typeof s === 'string' && /^[a-zA-Z0-9_-]{1,150}$/.test(s);
function checkedFiles(selection, entries) {
  const selected = details(selection);
  if (!selected?.color || !entries.length || entries.length > selected.item.areas.length)
    throw Error();
  const seen = new Set();
  let total = 0;
  return entries.map(([area, file]) => {
    const choice = { ...selection, area };
    const valid = selectionFor(selected.item, choice);
    const d = details(choice);
    const region = d.area?.region;
    if (
      !region ||
      !d.dimensions ||
      seen.has(region) ||
      Object.keys(valid).some((k) => valid[k] !== choice[k]) ||
      !(file instanceof Blob) ||
      file.type !== 'image/png' ||
      file.size < 45
    )
      throw Error();
    seen.add(region);
    total += file.size;
    if (total > maxBytes) throw Error();
    const { ppi, bleedMm } = d.dimensions;
    const extra = Math.round((2 * bleedMm * ppi) / 25.4);
    return { region, file, width: d.dimensions.width + extra, height: d.dimensions.height + extra };
  });
}

async function readFiles(request) {
  const type = request.headers.get('content-type')?.split(';')[0];
  let selection, entries;
  if (type === 'image/png') {
    selection = JSON.parse(decodeURIComponent(request.headers.get('x-composition')));
    entries = [[selection.area, await request.blob()]];
  } else {
    const form = await request.formData();
    selection = JSON.parse(form.get('selection'));
    form.delete('selection');
    entries = [...form.entries()];
  }
  const files = checkedFiles(selection, entries);
  // Validate every area before spending even one media upload.
  for (const { file, width, height } of files) {
    const header = new DataView(await file.slice(0, 24).arrayBuffer());
    if (
      header.getUint32(0) !== 0x89504e47 ||
      header.getUint32(4) !== 0x0d0a1a0a ||
      header.getUint32(12) !== 0x49484452 ||
      header.getUint32(16) !== width ||
      header.getUint32(20) !== height
    )
      throw Error();
  }
  return { selection, files };
}

function images(result) {
  if (!Array.isArray(result.images)) return [];
  return result.images.flatMap((image) => {
    try {
      const { url, region, style } = image;
      if (
        (region != null && typeof region !== 'string') ||
        (style != null && typeof style !== 'string')
      )
        return [];
      const u = new URL(url);
      if (
        u.protocol !== 'https:' ||
        u.username ||
        u.password ||
        !/(^|\.)fourthwall\.(com|dev)$/.test(u.hostname)
      )
        return [];
      return [{ url: u.href, region, style }];
    } catch {
      return [];
    }
  });
}

export async function fourthwallRequest(request, env, fetcher = fetch) {
  const url = new URL(request.url);
  const user = request.headers.get('oai-authenticated-user-id');
  const session = await shopSession(request, env);
  if (request.method === 'GET') {
    const data = { enabled: !!session };
    if (user && sessionAvailable(env) && !session?.fixed) data.canConnect = true;
    if (session?.store) data.store = session.store;
    return json(data);
  }
  if (!user || request.method !== 'POST' || request.headers.get('origin') !== url.origin)
    return json({ error: 'Unavailable' }, 403);
  const action = url.searchParams.get('action') || 'create';
  const length = Number(request.headers.get('content-length'));
  if (action === 'disconnect')
    return json({ enabled: false }, 200, { 'Set-Cookie': clearSession() });
  if (
    action === 'connect' &&
    sessionAvailable(env) &&
    !session?.fixed &&
    request.headers.get('content-type') === 'application/json' &&
    length <= 4096
  ) {
    try {
      const cookie = await connect(request, env, fetcher);
      return json({ enabled: true }, 200, { 'Set-Cookie': cookie });
    } catch {
      return json(
        { error: 'Could not connect. Check your Fourthwall API username and password.' },
        400,
      );
    }
  }
  if (!session || !['preview', 'create'].includes(action))
    return json({ error: 'Connect your Fourthwall shop first.' }, 403);
  if (
    !['image/png', 'multipart/form-data'].includes(
      request.headers.get('content-type')?.split(';')[0],
    )
  )
    return json({ error: 'Expected print PNGs.' }, 415);
  if (length > maxBytes + 16384)
    return json({ error: 'Choose fewer print areas. The upload limit is 25 MB.' }, 413);
  let inputs;
  try {
    inputs = await readFiles(request);
  } catch {
    return json({ error: 'Check the print areas, size and template bleed.' }, 400);
  }
  const { selection, files } = inputs;
  const { item } = details(selection);
  let creating = false;
  async function post(path, body) {
    const response = await fetcher(endpoint + path, {
      method: 'POST',
      redirect: 'error',
      headers: { Authorization: session.authorization, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!response.ok) throw Object.assign(Error(), { status: response.status });
    return response.json();
  }
  try {
    const regions = [];
    for (const { region, file, width, height } of files) {
      const size = file.size;
      const { uploadUrl, fileUrl } = await post('media/upload-url', {
        fileName: 'compusitor-' + region + '.png',
        contentType: 'image/png',
        size,
      });
      if (
        new URL(uploadUrl).origin !== 'https://storage.googleapis.com' ||
        new URL(fileUrl).protocol !== 'https:'
      )
        throw Error();
      const upload = await fetcher(uploadUrl, {
        method: 'PUT',
        redirect: 'error',
        headers: { 'Content-Type': 'image/png', 'x-goog-content-length-range': '0,' + size },
        body: await file.arrayBuffer(),
      });
      if (!upload.ok) throw Error();
      const image = await post('media/images', { fileUrl, width, height });
      if (!validId(image.id)) throw Error();
      regions.push({ region, imageId: image.id, placementStrategy: 'FULL_REGION' });
    }
    const design = {
      productTemplateId: item.id,
      regions,
      colors: [selection.color],
      sizes: [selection.size],
    };
    creating = action === 'create';
    const result = creating
      ? await post('products', {
          ...design,
          type: 'design',
          name: 'Compusitor · ' + item.name,
          publishOnCreate: false,
        })
      : await post('customizations', design);
    if (creating ? !validId(result.productId) : !validId(result.customizationId)) throw Error();
    const store = storeSlug(session.store);
    let editor;
    if (store && validId(result.customizationId)) {
      const link = new URL(
        'https://admin.fourthwall.com/store/' +
          store +
          '/admin/v3/designer/' +
          result.customizationId,
      );
      link.searchParams.set('recommendProductionMethod', 'false');
      link.searchParams.set('selectedColors', selection.color);
      editor = link.href;
    }
    return json(
      { id: creating ? result.productId : undefined, editor, images: images(result) },
      201,
    );
  } catch (error) {
    if (error.status === 429)
      return json(
        { error: 'Fourthwall is rate limiting requests. Wait a minute and try again.' },
        429,
      );
    if (error.status === 401 || error.status === 403)
      return json({ error: 'Fourthwall denied access. Check the connected shop.' }, 403);
    if (error.status === 400)
      return json(
        {
          error:
            'Fourthwall rejected these placements. Try one print area or use the manual download.',
        },
        400,
      );
    return json(
      {
        error: creating
          ? 'The product may have been created. Check your dashboard before retrying.'
          : 'Fourthwall could not prepare this design. Try fewer areas or use the manual download.',
      },
      502,
    );
  }
}
