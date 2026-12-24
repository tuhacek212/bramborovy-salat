// Brána mezi webem a databází. Jen tudy se dá zapsat hlas.
// Nový lístek: kontrola robota (Turnstile) -> brzda na IP -> zápis -> podepsaná cookie.
// Další uložení: podle cookie se přepíše tentýž lístek, takže jedno zařízení má vždy jen jeden.
import '../data/suroviny.js';

const ID = new Set(globalThis.SUROVINY.map(s => s.id));
const COOKIE = '__Host-listek';
const ROK = 400 * 24 * 3600;
const enc = new TextEncoder();

const b64u = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const zB64u = t => Uint8Array.from(atob(t.replace(/-/g, '+').replace(/_/g, '/')), z => z.charCodeAt(0));
const klicHmac = env => crypto.subtle.importKey('raw', enc.encode(env.TAJEMSTVI), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
const hmac = async (env, text) => b64u(await crypto.subtle.sign('HMAC', await klicHmac(env), enc.encode(text)));

function odpoved(data, stav = 200, cookie) {
  const h = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' };
  if (cookie) h['set-cookie'] = cookie;
  return new Response(JSON.stringify(data), { status: stav, headers: h });
}
const vyrobCookie = (hodnota, vek) => `${COOKIE}=${hodnota}; Path=/; Max-Age=${vek}; HttpOnly; Secure; SameSite=Lax`;

async function idZCookie(req, env) {
  const m = (req.headers.get('cookie') || '').match(/(?:^|;\s*)__Host-listek=([a-f0-9]{32})\.([\w-]{43})(?:;|$)/);
  if (!m) return null;
  const ok = await crypto.subtle.verify('HMAC', await klicHmac(env), zB64u(m[2]), enc.encode('cookie:' + m[1]));
  return ok ? m[1] : null;
}

// IPv6 přiděluje operátor po celých blocích /64, proto se bere jen první polovina adresy.
export function skupinaIp(ip) {
  if (!ip.includes(':')) return ip;
  const [a, b] = ip.toLowerCase().split('::');
  const l = a ? a.split(':') : [], p = b ? b.split(':') : [];
  const cele = b === undefined ? l : [...l, ...Array(Math.max(0, 8 - l.length - p.length)).fill('0'), ...p];
  return cele.slice(0, 4).map(x => x.replace(/^0+(?=.)/, '')).join(':');
}

export function zkontrolujHlasy(v) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return false;
  const e = Object.entries(v);
  return e.length > 0 && e.length <= ID.size && e.every(([id, h]) => ID.has(id) && h === 1);
}

async function clovek(env, token, ip) {
  if (typeof token !== 'string' || !token || token.length > 2048) return false;
  const r = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ secret: env.TURNSTILE_TAJNY, response: token, remoteip: ip }),
  });
  if (!r.ok) throw new Error('turnstile ' + r.status);
  const d = await r.json();
  return d.success === true && d.hostname === new URL(env.WEB).hostname && d.action === 'hlas';
}

/* ---------- Firestore ---------- */
let zapamatovany = null;
async function pristup(env) {
  const ted = Math.floor(Date.now() / 1000);
  if (zapamatovany && zapamatovany.do > ted + 120) return zapamatovany.token;
  const ucet = JSON.parse(env.GOOGLE_UCET);
  const pem = zB64u(ucet.private_key.replace(/-----[^-]+-----|\s/g, ''));
  const klic = await crypto.subtle.importKey('pkcs8', pem, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const casti = [{ alg: 'RS256', typ: 'JWT' }, {
    iss: ucet.client_email, scope: 'https://www.googleapis.com/auth/datastore', aud: 'https://oauth2.googleapis.com/token', iat: ted, exp: ted + 3600,
  }].map(x => b64u(enc.encode(JSON.stringify(x)))).join('.');
  const podpis = b64u(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', klic, enc.encode(casti)));
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${casti}.${podpis}` }).toString(),
  });
  if (!r.ok) throw new Error('google token ' + r.status);
  const d = await r.json();
  zapamatovany = { token: d.access_token, do: ted + d.expires_in };
  return zapamatovany.token;
}
const cesta = env => `projects/${env.PROJEKT}/databases/(default)/documents`;
async function firestore(env, konec, telo) {
  return fetch(`https://firestore.googleapis.com/v1/${cesta(env)}${konec}`, {
    method: telo ? 'POST' : 'GET',
    headers: { authorization: 'Bearer ' + await pristup(env), 'content-type': 'application/json' },
    body: telo && JSON.stringify(telo),
  });
}
// true = zapsáno, false = podmínka neplatí (lístek neexistuje, případně už existuje)
async function zapisListek(env, kolekce, id, v, existuje) {
  const r = await firestore(env, ':commit', { writes: [{
    update: {
      name: `${cesta(env)}/${kolekce}/${id}`,
      fields: { v: { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, h]) => [k, { integerValue: String(h) }])) } } },
    },
    updateTransforms: [{ fieldPath: 't', setToServerValue: 'REQUEST_TIME' }],
    currentDocument: { exists: existuje },
  }] });
  if (r.ok) return true;
  const stav = (await r.json().catch(() => ({})))?.error?.status;
  if (['NOT_FOUND', 'ALREADY_EXISTS', 'FAILED_PRECONDITION'].includes(stav)) return false;
  throw new Error('firestore ' + r.status);
}
const den = posun => new Date(Date.now() - posun * 864e5).toISOString().slice(0, 10);
// Kolikátý nový lístek dnes přichází ze stejné adresy. Adresa se ukládá jen jako otisk, který se další den změní.
async function kolikatyZIp(env, ip) {
  const otisk = (await hmac(env, `ip:${den(0)}:${skupinaIp(ip)}`)).slice(0, 32);
  const r = await firestore(env, ':commit', { writes: [{
    update: { name: `${cesta(env)}/brzda/${otisk}`, fields: { den: { stringValue: den(0) } } },
    updateMask: { fieldPaths: ['den'] },
    updateTransforms: [{ fieldPath: 'n', increment: { integerValue: '1' } }],
  }] });
  if (!r.ok) throw new Error('brzda ' + r.status);
  return Number((await r.json()).writeResults[0].transformResults[0].integerValue);
}

/* ---------- požadavky ---------- */
async function uloz(req, env) {
  if (req.headers.get('origin') !== env.WEB) return odpoved({ chyba: 'puvod' }, 403);
  if (!(req.headers.get('content-type') || '').startsWith('application/json')) return odpoved({ chyba: 'typ' }, 415);
  const text = await req.text();
  if (text.length > 6000) return odpoved({ chyba: 'velikost' }, 413);
  let d;
  try { d = JSON.parse(text); } catch { return odpoved({ chyba: 'format' }, 400); }
  if (!zkontrolujHlasy(d?.v)) return odpoved({ chyba: 'hlasy' }, 400);

  const ip = req.headers.get('cf-connecting-ip') || '';
  const id = await idZCookie(req, env);
  if (id) {
    if (!(await env.BRZDA_LISTEK.limit({ key: id })).success) return odpoved({ chyba: 'pomalu' }, 429);
    if (await zapisListek(env, 'listky', id, d.v, true) || await zapisListek(env, 'karantena', id, d.v, true)) return odpoved({ ok: true });
    return odpoved({ chyba: 'neznamy' }, 409, vyrobCookie('', 0));
  }
  if (!ip) return odpoved({ chyba: 'adresa' }, 400);
  if (!(await env.BRZDA_IP.limit({ key: skupinaIp(ip) })).success) return odpoved({ chyba: 'pomalu' }, 429);
  if (!await clovek(env, d.t, ip)) return odpoved({ chyba: 'overeni' }, 403);

  const novy = hex(crypto.getRandomValues(new Uint8Array(16)));
  const kolekce = await kolikatyZIp(env, ip) > Number(env.NOVYCH_NA_IP) ? 'karantena' : 'listky';
  if (!await zapisListek(env, kolekce, novy, d.v, false)) throw new Error('kolize id');
  return odpoved({ ok: true }, 200, vyrobCookie(`${novy}.${await hmac(env, 'cookie:' + novy)}`, ROK));
}
const hex = b => [...b].map(x => x.toString(16).padStart(2, '0')).join('');

async function nacti(req, env) {
  const id = await idZCookie(req, env);
  if (!id) return odpoved({ v: null });
  if (!(await env.BRZDA_LISTEK.limit({ key: id })).success) return odpoved({ chyba: 'pomalu' }, 429);
  for (const k of ['listky', 'karantena']) {
    const r = await firestore(env, `/${k}/${id}`);
    if (r.status === 404) continue;
    if (!r.ok) throw new Error('firestore ' + r.status);
    const f = (await r.json()).fields?.v?.mapValue?.fields || {};
    return odpoved({ v: Object.fromEntries(Object.entries(f).map(([a, b]) => [a, Number(b.integerValue)])) });
  }
  return odpoved({ v: null }, 200, vyrobCookie('', 0));
}

export default {
  async fetch(req, env) {
    if (new URL(req.url).pathname !== '/api/listek') return odpoved({ chyba: 'nenalezeno' }, 404);
    try {
      if (req.method === 'POST') return await uloz(req, env);
      if (req.method === 'GET') return await nacti(req, env);
      return odpoved({ chyba: 'metoda' }, 405);
    } catch (e) {
      console.error(e.message);
      return odpoved({ chyba: 'server' }, 503);
    }
  },
  // Úklid otisků adres starších než včerejšek.
  async scheduled(_, env) {
    const r = await firestore(env, ':runQuery', { structuredQuery: {
      from: [{ collectionId: 'brzda' }], limit: 300,
      where: { fieldFilter: { field: { fieldPath: 'den' }, op: 'LESS_THAN', value: { stringValue: den(1) } } },
    } });
    if (!r.ok) throw new Error('uklid ' + r.status);
    const jmena = (await r.json()).map(x => x.document?.name).filter(Boolean);
    if (!jmena.length) return;
    const s = await firestore(env, ':commit', { writes: jmena.map(n => ({ delete: n })) });
    if (!s.ok) throw new Error('uklid ' + s.status);
  },
};
