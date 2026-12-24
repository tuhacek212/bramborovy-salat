// Otevřít testy/salaty.html v prohlížeči.
const VZACNE = { ananas: .02, chia: .03, mango: .007, tunak: .001, olej: .01, vyvar: .04, sojaneza: .03 };
const NARODNI = ['okurky', 'majoneza', 'vejce', 'mrkev', 'cibule', 'horcice', 'hrasek', 'jablko'];
const jmena = Object.fromEntries(SUROVINY.map(s => [s.id, s.nazev.toLowerCase()]));
const typ = (t, znamySe = true) => vyhodnotSalat(t.split(' ').filter(Boolean), { podil: id => VZACNE[id] ?? .3, mala: id => jmena[id], narodni: NARODNI, znamySe });
const Z = 'okurky majoneza cibule mrkev ', K = Z + 'vejce horcice ';
const ocekavam = [
  ['okurky majoneza', 'Salát v přípravě'], [Z, 'Jednoduchá klasika'], [Z + 'hrasek celer lak', 'Jednoduchá klasika'],
  [Z + 'horcice', 'Klasika bez vajec'], [K, 'Klasika bez hádek'], [K + 'hrasek', 'Klasika s hráškem'], [K + 'jablko', 'Klasika s jablkem'],
  [K + 'salam', 'Klasika se salámem'],
  [K + 'hrasek salam', 'Hrášek i salám'], [K + 'jablko salam', 'Jablko i salám'],
  [Z + 'vejce hrasek jablko', 'Jablko i hrášek'], [K + 'hrasek jablko', 'Hlas národa'], [K + 'hrasek jablko salam', 'Plná palba'],
  [K + 'hrasek salam sunka', 'Uzenářství'], [K + 'kecup hrasek', 'Kečupový rebel'], ['majoneza vejce salam', 'Zelenina? Ne, díky'],
  ['okurky cibule vejce', 'Nasucho'], ['okurky cibule vejce jogurt', 'Jogurtový disent'], ['okurky cibule olej', 'Vídeňák'],
  ['okurky cibule hrasek sojaneza', 'Veganská klasika'], [K + 'ananas', 'Exot'], [K + 'ananas chia mango', 'Kulinářská anarchie'],
  [K + 'hrasek jablko salam celer lak petrzel ocet cukr worcester kren paprika', 'Co dům dal'],
];
for (const [id, i, s] of [['sunka', 'šunka', 'se šunkou'], ['uzene', 'uzené', 's uzeným'], ['slanina', 'slanina', 'se slaninou'], ['parek', 'párek', 's párkem']])
  ocekavam.push([K + 'hrasek ' + id, 'Hrášek i ' + i], [K + 'jablko ' + id, 'Jablko i ' + i], [K + id, 'Klasika ' + s]);
const radky = ocekavam.map(([s, o]) => { const v = typ(s); return `${v.nazev === o && v.veta ? 'OK   ' : 'CHYBA'} ${o}${v.nazev === o ? '' : ' × vyšlo: ' + v.nazev}\n        ${v.veta}`; });
const malo = typ(K + 'ananas', false).nazev;   // na začátku ankety se Exot nerozdává
radky.push(`${malo !== 'Exot' ? 'OK   ' : 'CHYBA'} málo receptů: ${malo}`);
document.getElementById('v').textContent = `${radky.filter(r => r.startsWith('OK')).length} z ${radky.length}\n` + radky.join('\n');
