// Druga zapora za Cloudflare Access: sprawdza podpisany token (nagłówek Cf-Access-Jwt-Assertion).
// Wpuszcza tylko: (1) Twój adres e-mail (ALLOWED_EMAIL) albo (2) token serwisowy z listy
// ALLOWED_SERVICE_TOKENS (dla serwera MCP). Brak konfiguracji = odmowa.
// Lokalnie (wrangler dev) można wyłączyć przez DEV_NO_AUTH=1 w pliku .dev.vars (nigdy w chmurze).

const b64urlToBytes = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(s.length / 4) * 4, '=')), c => c.charCodeAt(0));
const b64urlToJson = s => JSON.parse(new TextDecoder().decode(b64urlToBytes(s)));

let certCache = { at: 0, keys: null, domain: '' };
async function getKeys(domain) {
  if (certCache.keys && certCache.domain === domain && Date.now() - certCache.at < 3600e3) return certCache.keys;
  const r = await fetch(`https://${domain}/cdn-cgi/access/certs`);
  if (!r.ok) throw new Error('Nie udało się pobrać kluczy Access');
  certCache = { at: Date.now(), keys: (await r.json()).keys, domain };
  return certCache.keys;
}

async function verify(token, env) {
  const [h, p, s] = token.split('.');
  if (!h || !p || !s) throw new Error('zły token');
  const header = b64urlToJson(h), payload = b64urlToJson(p);
  if (header.alg !== 'RS256') throw new Error('zły algorytm');
  const jwk = (await getKeys(env.TEAM_DOMAIN)).find(k => k.kid === header.kid);
  if (!jwk) { certCache.keys = null; throw new Error('nieznany klucz'); }
  const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64urlToBytes(s), new TextEncoder().encode(`${h}.${p}`));
  if (!ok) throw new Error('zły podpis');
  const now = Date.now() / 1000;
  if (!(payload.exp > now) || (payload.nbf && payload.nbf > now + 60)) throw new Error('token wygasł');
  if (payload.iss !== `https://${env.TEAM_DOMAIN}`) throw new Error('zły wystawca');
  const aud = [].concat(payload.aud || []);
  if (!aud.includes(env.POLICY_AUD)) throw new Error('zła aplikacja');
  return payload;
}

const deny = (code, msg) => new Response(JSON.stringify({ error: msg }), {
  status: code, headers: { 'Content-Type': 'application/json; charset=utf-8' },
});

// Zwraca Response z odmową albo null, gdy wolno.
export async function checkAccess(req, env) {
  if (env.DEV_NO_AUTH === '1') return null;
  if (!env.TEAM_DOMAIN || !env.POLICY_AUD || !env.ALLOWED_EMAIL) return deny(500, 'Brak konfiguracji logowania');
  const token = req.headers.get('Cf-Access-Jwt-Assertion');
  if (!token) return deny(401, 'Wymagane logowanie');
  try {
    const c = await verify(token, env);
    const email = String(c.email || '').toLowerCase();
    if (email && email === env.ALLOWED_EMAIL.toLowerCase()) return null;
    const services = String(env.ALLOWED_SERVICE_TOKENS || '').split(',').map(x => x.trim()).filter(Boolean);
    if (!email && c.common_name && services.includes(c.common_name)) return null;
    return deny(403, 'Brak dostępu');
  } catch (e) {
    console.warn('Access:', e.message);
    return deny(401, 'Wymagane logowanie');
  }
}
