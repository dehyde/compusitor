// Build the existing dependency-free editor and a small authenticated Sites
// Worker as a single deployable module. Only the listed static assets ship.
import { readFileSync, mkdirSync, writeFileSync, copyFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
const types = {
  html: 'text/html; charset=utf-8',
  css: 'text/css',
  mjs: 'text/javascript',
  woff2: 'font/woff2',
  svg: 'image/svg+xml',
  txt: 'text/plain',
};
const assets = {};
for (const name of [
  'index.html',
  'fourthwall.html',
  'style.css',
  'memphis.svg',
  'favicon.svg',
  'app.mjs',
  'draft.mjs',
  'catalog.mjs',
  'catalog-photos.mjs',
  'catalog-filters.mjs',
  'products.mjs',
  'knit-guides.mjs',
  'safe-guides.mjs',
  'guide-overlay.mjs',
  'product-panel.mjs',
  'product-picker.mjs',
  'product-preview.mjs',
  'mockup-layer.mjs',
  'photo-placements.mjs',
  'transfer.mjs',
  'preview-queue.mjs',
  'area-tray.mjs',
  'variation.mjs',
  'accent.mjs',
  'motif-balance.mjs',
  'pins.mjs',
  'artboard.mjs',
  'size-panel.mjs',
  'compositions.mjs',
  'flat.mjs',
  'tile-editor.mjs',
  'silhouette.mjs',
  'geometry.mjs',
  'matrix.mjs',
  'ornament.mjs',
  'grid-rim.mjs',
  'ornament-grid.mjs',
  'ornament-borders.mjs',
  'border-picker.mjs',
  'curve-editor.mjs',
  'palette.mjs',
  'save-panel.mjs',
  'gallery.mjs',
  'png.mjs',
  'print-colors.mjs',
  'print-gamut.mjs',
  'account.mjs',
  'vendor/color-coordinates/camera.mjs',
  'vendor/color-coordinates/model.mjs',
  'fonts/averia-serif-libre-400.woff2',
  'fonts/nunito-sans-latin-variable.woff2',
  'fonts/averia-serif-libre-OFL.txt',
  'fonts/nunito-sans-OFL.txt',
  'print-study/index.html',
  'print-study/study.mjs',
  'print-study/study.css',
  'print-study/materials.mjs',
  'print-study/tee.mjs',
  'print-study/sample.mjs',
]) {
  let bytes = readFileSync(name);
  if (name.endsWith('index.html'))
    bytes = Buffer.from(
      bytes
        .toString()
        .replace('<head>', '<head><meta name="compusitor-account" content="enabled">'),
    );
  assets['/' + name] = [types[name.split('.').at(-1)], bytes.toString('base64')];
}
const server = execFileSync(
  process.env.ESBUILD || 'esbuild',
  ['account-worker.mjs', '--bundle', '--format=esm', '--platform=browser'],
  // The worker validates saved product sizes against the full template catalog.
  { encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 },
);
const staticWorker = `
const files = ${JSON.stringify(assets)};
export default {
  async fetch(request,env){
    const url=new URL(request.url);
    let path=url.pathname;
    if(path.startsWith('/api/')) return libraryRequest(request,env);
    if(path==='/print-study') return Response.redirect(new URL('/print-study/',url).href,302);
    if(path.endsWith('/')) path+='index.html';
    const file=files[path];
    if(!file) return new Response('Not found',{status:404});
    const headers={'Content-Type':file[0],'Cache-Control':'private, no-cache','X-Content-Type-Options':'nosniff','Referrer-Policy':'same-origin'};
    return new Response(request.method==='HEAD'?null:Uint8Array.from(atob(file[1]),c=>c.charCodeAt(0)),{headers});
  }
};
`;
mkdirSync('dist/server', { recursive: true });
mkdirSync('dist/.openai', { recursive: true });
writeFileSync('dist/server/index.js', server + staticWorker);
copyFileSync('.openai/hosting.json', 'dist/.openai/hosting.json');
