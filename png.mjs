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

// PNG data is already compressed. Store it unmodified in a single ZIP so
// mobile browsers don't need permission to start multiple downloads.
const crcTable = Uint32Array.from({ length: 256 }, (_, byte) => {
  for (let i = 0; i < 8; i++) byte = (byte >>> 1) ^ (byte & 1 ? 0xedb88320 : 0);
  return byte;
});
export async function pngArchive(files) {
  const contents = [],
    directory = [];
  let offset = 0,
    length = 0;
  for (const { name, blob } of files) {
    const filename = new TextEncoder().encode(name);
    let crc = 0xffffffff;
    const bytes = new Uint8Array(await blob.arrayBuffer());
    for (let i = 0; i < bytes.length; i++) crc = crcTable[(crc ^ bytes[i]) & 255] ^ (crc >>> 8);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(6, 0x800, true);
    local.setUint16(12, 33, true);
    local.setUint32(14, ~crc, true);
    local.setUint32(18, blob.size, true);
    local.setUint32(22, blob.size, true);
    local.setUint16(26, filename.length, true);
    const entry = new DataView(new ArrayBuffer(46));
    entry.setUint32(0, 0x02014b50, true);
    entry.setUint16(4, 20, true);
    new Uint8Array(entry.buffer, 6, 26).set(new Uint8Array(local.buffer, 4, 26));
    entry.setUint32(42, offset, true);
    contents.push(local, filename, blob);
    directory.push(entry, filename);
    offset += 30 + filename.length + blob.size;
    length += 46 + filename.length;
  }
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, length, true);
  end.setUint32(16, offset, true);
  return new Blob([...contents, ...directory, end], { type: 'application/zip' });
}
