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
function checkedFiles(selection, entries, action) {
  const selected = details(selection);
  if (!selected?.color || !selected.area || entries.length > selected.item.areas.length)
    throw Error();
  if (Object.entries(selectionFor(selected.item, selection)).some(([k, v]) => selection[k] !== v))
    throw Error();
  if (action === 'designer') {
    if (entries.length) throw Error();
    return [];
  }
  if (!entries.length) throw Error();
  const mediaOnly = action === 'media';
  const seen = new Set();
  let total = 0;
  return entries.map(([area, file]) => {
    const choice = { ...selection, area };
    const valid = selectionFor(selected.item, choice);
    const d = details(choice);
    // A shop media upload stores an independent source image. It cannot be
    // substituted for a template placement in either of the automatic actions.
    const region = mediaOnly ? d.area?.key : d.area?.region;
    if (
      !region ||
      (!mediaOnly && !d.dimensions) ||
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
    if (mediaOnly) return { region, file };
    const { ppi, bleedMm } = d.dimensions;
    const extra = Math.round((2 * bleedMm * ppi) / 25.4);
    return { region, file, width: d.dimensions.width + extra, height: d.dimensions.height + extra };
  });
}

async function readFiles(request, action) {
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
  const files = checkedFiles(selection, entries, action);
  // Validate every area before spending even one media upload.
  for (const image of files) {
    const { file } = image;
    const header = new DataView(await file.slice(0, 24).arrayBuffer());
    const width = header.getUint32(16),
      height = header.getUint32(20);
    if (
      header.getUint32(0) !== 0x89504e47 ||
      header.getUint32(4) !== 0x0d0a1a0a ||
      header.getUint32(12) !== 0x49484452 ||
      !width ||
      !height ||
      Math.max(width, height) > 16384 ||
      (action !== 'media' && (width !== image.width || height !== image.height))
    )
      throw Error();
    image.width = width;
    image.height = height;
  }
  return { selection, files };
}

// Fourthwall's shop API identifies the storefront. The dashboard can use a
// different slug. Resolve verified exceptions when opening the designer so
// existing encrypted sessions work without changing the shop used for uploads.
function dashboardSlug(domain, overrides) {
  const store = storeSlug(domain);
  if (!store || !overrides) return store;
  try {
    const map = JSON.parse(overrides);
    const alias = map && Object.hasOwn(map, store) ? map[store] : undefined;
    return typeof alias === 'string' && /^[a-z0-9-]+$/i.test(alias) ? alias : store;
  } catch {
    return store;
  }
}

function designerLink(store, path, color) {
  const link = new URL('https://admin.fourthwall.com/store/' + store + '/admin/' + path);
  link.searchParams.set('recommendProductionMethod', 'false');
  link.searchParams.set('selectedColors', color);
  return link.href;
}

function imageURL(url) {
  if (typeof url !== 'string') return null;
  let u;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  return u.protocol === 'https:' &&
    !u.username &&
    !u.password &&
    /(^|\.)fourthwall\.(com|dev)$/.test(u.hostname)
    ? u.href
    : null;
}

// Public template photography only. No account credentials, artwork, or
// shop writes. Keep the photo indexes intact even if one URL is unusable.
async function photos(params, fetcher) {
  const selected = details({ id: params.get('id'), color: params.get('color') });
  if (!selected?.color) return json({ photos: [] }, 400);
  const { item, color } = selected;
  try {
    const res = await fetcher(endpoint + 'product-templates/' + item.id, { method: 'GET' });
    if (!res.ok) throw Error();
    const template = await res.json();
    if (template.productId !== item.id) throw Error();
    const variant = template.colorVariants.find((v) => v.color.name === color.name);
    return json({ photos: variant.photos.slice(0, 6).map((p) => imageURL(p?.url)) }, 200, {
      'Cache-Control': 'private, max-age=900',
    });
  } catch {
    return json({ photos: [] }, 502);
  }
}

function images(result) {
  if (!Array.isArray(result.images)) return [];
  return result.images.flatMap((image) => {
    try {
      const { url, region, style, color, size } = image;
      if (
        (region != null && typeof region !== 'string') ||
        (style != null && typeof style !== 'string')
      )
        return [];
      const href = imageURL(url);
      if (!href) return [];
      return [
        {
          url: href,
          region,
          style,
          color: typeof color === 'string' ? color : undefined,
          size: typeof size === 'string' ? size : undefined,
        },
      ];
    } catch {
      return [];
    }
  });
}

export async function fourthwallRequest(request, env, send = fetch) {
  // Workers reject redirect: 'error' before sending a request. Inspect each
  // response's .ok instead, so neither credentials nor artwork follow a 3xx.
  const fetcher = (url, init) => send(url, { ...init, redirect: 'manual' });
  const url = new URL(request.url);
  const user = request.headers.get('oai-authenticated-user-id');
  if (request.method === 'GET' && url.searchParams.get('action') === 'photos')
    return photos(url.searchParams, fetcher);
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
      const { cookie, error, status } = await connect(request, env, fetcher);
      if (error) return json({ error }, status);
      return json({ enabled: true }, 200, { 'Set-Cookie': cookie });
    } catch {
      return json({ error: 'Compusitor could not start a secure session. Try again later.' }, 503);
    }
  }
  if (!session || !['preview', 'create', 'media', 'designer'].includes(action))
    return json({ error: 'Connect your Fourthwall shop first.' }, 403);
  if (
    !['image/png', 'multipart/form-data'].includes(
      request.headers.get('content-type')?.split(';')[0],
    )
  )
    return json({ error: 'Expected print PNGs.' }, 415);
  if (length > maxBytes + 16384)
    return json({ error: 'Choose fewer print areas. The upload limit is 25 MB.' }, 413);
  const mediaOnly = action === 'media' || action === 'designer';
  let inputs;
  try {
    inputs = await readFiles(request, action);
  } catch {
    return json({ error: 'Check the print areas, size and template bleed.' }, 400);
  }
  const { selection, files } = inputs;
  const { item } = details(selection);
  let creating = false;
  let uploaded = 0;
  async function post(path, body) {
    const response = await fetcher(endpoint + path, {
      method: 'POST',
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
        headers: { 'Content-Type': 'image/png', 'x-goog-content-length-range': '0,' + size },
        body: await file.arrayBuffer(),
      });
      if (!upload.ok) throw Error();
      const image = await post('media/images', { fileUrl, width, height });
      if (!validId(image.id)) throw Error();
      uploaded++;
      if (!mediaOnly) regions.push({ region, imageId: image.id, placementStrategy: 'FULL_REGION' });
    }
    const store = dashboardSlug(session.store, env.FOURTHWALL_DASHBOARD_SLUGS);
    // Saving a file to the library doesn't place it. Never create a second,
    // empty customization as a side effect of a successful upload.
    if (action === 'media') return json({ uploaded }, 201);
    if (action === 'designer') {
      let editor;
      if (store && item.desktopDesigner) {
        const draft = await post('customizations', {
          productTemplateId: item.id,
          colors: [selection.color],
          sizes: [selection.size],
        });
        if (validId(draft.customizationId)) {
          editor = designerLink(
            store,
            'embedded/designer/' + draft.customizationId + '/design',
            selection.color,
          );
        }
      } else if (store) {
        // V3 can open a template for manual editing even when the API
        // cannot render any of its regions.
        editor = designerLink(
          store,
          'v3/designer/create-customization/' + item.id,
          selection.color,
        );
      }
      if (!editor) throw Error();
      return json({ editor }, 201);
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
    // A customization ID alone can refer to an empty sketch. A preview
    // returns a pipeline ID, while the product endpoint returns mockups.
    const rendered = images(result);
    const placed = rendered.length > 0 || validId(result.pipelineId);
    const editor =
      placed && store && validId(result.customizationId)
        ? designerLink(store, 'v3/designer/' + result.customizationId, selection.color)
        : undefined;
    return json(
      { id: creating ? result.productId : undefined, editor, images: rendered, placed },
      201,
    );
  } catch (error) {
    if (mediaOnly && uploaded)
      return json(
        {
          error:
            uploaded +
            ' file(s) saved before the upload stopped. Check your Fourthwall library before retrying.',
        },
        502,
      );
    if (error.status === 429)
      return json(
        { error: 'Fourthwall is rate limiting requests. Wait a minute and try again.' },
        429,
      );
    if (error.status === 401 || error.status === 403)
      return json({ error: 'Fourthwall denied access. Check the connected shop.' }, 403);
    if (action === 'designer')
      return json(
        {
          error:
            'Fourthwall could not start the blank designer. Open the product and choose Design now.',
        },
        502,
      );
    if (mediaOnly)
      return json(
        {
          error:
            'Could not confirm the upload. Check your Fourthwall library or download the artwork.',
        },
        502,
      );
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
