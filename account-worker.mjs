import { fourthwallRequest } from './fourthwall-worker.mjs';
import { readSnapshot } from './compositions.mjs';

// Allow per-tile styling on dense grids and multi-surface projects.
const projectLimit = 512 * 1024;
const route = '/api/compositions';
const validId = /^\d{13}-[a-f0-9-]{36}$/;
const json = (body, status = 200) =>
  Response.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } });

// Only deploy behind Sites authentication. The gateway supplies the verified
// identity. A client never chooses a bucket prefix or a user identifier.
export async function libraryRequest(request, env) {
  const user = request.headers.get('oai-authenticated-user-id');
  if (!user) return json({ error: 'Sign in to save compositions.' }, 401);
  const url = new URL(request.url);
  const origin = request.headers.get('origin');
  if ((origin && origin !== url.origin) || request.headers.get('sec-fetch-site') === 'cross-site')
    return json({ error: 'Use the signed-in site.' }, 403);
  if (url.pathname === '/api/fourthwall') return fourthwallRequest(request, env);
  if (!env.BUCKET) return json({ error: 'Account storage is unavailable.' }, 503);
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(user));
  const owner = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
  const prefix = 'prints/' + owner + '/';
  const bucket = env.BUCKET;
  try {
    if (request.method === 'GET' && url.pathname === route) {
      const cursor = url.searchParams.get('cursor');
      const page = await bucket.list({ prefix, limit: 20, ...(cursor ? { cursor } : {}) });
      const entries = await Promise.all(
        page.objects
          .filter((o) => o.key.startsWith(prefix))
          .map(async (o) => {
            const file = await bucket.get(o.key);
            if (!file) return null;
            try {
              return await file.json();
            } catch (error) {
              // A malformed file must not block this page or the next one.
              if (error instanceof SyntaxError) return null;
              throw error;
            }
          }),
      );
      return json({
        entries: entries.filter(Boolean),
        unavailable: entries.filter((entry) => !entry).length,
        cursor: page.truncated ? page.cursor : null,
      });
    }
    if (request.method === 'POST' && url.pathname === route) {
      if (request.headers.get('content-type')?.split(';')[0] !== 'application/json')
        return json({ error: 'Expected a project file.' }, 415);
      if (Number(request.headers.get('content-length')) > projectLimit)
        return json({ error: 'Project is too large.' }, 413);
      let name, settings;
      try {
        const raw = await request.text();
        if (raw.length > projectLimit) throw Error();
        const data = JSON.parse(raw);
        settings = readSnapshot(data.settings);
        if (typeof data.name !== 'string' || data.name.length > 60) throw Error();
        name = data.name.trim() || 'Memphis ' + settings.flatSeed;
      } catch {
        return json({ error: 'Check the composition name and settings.' }, 400);
      }
      // R2 lists keys in lexical order. Reverse the timestamp for newest first.
      const id = String(9999999999999 - Date.now()).padStart(13, '0') + '-' + crypto.randomUUID();
      const entry = { id, name, settings };
      const stored = await bucket.put(prefix + id + '.json', JSON.stringify(entry), {
        httpMetadata: { contentType: 'application/json' },
      });
      if (!stored) throw Error();
      return json({ entry }, 201);
    }
    const id = url.pathname.slice(route.length + 1);
    if (request.method === 'DELETE' && url.pathname.startsWith(route + '/') && validId.test(id)) {
      await bucket.delete(prefix + id + '.json');
      return json({ deleted: true });
    }
    return json({ error: 'Unknown operation.' }, 404);
  } catch {
    return json({ error: 'Could not reach account storage. Try again.' }, 503);
  }
}
