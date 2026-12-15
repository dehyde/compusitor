// Read the same public template snapshot as build-catalog.py. Keep only
// camera positions for which the editor has a measured overlay.
import { readFileSync } from 'node:fs';
import { products, details, selectionFor } from '../products.mjs';
import { photoViews } from '../mockup-layer.mjs';

const raw = JSON.parse(readFileSync(0, 'utf8'));
console.log('// Generated from Fourthwall public template photos by scripts/build-catalog.py.');
console.log('export default {');
for (const item of products.values()) {
  if (!item.colors.length) continue;
  const indexes = new Set();
  for (const { key } of item.areas) {
    const selection = selectionFor(item, { area: key });
    const views = photoViews(details(selection), selection.size);
    for (const view of views) indexes.add(view.photo);
  }
  if (!indexes.size) continue;
  const data = {};
  for (const { name } of item.colors) {
    const photos = raw[item.id]?.[name];
    const views = {};
    for (const index of indexes) {
      const url = photos?.[index];
      if (!url || (index === 0 && url === item.photo)) continue;
      const { origin, protocol, username, password } = new URL(url);
      if (
        origin !== 'https://imgproxy.fourthwall.dev' ||
        protocol !== 'https:' ||
        username ||
        password
      )
        throw Error('Unexpected photo host for ' + item.slug);
      views[index] = url;
    }
    if (Object.keys(views).length) data[name] = views;
  }
  if (Object.keys(data).length)
    console.log(
      JSON.stringify(item.id) + ':' + JSON.stringify(data).replaceAll('<', '\\u003c') + ',',
    );
}
console.log('};');
