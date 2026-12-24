(() => {
'use strict';
const $ = id => document.getElementById(id);
const S = window.SUROVINY;
const H = window.VYSLEDKY.hlasy;
const HL = window.HLASKY;
// Brambory jsou v každém salátu, kreslí se vždy a nehlasuje se o nich.
const BRAMBORY = { id: 'brambory', nazev: 'Brambory', barva: '#F2D479', tvar: 'kostka' };
const podleId = Object.fromEntries(S.map(s => [s.id, s]));
const MODRA = '#1B2A5B';
const sporne = window.VYSLEDKY.listku ? window.VYSLEDKY.trojka : [HL.nejpalcivejsi];   // první je nejblíž půlce
const tym = (id, dava) => (HL.tymy[id] || ['Tým pro', 'Tým proti'])[dava ? 0 : 1];
const esc = t => String(t).replace(/[&<>"]/g, z => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[z]));

/* ---------- lístek ---------- */
const KLIC = 'bramborovejsalat';
const listek = { v: {}, ceka: false, odeslan: false };
try {
  const u = JSON.parse(localStorage.getItem(KLIC) || '{}');
  listek.ceka = u.ceka === true; listek.odeslan = u.odeslan === true;
  for (const [id, h] of Object.entries(u.v || {})) if (podleId[id] && h === 1) listek.v[id] = h;
} catch { /* poškozená nebo nedostupná paměť: začne se znovu */ }
function uloz() {
  try { localStorage.setItem(KLIC, JSON.stringify(listek)); } catch { /* anonymní režim */ }
}

/* ---------- ukládání hlasu do Firestore ----------
   Prohlížeč dostane anonymní účet Firebase a smí zapsat jediný dokument: listky/{svoje id}.
   Co v něm smí být, hlídají pravidla ve firestore.rules. Klíč v nastaveni.js je veřejný, jen určuje projekt. */
const NASTAVENI = window.NASTAVENI || {};
const DATABAZE = `projects/${NASTAVENI.projekt}/databases/(default)/documents`;
const KLIC_UCTU = KLIC + '-ucet';
let casovac = 0, prvniZmena = 0, odesila = false, pokusy = 0, vstupenka = null;
function zmena() {
  listek.ceka = true; uloz();
  if (!NASTAVENI.klic) return;
  prvniZmena ||= Date.now();
  // čeká se na pauzu v klikání, nejdéle ale 20 sekund
  naplanuj(Date.now() - prvniZmena > 20000 ? 0 : 4000);
}
function naplanuj(ms) { clearTimeout(casovac); casovac = setTimeout(odesli, ms); }
function posli(url, telo, hlavicky = {}, dal = {}) {
  return fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', ...hlavicky }, body: JSON.stringify(telo), ...dal });
}
// Vrátí platnou vstupenku. Účet se zakládá jen jednou, pak se obnovuje, aby měl prohlížeč pořád stejný lístek.
async function prihlas() {
  if (vstupenka && vstupenka.do > Date.now()) return vstupenka;
  const klic = '?key=' + NASTAVENI.klic;
  let obnova = null;
  try { obnova = localStorage.getItem(KLIC_UCTU); } catch { /* anonymní režim */ }
  if (obnova) {
    const r = await posli('https://securetoken.googleapis.com/v1/token' + klic, { grant_type: 'refresh_token', refresh_token: obnova });
    const d = await r.json();
    if (r.ok) return zapamatuj(d.user_id, d.id_token, d.refresh_token, d.expires_in);
    // Nový účet jen když starý opravdu neexistuje, ne při výpadku.
    if (!/USER_NOT_FOUND|USER_DISABLED|TOKEN_EXPIRED|INVALID_REFRESH_TOKEN/.test(d.error?.message)) throw new Error('obnova ' + r.status);
  }
  const r = await posli('https://identitytoolkit.googleapis.com/v1/accounts:signUp' + klic, { returnSecureToken: true });
  if (!r.ok) throw new Error('účet ' + r.status);
  const d = await r.json();
  return zapamatuj(d.localId, d.idToken, d.refreshToken, d.expiresIn);
}
function zapamatuj(id, token, obnova, sekund) {
  try { localStorage.setItem(KLIC_UCTU, obnova); } catch { /* anonymní režim */ }
  return vstupenka = { id, token, do: Date.now() + (sekund - 120) * 1000 };
}
// Do ankety jde až hotový salát. Kdo vybere míň než tři suroviny, tomu se dřívější lístek smaže.
function zapisListek({ id, token }, dal) {
  const name = `${DATABAZE}/listky/${id}`;
  const zapis = hotovo() ? {
    update: { name, fields: { v: { mapValue: { fields: Object.fromEntries(Object.keys(listek.v).map(k => [k, { integerValue: '1' }])) } } } },
    updateTransforms: [{ fieldPath: 't', setToServerValue: 'REQUEST_TIME' }],
  } : { delete: name };
  return posli(`https://firestore.googleapis.com/v1/${DATABAZE}:commit`, { writes: [zapis] }, { authorization: 'Bearer ' + token }, dal);
}
async function odesli() {
  if (odesila || !listek.ceka || !(hotovo() || listek.odeslan)) return;
  odesila = true;
  try {
    const kdo = await prihlas(), poslano = JSON.stringify(listek.v), ulozeno = hotovo();
    const r = await zapisListek(kdo);
    if (r.status === 401) vstupenka = null;
    if (!r.ok) throw new Error('zápis ' + r.status);
    listek.odeslan = ulozeno; pokusy = 0; prvniZmena = 0;
    listek.ceka = JSON.stringify(listek.v) !== poslano;
    $('stavOdeslani').textContent = '';
  } catch {
    pokusy++;
    $('stavOdeslani').textContent = 'Hlas se zatím neuložil. Máš ho v prohlížeči a zkusíme to znovu.';
  }
  odesila = false; uloz();
  if (listek.ceka) naplanuj(pokusy ? Math.min(300000, 5000 * 2 ** pokusy) : 4000);
}
// Při zavření stránky se ještě stihne poslat poslední změna.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'hidden' || !listek.ceka || odesila || !vstupenka || vstupenka.do < Date.now() || !(hotovo() || listek.odeslan)) return;
  zapisListek(vstupenka, { keepalive: true }).catch(() => {});
});

/* ---------- výpočty ---------- */
const LISTKU = window.VYSLEDKY.listku;
const podil = id => LISTKU ? (H[id] || 0) / LISTKU : 0;   // v jaké části receptů surovina je
const NARODNI = .8;   // národní recept: surovinu dává aspoň 80 % lidí
const narodniRecept = () => LISTKU ? oblibene.map(s => s.id).filter(id => podil(id) >= NARODNI) : [];
const cislo = n => n.toLocaleString('cs-CZ');
// 99,6 % nesmí vypadat jako jednomyslnost
const procenta = p => { const x = Math.round(p * 100); return (p > 0 && x === 0) ? 1 : (p < 1 && x === 100) ? 99 : x; };
// Kolik receptů přibylo od konce předchozího dne, kdy se sčítalo.
function pribylo() {
  const dny = Object.entries(window.VYSLEDKY.prubeh || {}).sort(), dnes = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Prague' });
  return dny.length > 1 && dny.at(-1)[0] === dnes ? Math.max(0, dny.at(-1)[1] - dny.at(-2)[1]) : 0;
}
const tvar = (n, a, b, c) => n === 1 ? a : n >= 2 && n <= 4 ? b : c;

function nahoda(text) {
  let h = 2166136261;
  for (const z of text) h = Math.imul(h ^ z.codePointAt(0), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  };
}
const oblibene = [...S].sort((a, b) => podil(b.id) - podil(a.id));

/* ---------- kreslení kousků ---------- */
function kousek(s, x, y, r, uhel, trida = '', zpozdeni = 0) {
  const b = s.barva;
  const o = `stroke="${MODRA}" stroke-width="${(r * .11).toFixed(1)}" stroke-linejoin="round"`;
  const t = {
    kostka: `<rect x="${-r * .8}" y="${-r * .8}" width="${r * 1.6}" height="${r * 1.6}" rx="${r * .25}" fill="${b}" ${o}/>`,
    kulicka: `<circle r="${r * .75}" fill="${b}" ${o}/><circle cx="${-r * .25}" cy="${-r * .28}" r="${r * .15}" fill="#fff" opacity=".8"/>`,
    kolecko: `<circle r="${r}" fill="${b}" ${o}/><circle r="${r * .68}" fill="#fff" opacity=".35"/>`,
    krouzek: `<circle r="${r * .78}" fill="none" stroke="${MODRA}" stroke-width="${r * .52}"/><circle r="${r * .78}" fill="none" stroke="${b}" stroke-width="${r * .32}"/>`,
    klin: `<path d="M${-r} ${-r * .35}A${r} ${r} 0 0 0 ${r} ${-r * .35}Q0 ${r * .1} ${-r} ${-r * .35}Z" fill="${b}" ${o}/>`,
    prouzek: `<rect x="${-r * 1.25}" y="${-r * .28}" width="${r * 2.5}" height="${r * .56}" rx="${r * .28}" fill="${b}" ${o}/>`,
    list: `<path d="M${-r} 0Q0 ${-r} ${r} 0Q0 ${r} ${-r} 0Z" fill="${b}" ${o}/><path d="M${-r * .7} 0H${r * .6}" ${o}/>`,
    kapka: `<path d="M0 ${-r * 1.1}C${r * .45} ${-r * .35} ${r * .8} 0 ${r * .8} ${r * .35}A${r * .8} ${r * .75} 0 0 1 ${-r * .8} ${r * .35}C${-r * .8} 0 ${-r * .45} ${-r * .35} 0 ${-r * 1.1}Z" fill="${b}" ${o}/>`,
    fazole: `<path d="M${-r} ${-r * .1}C${-r} ${-r * .9} ${r} ${-r * .9} ${r} ${-r * .1}C${r} ${r * .7} ${r * .3} ${r * .5} 0 ${r * .2}C${-r * .3} ${r * .5} ${-r} ${r * .7} ${-r} ${-r * .1}Z" fill="${b}" ${o}/>`,
    ryba: `<path d="M${-r * 1.3} 0Q${-r * .3} ${-r * .9} ${r * .7} 0L${r * 1.3} ${-r * .5}V${r * .5}L${r * .7} 0Q${-r * .3} ${r * .9} ${-r * 1.3} 0Z" fill="${b}" ${o}/><circle cx="${-r * .75}" cy="${-r * .08}" r="${r * .1}" fill="${MODRA}"/>`,
    vejce: `<ellipse rx="${r}" ry="${r * .78}" fill="#fff" ${o}/><circle cx="${r * .12}" r="${r * .42}" fill="#F7B52C"/>`,
  }[s.tvar];
  const styl = trida ? ` class="${trida}" style="animation-delay:${zpozdeni}ms"` : '';
  return `<g${styl}><g transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${Math.round(uhel)})">${t}</g></g>`;
}
// Hromádka roste s počtem surovin. Nově přidaná surovina spadne shora.
function kresbaMisy(suroviny, nova) {
  const ids = ['brambory', ...suroviny];
  const vyska = Math.min(112, 34 + ids.length * 5);
  const naSurovinu = ids.length > 30 ? 4 : ids.length > 14 ? 5 : 7;
  const kousky = [];
  for (const id of ids) {
    const n = nahoda('misa' + id);
    for (let i = 0; i < naSurovinu; i++) {
      const a = Math.PI * n(), d = Math.sqrt(n());
      kousky.push({ s: podleId[id] || BRAMBORY, x: 200 + Math.cos(a) * d * 148, y: 132 - Math.sin(a) * d * vyska, r: 10 + n() * 4, u: n() * 360, i, hloubka: n() });
    }
  }
  kousky.sort((a, b) => a.hloubka - b.hloubka);
  const majo = ids.includes('majoneza') ? '#FFF0B3' : ids.includes('jogurt') ? '#F7FAFF' : '#F6E3A6';
  const kopec = `<path d="M46 136C70 ${136 - vyska * 1.25} 330 ${136 - vyska * 1.25} 354 136Z" fill="${majo}" stroke="${MODRA}" stroke-width="3"/>`;
  return `<ellipse cx="200" cy="234" rx="120" ry="9" fill="${MODRA}" opacity=".16"/>
    <ellipse cx="200" cy="134" rx="170" ry="16" fill="#DCE3F5" stroke="${MODRA}" stroke-width="5"/>
    ${kopec}${kousky.map(k => kousek(k.s, k.x, k.y, k.r, k.u, k.s.id === nova ? 'padej' : '', k.i * 45)).join('')}
    <path d="M30 134C34 200 96 228 200 228S366 200 370 134C340 152 60 152 30 134Z" fill="#fff" stroke="${MODRA}" stroke-width="5" stroke-linejoin="round"/>
    <path d="M30 134C60 152 340 152 370 134" fill="none" stroke="${MODRA}" stroke-width="10" stroke-linecap="round"/>`;
}
// Stromek ozdobený surovinami, nahoře místo hvězdy vejce.
function stromek() {
  const patro = d => `<path d="${d}" fill="#2E8B57" stroke="${MODRA}" stroke-width="4" stroke-linejoin="round"/>`;
  const retez = d => `<path d="${d}" fill="none" stroke="#FFF0B3" stroke-width="5" stroke-linecap="round"/>`;
  const ozdoby = [['hrasek', 384, 8], ['okurky', 418, 62], ['jablko', 380, 74], ['salam', 452, 146], ['mrkev', 412, 118], ['cibule', 374, 142], ['hrasek', 428, 160], ['hrasek', 442, 78]];
  return `<ellipse cx="400" cy="232" rx="52" ry="8" fill="${MODRA}" opacity=".16"/><rect x="389" y="172" width="22" height="58" rx="3" fill="#8A5A3C" stroke="${MODRA}" stroke-width="4"/>
    ${patro('M400 50L484 168Q400 192 316 168Z')}${retez('M352 128Q404 152 452 122')}${patro('M400 -8L464 88Q400 108 336 88Z')}${retez('M368 48Q404 64 434 42')}${patro('M400 -54L446 18Q400 34 354 18Z')}
    ${ozdoby.map(([id, x, y], i) => kousek(podleId[id], x, y, id === 'hrasek' ? 10 : 11, i * 25)).join('')}${kousek(podleId.vejce, 400, -56, 16, -12)}`;
}
const vybrane = () => oblibene.filter(s => listek.v[s.id]).map(s => s.id);

/* ---------- recept ---------- */
const nazev = id => podleId[id].nazev;
const MIN = 3;
const hotovo = () => vybrane().length >= MIN;
// Seznam se vykreslí jednou, pak se jen přepíná stav tlačítek, aby nepřeskakovala stránka ani fokus.
$('suroviny').innerHTML = `<div class="stitky">${oblibene.map(s => `<button type="button" data-id="${s.id}" style="--p:${podil(s.id).toFixed(2)}">${esc(s.nazev)}</button>`).join('')}</div>`;
function ukazRecept(nova) {
  for (const b of $('suroviny').querySelectorAll('[data-id]')) b.setAttribute('aria-pressed', b.dataset.id in listek.v);
  const n = vybrane().length;
  if (!n) $('reakce').textContent = 'Zatím jen brambory';
  $('dal').innerHTML = hotovo() ? '<a class="hlavni" href="#muj">Vyhodnotit salát</a>' : `<p>Ještě ${MIN - n}</p>`;
  ukazMisu(nova);
}
// Rodina u stolu to okomentuje. Nad vzácnou surovinou se navíc otřese mísa.
function pridej(id) {
  listek.v[id] = 1; zmena();
  const hlaska = HL.suroviny[id] || '';
  $('reakce').textContent = sporne.includes(id) ? `${tym(id, true)} tě vítá. ${hlaska.replace(/^[^.]*\. /, '')}` : hlaska;
  $('misa').classList.remove('otres'); void $('misa').getBoundingClientRect();   // aby se animace spustila znovu
  $('misa').classList.toggle('otres', LISTKU > 0 && podil(id) < .2);
  ukazRecept(id);
}
$('suroviny').addEventListener('click', e => {
  const id = e.target.closest('[data-id]')?.dataset.id;
  if (!id) return;
  if (id in listek.v) { delete listek.v[id]; zmena(); $('reakce').textContent = HL.vyndano; ukazRecept(); } else pridej(id);
});

function ukazMisu(nova) { $('misa').innerHTML = stromek() + kresbaMisy(vybrane(), nova); }

/* ---------- statistika ---------- */
const proc = p => procenta(p) + ' %';
const mala = id => nazev(id).toLowerCase();
const sloupec = (popis, p, max, titulek, barva) => `<li title="${esc(titulek)}"><span>${popis}</span><span class="plocha"><span class="sloupec" style="--p:${max ? p / max : 0}${barva ? `;--b:${barva}` : ''}"></span><span class="hodnota">${proc(p)}</span></span></li>`;
function stavSporu(id) {
  const p = podil(id), rozdil = Math.abs(2 * H[id] - LISTKU), o = rozdil / LISTKU;
  return {
    p, rozdil,
    verdikt: !rozdil ? 'Nerozhodně' : p > .5 ? 'Patří' : 'Nepatří',
    komentar: !rozdil ? 'Přesně napůl. Rozhodne příští hlas.' : o < .02 ? 'O fous. Poražení chtějí přepočítat hlasy.' : o < .1 ? 'Těsně. U stolu se o tom radši nemluví.' : 'Celkem jasný. Zbytek se s tím musí naučit žít.',
    vede: rozdil ? `${tym(id, p > .5)} vede o ${cislo(rozdil)} ${tvar(rozdil, 'recept', 'recepty', 'receptů')}.` : '',
  };
}
function spor(id) {
  const { p, rozdil, verdikt, komentar, vede } = stavSporu(id), dava = id in listek.v;
  const ty = !rozdil ? '' : dava === (p > .5) ? 'Máš za sebou většinu. Doma to nezapomeň připomínat.' : 'Doma radši mlč.';
  const otazka = id === sporne[0] ? `Nejpalčivější otázka národa: patří tam ${mala(id)}?` : nazev(id);
  return `<div class="spor"><h3>${esc(otazka)}</h3><p class="verdikt">${verdikt}</p>
    <div class="pruh" aria-hidden="true"><i class="ano" style="flex:${p}"></i><i class="bez" style="flex:${1 - p}"></i></div>
    <p class="strany-cisla"><span>${tym(id, true)}<br>${proc(p)}</span><span>${tym(id, false)}<br>${100 - procenta(p)} %</span></p>
    <p class="komentar">${komentar}</p>
    <p class="drobne">${vede} Hraješ za <b>${tym(id, dava)}</b>. ${ty}</p></div>`;
}
const radekSuroviny = id => sloupec(esc(nazev(id)) + (id in listek.v ? ' <span class="ty">ty</span>' : ''), podil(id), 1, `${cislo(H[id] || 0)} receptů`, 'var(--ano)');
// Žebříček po pásmech od svornosti k šílenství. Poslední pásmo je dlouhé, tak je sbalené.
function pasma(zebricek) {
  return HL.pasma.map(([od, jmeno], i) => {
    const ids = zebricek.filter(id => podil(id) >= od && (!i || podil(id) < HL.pasma[i - 1][0]));
    const graf = `<ul class="graf">${ids.map(radekSuroviny).join('')}</ul>`;
    return !ids.length ? '' : od ? `<h3 class="pasmo">${esc(jmeno)}</h3>${graf}` : `<details><summary>${esc(jmeno)} (${ids.length})</summary>${graf}</details>`;
  }).join('');
}
function ukazStatistiku() {
  const e = $('s-statistika');
  if (!hotovo()) {
    e.innerHTML = `<h1>Co na to národ</h1><p class="uvod">Nejdřív vyber aspoň ${MIN} suroviny do svého receptu, pak se ti statistika otevře.</p><a class="hlavni" href="#recept">Vybrat suroviny</a>`;
    return;
  }
  if (!LISTKU) { e.innerHTML = '<h1>Co na to národ</h1><p class="uvod">Zatím není z čeho počítat. První recepty se sečtou do dvaceti minut.</p>'; return; }
  const zebricek = S.map(s => s.id).sort((a, b) => podil(b) - podil(a));
  const narodni = narodniRecept(), vetsina = zebricek.filter(id => podil(id) > .5 && podil(id) < NARODNI), cas = window.VYSLEDKY.aktualizovano;
  e.innerHTML = `<h1>Co na to národ</h1>
    <p class="uvod">Sečteno z ${cislo(LISTKU)} receptů${!window.VYSLEDKY.zkusebni && pribylo() ? `, dnes přibylo ${cislo(pribylo())}` : ''}${cas ? `, naposledy ${new Date(cas).toLocaleString('cs-CZ', { day: 'numeric', month: 'numeric', hour: 'numeric', minute: '2-digit' })}` : ''}.</p>
    <div class="blok"><h2>Kvůli tomuhle se u stolu nemluví</h2><p>Tři suroviny, které národ dělí nejblíž půl na půl. Rozhoduje většina, ne kdo víc křičí.</p><div class="trojka">${sporne.map(spor).join('')}</div>
      <h3 class="pasmo">Poslat výsledek poraženým</h3>${tlacitka()}</div>
    <div class="blok narodni"><div><h2>Národní recept</h2><p>Na tomhle se shodne aspoň ${NARODNI * 100} % lidí. Zbytek ať si dá řízek s chlebem.</p><ul><li>Brambory</li>${narodni.map(id => `<li>${esc(nazev(id))}</li>`).join('')}</ul>${vetsina.length ? `<p class="vetsina">Většina přidává taky: ${vetsina.map(mala).map(esc).join(', ')}. Na smíření národa to ale nestačí.</p>` : ''}</div>
      <figure class="misa"><svg viewBox="0 0 400 250" aria-hidden="true">${kresbaMisy(narodni)}</svg></figure></div>
    <div class="blok"><h2>Žebříček surovin</h2><p>Kolik procent lidí surovinu do salátu dává.</p>${pasma(zebricek)}</div>`;
  const s = stavSporu(sporne[0]);
  pripravSdileni({ text: `Patří do bramborovýho salátu ${mala(sporne[0])}? ${s.verdikt}! ${s.vede} Přidej svůj hlas.`, url: WEB, obsah: () => obsahSporu(sporne[0]), jmeno: 'bramborovej-salat-vysledek' });
}

/* ---------- můj salát ---------- */
// Dokud je receptů málo, nedá se poznat, co je vzácné.
const typSalatu = ano => window.vyhodnotSalat(ano, { podil, mala, narodni: narodniRecept(), znamySe: LISTKU >= 200 });
function profil() {
  const ano = vybrane(), v = listek.v;
  const chybi = S.map(s => s.id).filter(id => podil(id) > .5 && !(id in v)).sort((a, b) => podil(b) - podil(a));
  // Shoda se počítá z vlastních surovin a z národního receptu. Ostatní nedává skoro nikdo a jen by číslo nafoukly.
  const porovnani = [...ano.map(podil), ...narodniRecept().filter(id => !(id in v)).map(id => 1 - podil(id))];
  const shoda = LISTKU && hotovo() ? porovnani.reduce((a, b) => a + b, 0) / porovnani.length : null;
  const nej = [...ano].sort((a, b) => podil(a) - podil(b))[0];
  const typ = typSalatu(ano);
  return { ano, chybi, shoda, typ, titul: typ.nazev, kacirstvi: nej && podil(nej) < .5 ? nej : null };
}
// Z deseti hostů jich odejde tolik, kolik chybí do stoprocentní shody.
const odejde = shoda => 10 - Math.round(shoda * 10);
function osud(n) {
  if (!n) return 'Od stolu by neodešel nikdo. Podezřelý.';
  if (n === 10) return 'Od stolu by odešlo všech deset hostů. Zůstal by pes.';
  return `Z deseti hostů by ${['jeden', 'dva', 'tři', 'čtyři', 'pět', 'šest', 'sedm', 'osm', 'devět'][n - 1]} ${tvar(n, 'odešel', 'odešli', 'odešlo')} od stolu.`;
}
function hoste(n) {
  const host = i => {
    const x = 22 + i * 40, pryc = i >= 10 - n;
    return pryc ? `<circle cx="${x}" cy="22" r="16" fill="none" stroke="${MODRA}" stroke-width="2.5" stroke-dasharray="4 5"/>`
      : `<circle cx="${x}" cy="22" r="16" fill="#fff" stroke="${MODRA}" stroke-width="2.5"/><circle cx="${x - 5}" cy="18" r="2" fill="${MODRA}"/><circle cx="${x + 5}" cy="18" r="2" fill="${MODRA}"/><path d="${n > 5 ? `M${x - 6} 29H${x + 6}` : `M${x - 7} 25Q${x} 33 ${x + 7} 25`}" fill="none" stroke="${MODRA}" stroke-width="2.5" stroke-linecap="round"/>`;
  };
  return `<svg class="hoste" viewBox="0 0 404 44" aria-hidden="true">${Array.from({ length: 10 }, (_, i) => host(i)).join('')}</svg>`;
}
function ukazMuj() {
  const p = profil(), k = p.kacirstvi, e = $('s-muj');
  if (!p.ano.length) {
    e.innerHTML = '<h1>Můj salát</h1><p class="uvod">Zatím v něm nic není. Nejdřív vyber, co do něj dáváš.</p><a class="hlavni" href="#recept">Vybrat suroviny</a>';
    return;
  }
  const slova = ids => `<p class="slova">${ids.map(mala).map(esc).join(', ')}</p>`, srovnat = p.shoda !== null;
  e.innerHTML = `<div class="dvasloupce"><div><p class="nadtitul">Tvůj salát je</p><h1>${esc(p.titul)}</h1><div class="udaje">
      <p class="veta">${esc(p.typ.veta)}</p>
      ${srovnat ? `<p class="shoda">Shoda s národem: ${proc(p.shoda)}</p><div>${hoste(odejde(p.shoda))}<p>${osud(odejde(p.shoda))}</p></div>` : ''}
      ${!srovnat || p.typ.exot ? '' : k ? `<p>Největší kacířství: <b>${esc(mala(k))}</b>. V receptu to má jen ${proc(podil(k))} lidí.</p>` : '<p>Žádné kacířství. Všechno to dává i většina ostatních. Trochu nuda, ne?</p>'}
      ${srovnat ? `<div><p>Hraješ za:</p><ul class="tymy">${sporne.map(id => `<li class="${id in listek.v ? 'pro' : ''}">${esc(tym(id, id in listek.v))}</li>`).join('')}</ul></div>` : ''}
    </div><div class="kroky">${hotovo() ? '<a class="hlavni" href="#statistika">Co na to národ</a>' : '<a class="hlavni" href="#recept">Přidat suroviny</a>'}</div>${srovnat ? `<h2 class="pohadat">Pohádat se na sítích</h2>${tlacitka()}` : ''}</div>
    <figure class="misa"><svg viewBox="0 0 400 250" aria-hidden="true">${kresbaMisy(p.ano)}</svg></figure></div>
    ${srovnat && cizi ? souboj(p.ano) : ''}
    <div class="dvojice"><div class="blok"><h2>Dávám</h2><p class="slova">brambory, ${p.ano.map(mala).map(esc).join(', ')}</p></div>${srovnat && p.chybi.length ? `<div class="blok"><h2>Na tohle se tě budou ptát</h2><p>Většina to tam dává, ty ne.</p>${slova(p.chybi)}</div>` : ''}</div>
    <p class="stav"><a href="#recept">Upravit recept</a></p>`;
  if (srovnat) pripravSdileni({ text: `Můj bramborovej salát: ${p.titul}. Hraju za ${tym(sporne[0], sporne[0] in listek.v)}. ${osud(odejde(p.shoda))} Co do něj dáváš ty?`, url: odkazNaSalat(p.ano, p.titul), obsah: obsahSalatu, jmeno: 'muj-bramborovej-salat' });
}
function radkyTextu(slova, max, nejvic) {
  const r = ['']; let i = 0;
  for (; i < slova.length; i++) {
    const kus = slova[i] + (i < slova.length - 1 ? ', ' : '');
    if ((r[r.length - 1] + kus).length > max) { if (r.length === nejvic) break; r.push(''); }
    r[r.length - 1] += kus;
  }
  if (i < slova.length) r[r.length - 1] = r[r.length - 1].replace(/, $/, '') + ` a další (${slova.length - i})`;
  return r;
}
const PISMO = 'font-family="system-ui,Segoe UI,Roboto,sans-serif"';
const napis = (x, y, velikost, tloustka, text, dal = '') => `<text x="${x}" y="${y}" ${PISMO} font-size="${velikost}" font-weight="${tloustka}" fill="${MODRA}" ${dal}>${esc(text)}</text>`;
function obsahSalatu() {
  const p = profil(), suroviny = ['brambory', ...p.ano.map(id => nazev(id).replace(/ \(.*/, '').toLowerCase())];
  return napis(80, 110, 40, 700, `Můj bramborovej salát: ${tym(sporne[0], sporne[0] in listek.v)}`)
    + napis(80, 205, Math.min(88, Math.floor(1560 / p.titul.length)), 900, p.titul, 'letter-spacing="-3"')
    + napis(80, 272, 44, 700, `Shoda s národem: ${proc(p.shoda)}`)
    + `<g transform="translate(140 270) scale(2)">${kresbaMisy(p.ano)}</g>
    <rect x="40" y="790" width="1000" height="450" rx="36" fill="#fff" stroke="${MODRA}" stroke-width="6"/>`
    + napis(80, 866, 40, 800, 'Dávám do něj')
    + radkyTextu(suroviny, 38, 5).map((t, i) => napis(80, 924 + i * 52, 42, 400, t)).join('')
    + napis(80, 1204, 40, 800, osud(odejde(p.shoda)));
}
function obsahSporu(id) {
  const { p, verdikt, komentar, vede } = stavSporu(id), otazka = mala(id) + '?', sirka = 920 * p;
  const vpravo = 'text-anchor="end"';
  return napis(80, 150, 58, 700, 'Patří do bramborovýho salátu')
    + napis(80, 280, Math.min(130, Math.floor(1560 / otazka.length)), 900, otazka, 'letter-spacing="-4"')
    + `<rect x="40" y="350" width="1000" height="860" rx="36" fill="#fff" stroke="${MODRA}" stroke-width="6"/>`
    + napis(76, 590, verdikt.length > 7 ? 160 : 220, 900, verdikt, 'letter-spacing="-8"')
    + `<rect x="80" y="670" width="${sirka - 4}" height="90" rx="12" fill="#00786B"/><rect x="${80 + sirka + 4}" y="670" width="${916 - sirka}" height="90" rx="12" fill="#C9D2EA"/>`
    + napis(80, 830, 42, 800, tym(id, true)) + napis(80, 915, 76, 900, proc(p))
    + napis(1000, 830, 42, 800, tym(id, false), vpravo) + napis(1000, 915, 76, 900, `${100 - procenta(p)} %`, vpravo)
    + napis(80, 1060, 42, 800, komentar) + napis(80, 1125, 42, 400, vede);
}
// Na příspěvek 1080 × 1350, na story 1080 × 1920 se stejným obsahem uprostřed.
async function vytvorObrazek(obsah, story, jmeno) {
  const vyska = story ? 1920 : 1350, img = new Image();
  img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="${vyska}" viewBox="0 0 1080 ${vyska}"><rect width="1080" height="${vyska}" fill="#FFD53D"/><g transform="translate(0 ${(vyska - 1350) / 2})">${obsah()}
    ${napis(540, 1308, 42, 800, 'bramborovejsalat.cz' + (window.VYSLEDKY.zkusebni ? ' (zkušební čísla)' : ''), 'text-anchor="middle"')}</g></svg>`);
  await img.decode();
  const c = document.createElement('canvas'); c.width = 1080; c.height = vyska;
  c.getContext('2d').drawImage(img, 0, 0);
  const b = await new Promise((ok, chyba) => c.toBlob(b => b ? ok(b) : chyba(new Error('prázdný obrázek')), 'image/png'));
  return new File([b], `${jmeno}${story ? '-story' : ''}.png`, { type: 'image/png' });
}

/* ---------- sdílení ---------- */
const WEB = 'https://bramborovejsalat.cz/';
// Salát je celý v odkazu, nikam se neukládá: /salat/klasika-s-jablkem/?s=okurky-majoneza-jablko
// Stránky ve složce salat jsou jen kvůli náhledu na sítích a hned přesměrují sem. Vyrábí je nastroje/nahledy.py.
function odkazNaSalat(ids, titul) {
  const typ = titul.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').match(/[a-z]+/g).join('-');
  return `${WEB}${window.NAHLEDY?.includes(typ) ? `salat/${typ}/` : ''}?s=${ids.join('-')}`;
}
const cizi = (() => {
  const ids = [...new Set((new URLSearchParams(location.search).get('s') || '').split('-'))].filter(id => Object.hasOwn(podleId, id));
  return ids.length >= MIN ? oblibene.map(s => s.id).filter(id => ids.includes(id)) : null;
})();
const umiSdilet = !!navigator.share && matchMedia('(pointer: coarse)').matches;
let sdileni = null;   // co se na otevřené stránce sdílí
const SITE = [
  ['facebook', 'Facebook', (t, u) => `https://www.facebook.com/sharer/sharer.php?u=${u}`],
  ['x', 'X (Twitter)', (t, u) => `https://x.com/intent/post?text=${t}&url=${u}`],
  ['instagram', 'Instagram'],   // z webu převezme jen obrázek
  ['threads', 'Threads', (t, u) => `https://www.threads.net/intent/post?text=${t}&url=${u}`],
  ['whatsapp', 'WhatsApp', (t, u) => `https://wa.me/?text=${t}%20${u}`],
  ['telegram', 'Telegram', (t, u) => `https://t.me/share/url?url=${u}&text=${t}`],
  ['bluesky', 'Bluesky', (t, u) => `https://bsky.app/intent/compose?text=${t}%20${u}`],
];
function tlacitka() {
  return `<div class="stitky sdilet">${SITE.map(([id, jmeno, adresa]) => adresa ? `<a data-sit="${id}" target="_blank" rel="noopener">${jmeno}</a>` : `<button type="button" class="sit" data-sdil="story">${jmeno}</button>`).join('')}
    ${umiSdilet ? '<button type="button" data-sdil="telefon">Další aplikace</button>' : ''}<button type="button" data-sdil="odkaz">Kopírovat odkaz</button><button type="button" data-sdil="obrazek">Stáhnout obrázek</button></div><p class="stav" role="status"></p>`;
}
function pripravSdileni(co) {
  const t = encodeURIComponent(co.text), u = encodeURIComponent(co.url);
  for (const a of document.querySelectorAll('main > section:not([hidden]) [data-sit]')) a.href = SITE.find(([id]) => id === a.dataset.sit)[2](t, u);
  sdileni = co;
  // Na telefonu se obrázek chystá dopředu, protože sdílení se musí otevřít hned po klepnutí.
  if (umiSdilet) { co.obrazek = vytvorObrazek(co.obsah, false, co.jmeno); co.obrazek.catch(() => {}); }
}
function stahni(soubor) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(soubor); a.download = soubor.name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}
async function sdilejTelefonem({ text, url, obrazek }) {
  const soubor = await obrazek.catch(() => null);
  // Některé aplikace u obrázku zahodí odkaz, proto je i v textu.
  if (soubor && navigator.canShare?.({ files: [soubor] })) await navigator.share({ files: [soubor], text: `${text} ${url}` });
  else await navigator.share({ text, url });
}
document.addEventListener('click', async e => {
  const b = e.target.closest('[data-sdil]'); if (!b || !sdileni) return;
  const co = sdileni, stav = b.closest('section').querySelector('.sdilet + .stav');
  const jak = b.dataset.sdil;
  stav.textContent = '';
  try {
    if (jak === 'telefon') await sdilejTelefonem(co);
    else if (jak === 'odkaz') {
      try { await navigator.clipboard.writeText(co.url); stav.textContent = 'Odkaz je zkopírovaný. Vlož ho do rodinný skupiny a vypni si telefon.'; }
      catch { stav.textContent = 'Zkopíruj si ho ručně: ' + co.url; }
    } else {
      const soubor = await vytvorObrazek(co.obsah, jak === 'story', co.jmeno);
      if (umiSdilet && navigator.canShare?.({ files: [soubor] })) await navigator.share({ files: [soubor] });
      else { stahni(soubor); stav.textContent = jak === 'story' ? 'Obrázek na story máš ve stažených souborech. Instagram si ho z webu sám nevezme, nahraj ho tam ručně.' : 'Obrázek máš ve stažených souborech.'; }
    }
  } catch (chyba) {
    if (chyba.name !== 'AbortError') stav.textContent = 'Tohle se nepovedlo. Zkus zkopírovat odkaz.';
  }
});

/* ---------- souboj s tím, kdo poslal odkaz ---------- */
const seznam = ids => esc(ids.map(mala).join(', '));
function pozvanka() {
  $('pozvanka').hidden = !cizi;
  if (cizi) $('pozvanka').innerHTML = `<h2>Přišel ti salát: ${esc(typSalatu(cizi).nazev)}</h2><p>Slož vlastní a uvidíš, jestli spolu vydržíte u stolu.</p>`;
}
function souboj(moje) {
  const spolu = moje.filter(id => cizi.includes(id)), jenJa = moje.filter(id => !cizi.includes(id)), jenOni = cizi.filter(id => !moje.includes(id));
  const shoda = spolu.length / (spolu.length + jenJa.length + jenOni.length), zapasy = sporne.filter(id => moje.includes(id) !== cizi.includes(id));
  const verdikt = shoda === 1 ? 'Stejný do puntíku. Buď jste rodina, nebo je to tvůj vlastní odkaz.' : shoda >= .6 ? 'Vydržíte spolu celý večer.' : shoda >= .35 ? 'Vydržíte spolu tak do dezertu.' : 'Radši ať si každý přinese vlastní mísu.';
  return `<div class="blok"><h2>Ty × ten, kdo ti to poslal</h2><p class="komentar">${verdikt}</p><p>Shodnete se z ${procenta(shoda)} %.</p>
    ${zapasy.length ? `<ul class="zapasy">${zapasy.map(id => `<li>${esc(tym(id, moje.includes(id)))} × ${esc(tym(id, cizi.includes(id)))}</li>`).join('')}</ul>` : ''}
    ${jenJa.length ? `<p><b>Jen ty:</b> ${seznam(jenJa)}</p>` : ''}${jenOni.length ? `<p><b>Jen protistrana:</b> ${seznam(jenOni)}</p>` : ''}</div>`;
}

/* ---------- přepínání stránek ---------- */
function stranka() {
  const id = ['recept', 'statistika', 'muj'].includes(location.hash.slice(1)) ? location.hash.slice(1) : 'recept';
  for (const s of document.querySelectorAll('main > section')) s.hidden = s.id !== 's-' + id;
  for (const a of document.querySelectorAll('nav a')) a.hash === '#' + id ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current');
  if (id === 'recept') ukazRecept();
  if (id === 'statistika') ukazStatistiku();
  if (id === 'muj') ukazMuj();
  scrollTo(0, 0);
}
addEventListener('hashchange', stranka);
pozvanka();
$('zkusebni').hidden = !window.VYSLEDKY.zkusebni;
$('pocet').hidden = window.VYSLEDKY.zkusebni || !LISTKU;
$('pocet').textContent = `Už máme ${cislo(LISTKU)} ${tvar(LISTKU, 'recept', 'recepty', 'receptů')}.`;
if (window.VYSLEDKY.skutecnych >= 0) $('zkusebni').textContent = `Čísla jsou zatím vymyšlená. Skutečná začnou od 20 receptů, teď jich je ${window.VYSLEDKY.skutecnych}.`;
stranka();
if (NASTAVENI.klic && listek.ceka) naplanuj(1000);
})();
