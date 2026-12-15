// Canvas PNG encoders commonly write a nominal 96 dpi. Use the intended
// physical size and mark untagged sRGB output without changing any pixels.
function chunk(type, data) {
  const bytes = new Uint8Array(12 + data.length);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, data.length);
  bytes.set(new TextEncoder().encode(type), 4);
  bytes.set(data, 8);
  let crc = 0xffffffff;
  for (const b of bytes.subarray(4, -4)) {
    crc ^= b;
    for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  view.setUint32(bytes.length - 4, ~crc);
  return bytes;
}

export async function tagPNG(blob, dpi) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const view = new DataView(bytes.buffer);
  const phys = new Uint8Array(9);
  const size = new DataView(phys.buffer);
  size.setUint32(0, Math.round(dpi / 0.0254));
  size.setUint32(4, Math.round(dpi / 0.0254));
  phys[8] = 1;
  const parts = [bytes.subarray(0, 33)]; // signature + IHDR
  const decoder = new TextDecoder();
  let tagged = false;
  for (let i = 33; i < bytes.length; ) {
    const next = i + 12 + view.getUint32(i);
    const type = decoder.decode(bytes.subarray(i + 4, i + 8));
    if (type === 'sRGB' || type === 'iCCP') tagged = true;
    if (type !== 'pHYs') parts.push(bytes.subarray(i, next));
    i = next;
  }
  parts.splice(1, 0, chunk('pHYs', phys));
  if (!tagged) parts.splice(1, 0, chunk('sRGB', [0]));
  return new Blob(parts, { type: 'image/png' });
}
