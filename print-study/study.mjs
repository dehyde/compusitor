import { listPrints } from '../account.mjs';
import { metadataId, readSnapshot } from '../compositions.mjs';
import { artboardSize } from '../artboard.mjs';
import { palettes } from '../palette.mjs';
import { spaces, fromHex } from '../vendor/color-coordinates/model.mjs';
import { fitSwatches, yarns, threads } from '../print-colors.mjs';
import { artwork, example, fabrics, recolor, printSize } from './materials.mjs';
import { shirt } from './tee.mjs';
import { samplePNG } from './sample.mjs';

const $ = (id) => document.getElementById(id);
const show = (id, visible) => ($(id).hidden = !visible);
const write = (id, value) => ($(id).textContent = value);
const press = (btn, on) => btn.setAttribute('aria-pressed', String(on));
const guides = 'https://help.fourthwall.com/create-and-sell-products/';
const info = {
  knit: {
    title: 'Jacquard knit',
    summary:
      'Four yarns cover the whole garment, including the base and trim. See which colors end up sharing a yarn.',
    caption: 'Knit detail',
    mapped: 'Yarn estimate',
    note: 'Yarn colors are sampled from Fourthwall’s on-screen chart. Fine lines may disappear when knitted.',
    limits:
      'We converted the 36 swatches from Display P3 to sRGB, then chose up to four that minimize the total CIE Lab distance to your artwork colors. Each color counts equally. The texture is illustrative. Actual yarns and Fourthwall’s conversion can differ.',
    url: 'best-practices/knitwear-best-practices',
  },
  thread: {
    title: 'Flat embroidery',
    summary: 'Fourthwall offers 15 thread colors. A design can use up to six of them.',
    caption: 'Thread detail',
    mapped: 'Thread estimate',
    note: 'Keep lines at least 1.3 mm thick at the final size. This preview compares colors only. Stitch placement depends on digitization.',
    limits:
      'We used the hex labels on Fourthwall’s thread chart and chose up to six threads that minimize total CIE Lab distance. Each artwork color counts equally. Thread sheen, stitch direction and final thread selection can differ.',
    url: 'best-practices/embroidery-best-practices',
  },
  shirt: {
    title: 'Bella+Canvas 3001',
    summary:
      'Direct-to-garment on cotton. Compare the printed rectangle with fabric showing through in place of the paper.',
    caption: 'Front · 12 × 16 in',
    note: 'A white underbase helps on dark fabric. Bright reds, yellows and neons can still print softer. Check a sample for color.',
    limits:
      'The shirt uses catalog fabric colors and an illustrated placement. Artwork stays in sRGB. Removing paper makes every occurrence of that exact color transparent on the test sheet. Other colors stay opaque.',
    url: 'printing-techniques/what-is-a-white-underbase',
  },
  poster: {
    title: 'Matte poster',
    summary:
      'See the composition on a matte paper layout. The sheet matches your artwork’s proportions.',
    caption: 'Matte paper',
    note: 'The screen shows the original sRGB values. The paper white, depth of black and brightest colors need a physical sample.',
    limits:
      'The sample uses a supported poster size at 300 pixels per inch. Fourthwall handles color conversion in production. No printer profile or guessed color shift has been applied.',
    url: 'best-practices/artwork-best-practices',
  },
};

const designs = [];
function addDesign(name, settings) {
  $('design').add(new Option(name, String(designs.length)));
  designs.push(settings);
}
try {
  const draft = JSON.parse(localStorage.getItem('box-matrix-playground-v1'));
  if (draft?.mode === 'flat') addDesign('Current print', readSnapshot(draft));
} catch {
  /* Local storage is optional. */
}
palettes.forEach(({ name }, i) => addDesign(name, example(i)));

let settings,
  art,
  product = 'knit',
  fabric = 'Black',
  original = false,
  selected,
  mapping;
let knit, embroidery;
function refreshArt() {
  settings = designs[$('design').selectedIndex];
  art = artwork(settings);
  selected = art.colors.findIndex((c) => c !== art.paper && !['#000000', '#FFFFFF'].includes(c));
  if (selected < 0) selected = 0;
  knit = fitSwatches(art.colors, yarns, 4);
  embroidery = fitSwatches(art.colors, Object.values(threads), 6);
  original = false;
  show('status', false);
  render();
}

function swatch(name, color, click) {
  const b = document.createElement('button');
  b.style.backgroundColor = color;
  b.setAttribute('aria-label', name);
  b.title = name;
  b.onclick = click;
  return b;
}

function highlight(index) {
  selected = index;
  for (const id of ['source', 'result']) {
    Array.from($(id).children).forEach((b, i) => press(b, i === index));
  }
  const c = art.colors[index],
    target = mapping.get(c);
  const box = $('match');
  const color = document.createElement('code');
  color.textContent = c;
  box.replaceChildren(color);
  if (product === 'knit' || product === 'thread') {
    const name =
      product === 'knit'
        ? 'Yarn ' + (yarns.indexOf(target) + 1)
        : Object.keys(threads).find((k) => threads[k] === target);
    box.append(' → ' + name + ' · ' + target);
    const others = art.colors.filter((v) => v !== c && mapping.get(v) === target);
    if (others.length) {
      const detail = document.createElement('p');
      detail.textContent =
        'Same ' + (product === 'knit' ? 'yarn' : 'thread') + ' as ' + others.join(', ') + '.';
      box.append(detail);
    }
  } else if (c === art.paper && product === 'shirt' && $('knockout').checked) {
    box.append(' → fabric · ' + fabric);
  } else {
    box.append(c === art.paper ? ' · Paper color' : ' · sRGB artwork');
  }
}

function drawPreview() {
  const { w, h } = artboardSize(settings);
  $('piece').style.setProperty('--aspect', w / h);
  $('piece').dataset.material = original ? 'source' : product;
  const svg = original ? art.svg : recolor(art.svg, mapping);
  $('art').innerHTML = !original && product === 'shirt' ? shirt(svg, fabrics[fabric]) : svg;
  write('caption', original ? 'Original · sRGB' : info[product].caption);
  press($('original'), original);
  press($('adapted'), !original);
}
function render() {
  const data = info[product];
  const tee = product === 'shirt';
  const dropout = tee && $('knockout').checked;
  const substrate = fabrics[fabric];
  const fixed = product === 'knit' || product === 'thread';
  mapping =
    product === 'knit'
      ? knit
      : product === 'thread'
        ? embroidery
        : new Map(art.colors.map((c) => [c, dropout && c === art.paper ? substrate : c]));
  for (const b of $('products').children) press(b, b.dataset.type === product);
  for (const field of ['title', 'summary', 'note', 'limits']) write(field, data[field]);
  $('guide').href = guides + data.url;
  show('garment', tee);
  show('changes', fixed);
  write('color-name', fabric + ' · ' + substrate);
  for (const b of $('blanks').children) press(b, b.title === fabric);
  const lightness = (c) => spaces.lab.coords(fromHex(c))[0];
  const risky =
    dropout &&
    art.colors.find((c) => c !== art.paper && Math.abs(lightness(c) - lightness(substrate)) < 12);
  show('contrast', !!risky);
  if (risky)
    write(
      'contrast',
      risky + ' is close to this fabric in lightness. Check fine details on a sample.',
    );
  write('input-count', art.colors.length + ' colors');
  write('mapped', data.mapped || '');
  write(
    'output-count',
    new Set(mapping.values()).size + ' of ' + (product === 'knit' ? 4 : 6) + ' used',
  );
  for (const id of ['source', 'result']) {
    $(id).replaceChildren(
      ...art.colors.map((c, i) => {
        const output = id === 'result';
        return swatch(output ? c + ' → ' + mapping.get(c) : c, output ? mapping.get(c) : c, () =>
          highlight(i),
        );
      }),
    );
  }
  highlight(selected);
  drawPreview();
  const size = printSize(product, settings);
  show('output', !!size);
  if (size) {
    const { width, height, dpi } = size;
    write('size', width / dpi + ' × ' + height / dpi + ' in · ' + dpi + ' ppi');
    write('pixels', width + ' × ' + height + ' px');
  }
}

$('blanks').append(
  ...Object.entries(fabrics).map(([name, color]) =>
    swatch(name, color, () => {
      fabric = name;
      original = false;
      render();
    }),
  ),
);
$('products').onclick = (e) => {
  if (!e.target.dataset.type) return;
  product = e.target.dataset.type;
  original = false;
  render();
};
$('original').onclick = () => {
  original = true;
  drawPreview();
};
$('adapted').onclick = () => {
  original = false;
  drawPreview();
};
$('knockout').onchange = () => {
  original = false;
  render();
};
$('design').onchange = refreshArt;
$('open').onclick = () => $('file').click();
$('file').onchange = async () => {
  const file = $('file').files[0];
  if (!file) return;
  try {
    // Never mount imported markup, including styles, references or images.
    const doc = new DOMParser().parseFromString(await file.text(), 'image/svg+xml');
    const data = readSnapshot(JSON.parse(doc.getElementById(metadataId).textContent));
    addDesign('Print ' + data.flatSeed, data);
    $('design').selectedIndex = designs.length - 1;
    refreshArt();
  } catch {
    write('status', 'Choose an editable flat SVG saved by Compusitor.');
    show('status', true);
  }
  $('file').value = '';
};
$('download').onclick = async () => {
  const button = $('download');
  button.disabled = true;
  show('status', false);
  try {
    const link = document.createElement('a');
    link.download = 'color-test-' + product + '-' + settings.flatSeed + '.png';
    const blob = await samplePNG(
      art,
      settings,
      product,
      product === 'shirt' && $('knockout').checked,
    );
    link.href = URL.createObjectURL(blob);
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 30000);
  } catch {
    write('status', 'Could not render this size. Try a smaller composition or a desktop browser.');
    show('status', true);
  } finally {
    button.disabled = false;
  }
};
refreshArt();

if (document.querySelector('meta[name="compusitor-account"]')) {
  listPrints()
    .then(({ entries }) => {
      for (const entry of entries) addDesign(entry.name, entry.settings);
    })
    .catch(() => {
      write('status', 'The account library is unavailable. You can still open a saved SVG.');
      show('status', true);
    });
}
