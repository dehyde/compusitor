import { tagPNG } from '../png.mjs';
import { artboardSize } from '../artboard.mjs';
import { recolor, printSize } from './materials.mjs';

async function drawArtwork(ctx, art, removePaper, x, y, w, h) {
  let svg = art.svg.replace(/width="\d+" height="\d+"/, 'width="' + w + '" height="' + h + '"');
  if (removePaper) {
    // A white path can be painted over an ink rectangle. Simply dropping
    // that path would expose ink, not fabric. Knock out the final composite.
    const mask = recolor(
      svg,
      new Map(art.colors.map((c) => [c, c === art.paper ? '#000000' : '#FFFFFF'])),
    );
    svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><defs><mask id="paper" maskUnits="userSpaceOnUse" x="0" y="0" width="${w}" height="${h}">${mask}</mask></defs><g mask="url(#paper)">${svg}</g></svg>`;
  }
  const image = new Image();
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  try {
    image.src = url;
    await image.decode();
    ctx.drawImage(image, x, y, w, h);
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function samplePNG(art, settings, product, removePaper) {
  const { width, height, dpi } = printSize(product, settings);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { colorSpace: 'srgb' });
  if (product === 'poster') {
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, width, height);
  }
  const margin = Math.round(dpi * 0.35);
  const strip = width - 2 * margin;
  const columns = Math.min(7, art.colors.length);
  const rows = Math.ceil(art.colors.length / columns);
  const row = Math.round(dpi * 1.25);
  const top = height - margin - rows * row;
  const { w, h } = artboardSize(settings);
  const scale = Math.min(strip / w, (top - 2 * margin) / h);
  const aw = Math.round(w * scale),
    ah = Math.round(h * scale);
  await drawArtwork(
    ctx,
    art,
    removePaper,
    Math.round((width - aw) / 2),
    Math.round((top - ah) / 2),
    aw,
    ah,
  );

  // Leave the chip for unprinted paper clear as a substrate reference.
  // Color labels always sit on white so they also work on a dark shirt.
  ctx.font = 'bold ' + Math.round(dpi * 0.15) + 'px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  art.colors.forEach((color, i) => {
    const col = i % columns;
    const left = margin + Math.round((strip * col) / columns);
    const right = margin + Math.round((strip * (col + 1)) / columns);
    const y = top + Math.floor(i / columns) * row;
    const bare = removePaper && color === art.paper;
    if (!bare) {
      ctx.fillStyle = color;
      ctx.fillRect(left, y, right - left, Math.round(row * 0.67));
    }
    ctx.fillStyle = '#fff';
    ctx.fillRect(left, y + Math.round(row * 0.67), right - left, Math.round(row * 0.27));
    ctx.fillStyle = '#000';
    ctx.fillText(bare ? 'FABRIC' : color, (left + right) / 2, y + row * 0.805);
  });
  const png = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
  const file = await tagPNG(png, dpi);
  canvas.width = canvas.height = 0;
  return file;
}
