// Optional single-shop integration. Called only after the Sites account and
// origin checks. Never expose the shop credentials in the web application.
import { details, selectionFor } from './products.mjs';
const endpoint = 'https://api.fourthwall.com/open-api/v1.0/';
const maxBytes = 25 * 1024 * 1024;
const json = (body, status = 200) =>
  Response.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } });

export async function fourthwallRequest(request, env, fetcher = fetch) {
  const user = request.headers.get('oai-authenticated-user-id');
  const enabled = Boolean(
    user &&
      user === env.FOURTHWALL_OWNER_ID &&
      env.FOURTHWALL_API_USERNAME &&
      env.FOURTHWALL_API_PASSWORD,
  );
  if (request.method === 'GET') return json({ enabled });
  if (
    !enabled ||
    request.method !== 'POST' ||
    request.headers.get('origin') !== new URL(request.url).origin
  )
    return json({ error: 'Unavailable' }, 403);
  if (request.headers.get('content-type') !== 'image/png')
    return json({ error: 'Use a PNG.' }, 415);
  if (Number(request.headers.get('content-length')) > maxBytes)
    return json({ error: 'Too large.' }, 413);
  let selection, region, bytes, width, height, item;
  try {
    selection = JSON.parse(decodeURIComponent(request.headers.get('x-composition')));
    const d = details(selection);
    item = d.item;
    const valid = selectionFor(item, selection);
    if (
      !d.color ||
      !d.area?.region ||
      !d.dimensions ||
      Object.keys(valid).some((k) => valid[k] !== selection[k])
    )
      throw Error();
    region = d.area.region;
    const { ppi, bleedMm } = d.dimensions;
    const extra = Math.round((2 * bleedMm * ppi) / 25.4);
    width = d.dimensions.width + extra;
    height = d.dimensions.height + extra;
    bytes = await request.arrayBuffer();
    const header = new DataView(bytes);
    if (
      bytes.byteLength > maxBytes ||
      bytes.byteLength < 45 ||
      header.getUint32(0) !== 0x89504e47 ||
      header.getUint32(4) !== 0x0d0a1a0a ||
      header.getUint32(12) !== 0x49484452 ||
      header.getUint32(16) !== width ||
      header.getUint32(20) !== height
    )
      throw Error();
  } catch {
    return json({ error: 'Check the product options and artwork dimensions.' }, 400);
  }
  async function post(path, body) {
    const response = await fetcher(endpoint + path, {
      method: 'POST',
      redirect: 'error',
      headers: {
        Authorization:
          'Basic ' + btoa(env.FOURTHWALL_API_USERNAME + ':' + env.FOURTHWALL_API_PASSWORD),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });
    if (!response.ok) throw Error();
    return response.json();
  }
  try {
    const size = bytes.byteLength;
    const { uploadUrl, fileUrl } = await post('media/upload-url', {
      fileName: 'compusitor.png',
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
      body: bytes,
    });
    if (!upload.ok) throw Error();
    const image = await post('media/images', { fileUrl, width, height });
    if (!image.id) throw Error();
    const result = await post('products', {
      type: 'design',
      productTemplateId: item.id,
      name: 'Compusitor · ' + item.name,
      publishOnCreate: false,
      regions: [{ region, imageId: image.id, placementStrategy: 'FULL_REGION' }],
      colors: [selection.color],
      sizes: [selection.size],
    });
    if (!result.productId) throw Error();
    return json({ id: result.productId }, 201);
  } catch {
    // A lost final response may still have created a draft. Never retry a
    // write automatically or relay vendor errors containing signed URLs.
    return json({ error: 'Check your dashboard before retrying.' }, 502);
  }
}
