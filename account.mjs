import { readSnapshot, readGallery, readEntry } from './compositions.mjs';

export const site = 'https://compusitor.atommic.chatgpt.site/';
const endpoint = '/api/compositions';

async function call(suffix = '', init = {}) {
  const response = await fetch(endpoint + suffix, {
    ...init,
    cache: 'no-store',
    credentials: 'same-origin',
  });
  if (!response.ok || !response.headers.get('content-type')?.includes('application/json')) {
    throw new Error(
      response.status === 401
        ? 'Sign in again to access your account.'
        : 'Account unavailable. Check your connection and retry.',
    );
  }
  return response.json();
}
export async function listPrints(cursor) {
  const data = await call(cursor ? '?cursor=' + encodeURIComponent(cursor) : '');
  const { entries, unavailable } = readGallery(data.entries);
  return { entries, unavailable: unavailable + (data.unavailable ?? 0), cursor: data.cursor };
}
export async function savePrint(name, settings) {
  const data = await call('', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, settings: readSnapshot(settings) }),
  });
  return readEntry(data.entry);
}
export async function deletePrint(id) {
  await call('/' + encodeURIComponent(id), { method: 'DELETE' });
}
