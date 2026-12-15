import { readSnapshot } from './compositions.mjs';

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
function project(item) {
  if (typeof item?.id !== 'string' || typeof item.name !== 'string')
    throw new Error('Invalid account entry.');
  return { ...item, settings: readSnapshot(item.settings) };
}
export async function listPrints(cursor) {
  const data = await call(cursor ? '?cursor=' + encodeURIComponent(cursor) : '');
  return { entries: data.entries.map(project), cursor: data.cursor };
}
export async function savePrint(name, settings) {
  const data = await call('', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, settings: readSnapshot(settings) }),
  });
  return project(data.entry);
}
export async function deletePrint(id) {
  await call('/' + encodeURIComponent(id), { method: 'DELETE' });
}
