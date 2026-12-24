// Vyhodnocení salátu. Pravidla se zkoušejí odshora, platí první, které sedne. Názvy a věty jdou volně měnit.
// ano = vybrané suroviny, podil(id) = v jaké části receptů surovina je, mala(id) = název malými písmeny,
// narodni = suroviny z národního receptu (dává je aspoň 80 % lidí),
// znamySe = už je dost receptů na to, aby šlo říct, co je vzácné a co běžné.
globalThis.vyhodnotSalat = (ano, { podil, mala, narodni, znamySe }) => {
  const ma = id => ano.includes(id), nektera = ids => ids.some(ma), jen = ids => ano.every(id => ids.includes(id));
  const vyjmenuj = ids => ids.length < 2 ? ids.join('') : ids.slice(0, -1).join(', ') + ' a ' + ids.at(-1);

  const MASO = { salam: ['salám', 'se salámem'], sunka: ['šunka', 'se šunkou'], uzene: ['uzené', 's uzeným'], slanina: ['slanina', 'se slaninou'], parek: ['párek', 's párkem'] };
  const ZELENINA = ['okurky', 'mrkev', 'cibule', 'celer', 'petrzel', 'hrasek'];
  const JINA_ZELENINA = ['paprika', 'kukurice', 'fazole', 'cuketa', 'redkvicky', 'repa', 'kedlubna', 'porek', 'zeli', 'rajcata', 'avokado', 'houby'];
  const MISTO_MAJONEZY = ['sojaneza', 'olej', 'vyvar'];   // vzácné, ale mají vlastní název, ne Exota
  const ZALIVKA = ['majoneza', 'tatarka', 'jogurt', 'smetana', ...MISTO_MAJONEZY];
  const ZE_ZVIRAT = ['majoneza', 'tatarka', 'jogurt', 'smetana', 'slehacka', 'vejce', 'worcester', 'vyvar', 'med', 'balkan', 'niva', 'syr', 'syrecky', 'tunak', 'kyselaryba', 'krevety', 'sardinky', ...Object.keys(MASO)];

  const vzacne = znamySe ? ano.filter(id => podil(id) < .05 && !MISTO_MAJONEZY.includes(id)).sort((a, b) => podil(a) - podil(b)) : [];
  const maso = Object.keys(MASO).filter(ma), [m, sMasem] = MASO[maso[0]] || [];
  const jablko = ma('jablko'), hrasek = ma('hrasek');
  const typ = (nazev, veta, exot = false) => ({ nazev, veta, exot });

  if (ano.length < 3) return typ('Salát v přípravě', 'Přidej aspoň tři suroviny a vyhodnotíme ho.');
  if (znamySe && jen(narodni) && ano.length === narodni.length) return typ('Hlas národa', 'Přesně podle národního receptu. Babička slzí dojetím.');
  if (vzacne.length >= 3) return typ('Kulinářská anarchie', `Tohle skoro nikdo jiný nedává: ${vyjmenuj(vzacne.map(mala))}.`, true);
  if (vzacne.length) {
    const p = Math.round(podil(vzacne[0]) * 100);
    return typ('Exot', `Tvoje specialita: ${mala(vzacne[0])}. ${p ? `V receptu to má jen ${p} % lidí.` : 'V receptu to nemá skoro nikdo jiný.'}`, true);
  }
  if (ano.length >= 16) return typ('Co dům dal', `${ano.length} surovin v jedné míse. Brambory se tam ještě vešly?`);
  if (ma('sojaneza') && !nektera(ZE_ZVIRAT)) return typ('Veganská klasika', 'Žádné zvíře k tomuhle salátu nepřišlo.');
  if (!ma('majoneza') && nektera(['olej', 'vyvar'])) return typ('Vídeňák', 'Bez majonézy, zato s vývarem nebo olejem. Takhle se dělá ve Vídni.');
  if (ma('jogurt') && !ma('majoneza')) return typ('Jogurtový disent', 'Jogurt místo majonézy. Babička o tom radši nemusí vědět.');
  if (!nektera(ZALIVKA)) return typ('Nasucho', 'Bez majonézy a bez čehokoli místo ní.');
  if (!nektera([...ZELENINA, ...JINA_ZELENINA, 'jablko'])) return typ('Zelenina? Ne, díky', 'V míse není ani kousek zeleniny.');
  if (ma('kecup')) return typ('Kečupový rebel', 'Kečup v bramborovým salátu. Tohle u stolu neprojde bez řečí.');
  if (maso.length >= 2) return typ('Uzenářství', `V jedné míse se sešly: ${vyjmenuj(maso.map(id => MASO[id][0]))}.`);
  if (jablko && hrasek && m) return typ('Plná palba', `Jablko, hrášek i ${m}. Ty se nehádáš, ty dáváš všechno.`);
  if (hrasek && m) return typ(`Hrášek i ${m}`, 'A jablko nech na štrúdl.');
  if (jablko && m) return typ(`Jablko i ${m}`, 'Sladký se slaným, a hrášek nikde.');
  if (jablko && hrasek) return typ('Jablko i hrášek', 'Obojí ano, uzeninu ne.');
  if (jablko) return typ('Klasika s jablkem', 'Trocha kyselosti ještě nikoho nezabila.');
  if (m) return typ(`Klasika ${sMasem}`, 'Bez masa by to byla jen příloha.');
  if (jen([...ZELENINA, 'lak', 'majoneza'])) return typ('Jednoduchá klasika', 'Zelenina, majonéza, sůl a pepř. Víc není potřeba.');
  if (!ma('vejce')) return typ('Klasika bez vajec', 'Vejce tentokrát zůstala v lednici.');
  if (hrasek) return typ('Klasika s hráškem', 'Bez jablka a bez masa. Hrášek stačí.');
  return typ('Klasika bez hádek', 'Žádné jablko, hrášek ani maso. U tvýho stolu bude klid.');
};
