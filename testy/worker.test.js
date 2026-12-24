// Testy brány v prohlížeči: spusť místní server a otevři /testy/worker.html.
// Firestore, Google i Turnstile jsou napodobené, nic se neposílá ven.
import brana, { skupinaIp, zkontrolujHlasy } from '../worker/index.js';
const b64 = b => btoa(String.fromCharCode(...new Uint8Array(b)));
const pary = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
const pem = `-----BEGIN PRIVATE KEY-----\n${b64(await crypto.subtle.exportKey('pkcs8', pary.privateKey)).match(/.{1,64}/g).join('\n')}\n-----END PRIVATE KEY-----\n`;

let db, tokeny, pouzite, tokenu = 0, jwtOk = false, porucha = false;
const brzda = { limit: async () => ({ success: true }) };
const env = { WEB: 'https://bramborovejsalat.cz', PROJEKT: 'test', NOVYCH_NA_IP: '3', TAJEMSTVI: 'tajne-pro-test', TURNSTILE_TAJNY: 'x',
  GOOGLE_UCET: JSON.stringify({ client_email: 'a@b', private_key: pem }), BRZDA_LISTEK: brzda, BRZDA_IP: brzda };
class Odpoved { constructor(t, o = {}) { this.t = t; this.status = o.status || 200; this.ok = this.status < 300; this.h = o.headers || {}; } async json() { return JSON.parse(this.t); } }
const J = (d, s = 200) => new Odpoved(JSON.stringify(d), { status: s });
globalThis.Response = Odpoved;
globalThis.fetch = async (url, o = {}) => {
  url = String(url);
  if (url.includes('siteverify')) {
    const { response: t } = JSON.parse(o.body), d = tokeny[t];
    if (!d || pouzite.has(t)) return J({ success: false });
    pouzite.add(t); return J({ success: true, hostname: 'bramborovejsalat.cz', action: 'hlas', ...d });
  }
  if (url.includes('oauth2')) {
    tokenu++;
    const [h, p, s] = new URLSearchParams(o.body).get('assertion').split('.');
    const zb = Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), z => z.charCodeAt(0));
    jwtOk = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', pary.publicKey, zb, new TextEncoder().encode(`${h}.${p}`));
    return J({ access_token: 'T', expires_in: 3600 });
  }
  if (porucha) return J({ error: { status: 'UNAVAILABLE' } }, 503);
  if (o.headers.authorization !== 'Bearer T') return J({}, 401);
  if (url.endsWith(':commit')) {
    const vysl = [];
    for (const w of JSON.parse(o.body).writes) {
      if (w.delete) { db.delete(w.delete); vysl.push({}); continue; }
      const n = w.update.name, je = db.has(n);
      if (w.currentDocument?.exists === true && !je) return J({ error: { status: 'NOT_FOUND' } }, 404);
      if (w.currentDocument?.exists === false && je) return J({ error: { status: 'ALREADY_EXISTS' } }, 409);
      const stary = db.get(n) || {}, novy = { ...(w.updateMask ? stary : {}), ...w.update.fields };
      const inc = w.updateTransforms?.find(x => x.increment);
      if (inc) novy.n = { integerValue: String(Number(stary.n?.integerValue || 0) + 1) };
      db.set(n, novy); vysl.push({ transformResults: [inc ? novy.n : {}] });
    }
    return J({ writeResults: vysl });
  }
  if (url.endsWith(':runQuery')) return J([...db].filter(([n, f]) => n.includes('/brzda/') && f.den.stringValue < JSON.parse(o.body).structuredQuery.where.fieldFilter.value.stringValue).map(([name]) => ({ document: { name } })));
  const n = url.split('/v1/')[1];
  return db.has(n) ? J({ fields: db.get(n) }) : J({}, 404);
};
let cislo = 0;
const token = (d = {}) => { const t = 't' + ++cislo; tokeny[t] = d; return t; };
const nove = () => { db = new Map(); tokeny = {}; pouzite = new Set(); };
async function volej({ metoda = 'POST', telo, cookie, ip = '1.2.3.4', puvod = env.WEB, typ = 'application/json', cesta = '/api/listek', e = env } = {}) {
  const h = { origin: puvod, 'content-type': typ, 'cf-connecting-ip': ip, cookie };
  const r = await brana.fetch({ url: 'https://bramborovejsalat.cz' + cesta, method: metoda, headers: { get: k => h[k] ?? null }, text: async () => typeof telo === 'string' ? telo : JSON.stringify(telo) }, e);
  return { s: r.status, d: await r.json(), c: r.h['set-cookie'] };
}
const kolik = k => [...db.keys()].filter(n => n.includes(`/${k}/`)).length;
const susenka = c => c.split(';')[0];
const T = [];
const test = (n, f) => T.push([n, f]);
const je = (a, b) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`čekal ${JSON.stringify(b)}, dostal ${JSON.stringify(a)}`); };

test('první hlas založí lístek a bezpečnou cookie', async () => {
  const r = await volej({ telo: { v: { hrasek: 1, salam: 1 }, t: token() } });
  je([r.s, kolik('listky')], [200, 1]);
  for (const x of ['HttpOnly', 'Secure', 'SameSite=Lax', '__Host-', 'Path=/']) je(r.c.includes(x), true);
  je(jwtOk, true);
});
test('změna hlasu přepíše tentýž lístek, nepřidá druhý', async () => {
  const a = await volej({ telo: { v: { hrasek: 1 }, t: token() } });
  const b = await volej({ telo: { v: { jablko: 1 } }, cookie: susenka(a.c) });
  je([b.s, kolik('listky')], [200, 1]);
  je((await volej({ metoda: 'GET', cookie: susenka(a.c) })).d, { v: { jablko: 1 } });
});
test('volný text se do databáze nedostane', async () => {
  je((await volej({ telo: { v: { hrasek: 1 }, n: ['tajna zprava'], x: 'tajna zprava', t: token() } })).s, 200);
  je(JSON.stringify([...db]).includes('tajna'), false);
});
test('nový lístek s platnou cookie nevznikne ani s novým ověřením', async () => {
  const a = await volej({ telo: { v: { hrasek: 1 }, t: token() } });
  await volej({ telo: { v: { hrasek: 1 }, t: token() }, cookie: susenka(a.c) });
  je(kolik('listky'), 1);
});
test('bez ověření, s vymyšleným nebo použitým ověřením neprojde', async () => {
  je((await volej({ telo: { v: { hrasek: 1 } } })).s, 403);
  je((await volej({ telo: { v: { hrasek: 1 }, t: 'vymysl' } })).s, 403);
  const t = token(); await volej({ telo: { v: { hrasek: 1 }, t } });
  je([(await volej({ telo: { v: { hrasek: 1 }, t } })).s, kolik('listky')], [403, 1]);
});
test('ověření z cizího webu nebo pro jinou akci neprojde', async () => {
  je((await volej({ telo: { v: { hrasek: 1 }, t: token({ hostname: 'zly.cz' }) } })).s, 403);
  je((await volej({ telo: { v: { hrasek: 1 }, t: token({ action: 'jine' }) } })).s, 403);
});
test('padělaná cookie cizí lístek nezmění', async () => {
  const a = await volej({ telo: { v: { hrasek: 1 }, t: token() } });
  const c = susenka(a.c), jina = c.slice(0, -4) + (c.endsWith('AAAA') ? 'BBBB' : 'AAAA');
  je((await volej({ telo: { v: { jablko: 1 } }, cookie: jina })).s, 403);
  je((await volej({ metoda: 'GET', cookie: jina })).d, { v: null });
  je((await volej({ metoda: 'GET', cookie: c })).d, { v: { hrasek: 1 } });
});
test('požadavek z cizí stránky neprojde', async () => {
  je((await volej({ puvod: 'https://zly.cz', telo: { v: { hrasek: 1 }, t: token() } })).s, 403);
  je((await volej({ puvod: null, telo: { v: { hrasek: 1 }, t: token() } })).s, 403);
  je((await volej({ typ: 'text/plain', telo: { v: { hrasek: 1 }, t: token() } })).s, 415);
});
test('nesmyslné hlasy neprojdou', async () => {
  for (const v of [{ hrasek: 500 }, { hrasek: 0 }, { hrasek: -1 }, { hrasek: '1' }, { hrasek: .5 }, { hrasek: null }, { rizek: 1 }, { __proto__x: 1 }, {}, [], null, 'x']) {
    je([JSON.stringify(v), (await volej({ telo: { v, t: token() } })).s], [JSON.stringify(v), 400]);
  }
  je((await volej({ telo: '{"v":{"__proto__":1}}' })).s, 400);
  je((await volej({ telo: '{' })).s, 400);
  je((await volej({ telo: 'x'.repeat(6001) })).s, 413);
  je(kolik('listky'), 0);
});
test('hromadné hlasování z jedné adresy končí v karanténě', async () => {
  let c;
  for (let i = 0; i < 5; i++) c = (await volej({ telo: { v: { hrasek: 1 }, t: token() } })).c;
  je([kolik('listky'), kolik('karantena')], [3, 2]);
  await volej({ telo: { v: { jablko: 1 } }, cookie: susenka(c) });
  je([kolik('listky'), kolik('karantena')], [3, 2]);
  await volej({ ip: '5.6.7.8', telo: { v: { hrasek: 1 }, t: token() } });
  je(kolik('listky'), 4);
});
test('IP adresa se do databáze neuloží', async () => {
  await volej({ ip: '88.77.66.55', telo: { v: { hrasek: 1 }, t: token() } });
  je(JSON.stringify([...db]).includes('88.77'), false);
});
test('po smazání podvodného lístku je potřeba nové ověření', async () => {
  const a = await volej({ telo: { v: { hrasek: 1 }, t: token() } });
  for (const n of db.keys()) if (n.includes('/listky/')) db.delete(n);
  const r = await volej({ telo: { v: { hrasek: 1 } }, cookie: susenka(a.c) });
  je([r.s, r.c.includes('Max-Age=0')], [409, true]);
});
test('zahlcení zastaví brzda', async () => {
  const plna = { limit: async () => ({ success: false }) };
  je((await volej({ e: { ...env, BRZDA_IP: plna }, telo: { v: { hrasek: 1 }, t: token() } })).s, 429);
  const a = await volej({ telo: { v: { hrasek: 1 }, t: token() } });
  je((await volej({ e: { ...env, BRZDA_LISTEK: plna }, cookie: susenka(a.c), telo: { v: { hrasek: 1 } } })).s, 429);
});
test('výpadek databáze vrátí chybu bez podrobností', async () => {
  porucha = true;
  try { je(await volej({ telo: { v: { hrasek: 1 }, t: token() } }), { s: 503, d: { chyba: 'server' } }); } finally { porucha = false; }
});
test('jiná cesta a metoda', async () => {
  je((await volej({ cesta: '/api/jine', telo: {} })).s, 404);
  je((await volej({ metoda: 'DELETE' })).s, 405);
});
test('přístup ke Googlu se znovu nevyžaduje', async () => { je(tokenu, 1); });
test('úklid smaže jen staré otisky', async () => {
  await volej({ telo: { v: { hrasek: 1 }, t: token() } });
  db.set('x/brzda/stary', { den: { stringValue: '2020-01-01' } });
  await brana.scheduled(null, env);
  je([kolik('brzda'), kolik('listky')], [1, 1]);
});
test('skupiny IP adres', async () => {
  je(skupinaIp('1.2.3.4'), '1.2.3.4');
  je(skupinaIp('2a02:8309:519b:2600:71a7:f3ac:5a21:ecd0'), '2a02:8309:519b:2600');
  je(skupinaIp('2a02:8309:519b:2600::1'), '2a02:8309:519b:2600');
  je(skupinaIp('2a02::1'), '2a02:0:0:0');
});
test('úplně všechny suroviny projdou', async () => {
  const v = Object.fromEntries(globalThis.SUROVINY.map(s => [s.id, 1]));
  je([zkontrolujHlasy(v), (await volej({ telo: { v, t: 'x'.repeat(2048) } })).s], [true, 403]);
  je((await volej({ telo: { v, t: token() } })).s, 200);
});
const radky = []; let chyb = 0;
for (const [n, f] of T) { nove(); try { await f(); radky.push('OK     ' + n); } catch (e) { chyb++; radky.push(`CHYBA  ${n}: ${e.message}`); } }
document.getElementById('v').textContent = window.VYSLEDEK = `${T.length - chyb} z ${T.length} prošlo\n` + radky.join('\n');
