// Shop-level keys never go into a saved composition or web storage. For
// interactive connections, bind an encrypted HttpOnly cookie to this Sites
// identity, origin and expiry. The encryption secret lives only on the Worker.
const cookieName = '__Host-compusitor-fw';
const lifetime = 4 * 60 * 60;
const encoder = new TextEncoder();
const encode = (bytes) => btoa(String.fromCharCode(...bytes));
const decode = (value) => Uint8Array.from(atob(value), (c) => c.charCodeAt(0));
const cookie = (value, age) =>
  cookieName + '=' + value + '; Secure; HttpOnly; SameSite=Strict; Path=/; Max-Age=' + age;
export const clearSession = () => cookie('', 0);
export const sessionAvailable = (env) => !!env.FOURTHWALL_SESSION_KEY;
export function storeSlug(domain) {
  if (typeof domain !== 'string') return;
  return /^(?:https:\/\/)?([a-z0-9-]+)(?:\.fourthwall\.com)?\/?$/i
    .exec(domain.trim())?.[1]
    ?.toLowerCase();
}

async function encryption(request, env, iv) {
  const secret = decode(env.FOURTHWALL_SESSION_KEY);
  const key = await crypto.subtle.importKey('raw', secret, 'AES-GCM', false, [
    'encrypt',
    'decrypt',
  ]);
  const identity = [new URL(request.url).origin, request.headers.get('oai-authenticated-user-id')];
  return {
    key,
    algorithm: { name: 'AES-GCM', iv, additionalData: encoder.encode(JSON.stringify(identity)) },
  };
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
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const { key, algorithm } = await encryption(request, env, iv);
  const payload = JSON.stringify({ authorization, store, expires: Date.now() + lifetime * 1000 });
  const sealed = new Uint8Array(
    await crypto.subtle.encrypt(algorithm, key, encoder.encode(payload)),
  );
  return { cookie: cookie(encode(iv) + '.' + encode(sealed), lifetime) };
}

export async function shopSession(request, env) {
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
  if (!sessionAvailable(env)) return null;
  try {
    const token = request.headers
      .get('cookie')
      ?.split(/;\s*/)
      .find((c) => c.startsWith(cookieName + '='));
    if (!token || token.length > 4096) return null;
    const [iv, data, extra] = token.slice(cookieName.length + 1).split('.');
    if (!iv || !data || extra !== undefined) return null;
    const { key, algorithm } = await encryption(request, env, decode(iv));
    const raw = await crypto.subtle.decrypt(algorithm, key, decode(data));
    const session = JSON.parse(new TextDecoder().decode(raw));
    return session.expires > Date.now() ? session : null;
  } catch {
    return null;
  }
}
