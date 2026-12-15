// Shop access lives in a separate, encrypted record outside the prints prefix.
// Only the Sites gateway supplies the signed-in identity. The browser receives
// the shop name and connection status. Old cookie sessions can migrate once.
const cookieName = '__Host-compusitor-fw';
const encoder = new TextEncoder();
const encode = (bytes) => btoa(String.fromCharCode(...bytes));
const decode = (value) => Uint8Array.from(atob(value), (c) => c.charCodeAt(0));
export const clearSession = () =>
  cookieName + '=; Secure; HttpOnly; SameSite=Strict; Path=/; Max-Age=0';
export const sessionAvailable = (env) => !!(env.FOURTHWALL_SESSION_KEY && env.BUCKET);
export function storeSlug(domain) {
  if (typeof domain !== 'string') return;
  return /^(?:https:\/\/)?([a-z0-9-]+)(?:\.fourthwall\.com)?\/?$/i
    .exec(domain.trim())?.[1]
    ?.toLowerCase();
}

function identity(request) {
  const user = request.headers.get('oai-authenticated-user-id');
  if (!user) throw Error();
  return [new URL(request.url).origin, user];
}

async function recordKey(request) {
  const digest = await crypto.subtle.digest(
    'SHA-256',
    encoder.encode(JSON.stringify(identity(request))),
  );
  const owner = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
  return 'connections/fourthwall/v1/' + owner;
}

async function encryption(env, iv, binding) {
  const secret = decode(env.FOURTHWALL_SESSION_KEY);
  if (secret.length !== 32 || iv.length !== 12) throw Error();
  const key = await crypto.subtle.importKey('raw', secret, 'AES-GCM', false, [
    'encrypt',
    'decrypt',
  ]);
  return {
    key,
    algorithm: { name: 'AES-GCM', iv, additionalData: encoder.encode(binding) },
  };
}

async function unseal(env, binding, iv, data) {
  const { key, algorithm } = await encryption(env, decode(iv), binding);
  const raw = await crypto.subtle.decrypt(algorithm, key, decode(data));
  return JSON.parse(new TextDecoder().decode(raw));
}

async function saveConnection(env, path, { authorization, store }, migrating = false) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  // Authenticate the complete object path so a record cannot be copied to
  // another account, origin, or used interchangeably with a legacy cookie.
  const { key, algorithm } = await encryption(env, iv, path);
  const payload = encoder.encode(JSON.stringify({ authorization, store }));
  const sealed = new Uint8Array(await crypto.subtle.encrypt(algorithm, key, payload));
  const record = JSON.stringify({ iv: encode(iv), data: encode(sealed) });
  if (migrating) {
    // A concurrent disconnect or new connection must win over a stale tab.
    await env.BUCKET.put(path, record, { onlyIf: { etagDoesNotMatch: '*' } });
  } else if (!(await env.BUCKET.put(path, record))) throw Error();
}

export async function disconnect(request, env) {
  // Replace the ciphertext with a non-secret marker. Even an unexpired cookie
  // on a second device must never restore a disconnected shop.
  const path = await recordKey(request);
  if (!(await env.BUCKET.put(path, JSON.stringify({ disconnected: true })))) throw Error();
}

export async function connect(request, env, fetcher) {
  const { username, password } = (await request.json().catch(() => null)) ?? {};
  if (
    typeof username !== 'string' ||
    !username ||
    username.includes(':') ||
    typeof password !== 'string' ||
    !password ||
    username.length + password.length > 1000
  )
    return {
      status: 400,
      error: 'Enter the API username and password from Fourthwall developer settings.',
    };
  const authorization = 'Basic ' + encode(encoder.encode(username + ':' + password));
  let res;
  try {
    res = await fetcher('https://api.fourthwall.com/open-api/v1.0/shops/current', {
      headers: { Authorization: authorization },
    });
  } catch {
    return { status: 502, error: 'Compusitor could not reach Fourthwall. Try again shortly.' };
  }
  // Only send our own messages to the browser. Upstream errors may contain
  // authentication details, including in a redirect URL.
  if (res.status === 401 || res.status === 403)
    return {
      status: 403,
      error:
        'Fourthwall denied access. Check the Open API username and password in developer settings.',
    };
  if (res.status === 429)
    return { status: 429, error: 'Fourthwall is limiting requests. Wait a minute and try again.' };
  if (res.status >= 300 && res.status < 400)
    return {
      status: 502,
      error: 'Fourthwall returned an unexpected redirect. Compusitor stopped the connection.',
    };
  if (!res.ok)
    return { status: 502, error: 'Fourthwall’s shop API is unavailable. Try again shortly.' };
  const shop = await res.json().catch(() => null);
  const store = storeSlug(shop?.domain);
  if (!shop?.id || !store)
    return {
      status: 502,
      error:
        'Fourthwall returned incomplete shop details. Check the shop domain in developer settings.',
    };
  await saveConnection(env, await recordKey(request), { authorization, store });
  return { store };
}

export function fixedSession(request, env) {
  const user = request.headers.get('oai-authenticated-user-id');
  if (!user) return null;
  if (
    user === env.FOURTHWALL_OWNER_ID &&
    env.FOURTHWALL_API_USERNAME &&
    env.FOURTHWALL_API_PASSWORD
  ) {
    return {
      authorization:
        'Basic ' + btoa(env.FOURTHWALL_API_USERNAME + ':' + env.FOURTHWALL_API_PASSWORD),
      store: storeSlug(env.FOURTHWALL_STORE),
      fixed: true,
    };
  }
  return null;
}

async function legacySession(request, env) {
  try {
    const token = request.headers
      .get('cookie')
      ?.split(/;\s*/)
      .find((c) => c.startsWith(cookieName + '='));
    if (!token || token.length > 4096) return null;
    const [iv, data, extra] = token.slice(cookieName.length + 1).split('.');
    if (!iv || !data || extra !== undefined) return null;
    const session = await unseal(env, JSON.stringify(identity(request)), iv, data);
    return session.expires > Date.now() ? { ...session, temporary: true } : null;
  } catch {
    return null;
  }
}

export async function shopSession(request, env, migrate = false) {
  const path = await recordKey(request);
  let file = await env.BUCKET.get(path);
  if (!file) {
    const previous = await legacySession(request, env);
    if (!previous || !migrate) return previous;
    await saveConnection(env, path, previous, true);
    // A conditional write may have lost a race. Use the authoritative record.
    file = await env.BUCKET.get(path);
    if (!file) throw Error();
  }
  const record = await file.json();
  if (record.disconnected === true) return null;
  return unseal(env, path, record.iv, record.data);
}
