# Bramborový salát: plán

Webová anketa, kde Češi jednou provždy rozhodnou, co do bramborového salátu patří. Stav k 24. 12. 2026.
Web i zabezpečení jsou napsané a otestované na počítači, zatím nejsou zveřejněné. Zbývající kroky jsou v `SPUSTENI.md`.

## 1. V kostce

- **Cíl:** statistika o tom, co Češi dávají do bramborového salátu.
- **Recept:** na úvodní stránce je celý seznam surovin a člověk vybere, co do salátu dává. Bez limitu počtu a bez registrace.
- **Bez nesmyslů:** projdou jen schválené suroviny. Lidé jen klikají, volný text se nikam nepíše ani neposílá.
- **Technika:** statický web na GitHub Pages, malá kontrolní brána na Cloudflare, hlasy ve Firestore, výsledky přepočítané každých 20 minut.
- **Doména:** bramborovejsalat.cz (koupená 24. 12. 2026 u Wedosu).
- **Termín:** zkušební verze hned, hlavní kampaň od konce listopadu 2027.

## 2. Hlasovací systém

Schvalovací hlasování (approval voting): každý vybere libovolný počet surovin, každá dostane nejvýš jeden hlas.
Minusové body jsou zrušené (rozhodnutí 24. 12. 2026). Co člověk nevybral, to do salátu nedává.

- **Podíl** = v kolika procentech receptů surovina je. Celý seznam vidí každý, takže se počítá ze všech receptů.
- **Verdikt:** nad 50 % patří, pod 50 % nepatří.
- **Týmy:** u nejspornějších surovin hraje každý za tým (Tým jablkář × Tým bez jablka). Nejpalčivější je ta nejblíž polovině. Než přijdou hlasy, je to jablko: v průzkumu STEM/MARK ho odmítlo 55 % lidí.
- **Národní recept:** jen suroviny, které dává aspoň 80 % lidí. Co má 50 až 80 %, ukazuje web pod ním jako „většina přidává taky“.
- **Největší hádky:** tři suroviny nejblíž polovině. Vycházejí z hlasů, správce je neurčuje.

Jde o anketu, ne o reprezentativní průzkum.

## 3. Stránky

Web si z celé hádky dělá legraci: rodina u stolu komentuje každou surovinu a vyhodnocení ukáže, kolik hostů z deseti by odešlo. Čísla zůstávají poctivá, vtipy jsou jen kolem nich. Všechny jsou v `data/hlasky.js` a `data/salaty.js`.

1. **Můj recept:** 65 surovin seřazených podle oblíbenosti. Brambory, sůl a pepř jsou základ, který je v salátu vždy a nehlasuje se o něm. Čím oblíbenější surovina, tím větší tlačítko.
2. **Statistika:** největší hádky, národní recept, žebříček všech surovin. Otevře se po výběru tří surovin.
3. **Můj salát:** vyhodnocení na konec. Salát dostane název (Jednoduchá klasika, Klasika s jablkem, Hrášek i salám, Exot a další), k tomu shoda s národem, největší kacířství a obrázek ke sdílení. Názvy a pravidla jsou v `data/salaty.js`.

**Sdílení:** Facebook, X, Instagram (obrázek na story), Threads, WhatsApp, Telegram, Bluesky, na mobilu i ostatní aplikace. Odkaz nese celý salát (`?s=okurky-majoneza-jablko`), nic se neukládá. Kdo ho otevře, složí si vlastní a uvidí souboj týmů. Každý typ salátu má ve složce `salat` stránku s vlastním náhledem pro sítě. Po změně názvů v `data/salaty.js` je potřeba náhledy znovu vyrobit: `python nastroje/nahledy.py`.

Později: kraj (Morava proti Čechám), vývoj v čase, cibule syrová nebo spařená.

## 4. Technika bez vlastního serveru

```
prohlížeč ── stránka a vysledky.js ──> Cloudflare ──> GitHub Pages
prohlížeč ── /api/listek ────────────> Cloudflare Worker (brána) ──> Firestore
GitHub Actions každých 20 min ── sečte lístky ──> nový vysledky.js
```

- **Jeden lístek = jeden dokument** se všemi hlasy. Změna názoru ho přepíše, nic se nepočítá dvakrát.
- **Výsledky nikdo nečte z databáze.** Návštěvníci stahují hotový soubor.
- **Součty** dělají dotazy `count()`, účtované jako 1 čtení na 1 000 záznamů.
- Hlasy se posílají až po pauze v klikání. Při výpadku počkají v prohlížeči.

### Zabezpečení: jeden hlas bez registrace

Stoprocentně to bez ověření totožnosti nejde. Kdo si vezme jiný telefon nebo smaže cookies, dostane nový lístek.
Cílem je, aby běžný člověk měl jeden lístek a podvod ve velkém se nevyplatil.

| Vrstva | Co dělá |
|---|---|
| Podepsaná cookie | Zařízení má jeden lístek. Cookie nejde přečíst skriptem na stránce ani padělat. |
| Cloudflare Turnstile | Nový lístek vznikne jen po ověření, že nejde o robota. Každé ověření platí jednou. |
| Limit na IP adresu | Od 31. nového lístku za den z jedné adresy jdou další do karantény a nepočítají se, dokud je někdo nezkontroluje. |
| Zavřená databáze | Z prohlížeče se do ní nedostane nikdo, zapisuje jen brána. |
| Kontrola obsahu | Projdou jen známé suroviny a jeden hlas na každou, a to jen z našeho webu. |
| Zpětná oprava | Podvodné lístky lze smazat a příští přepočet výsledky opraví. |

**Proč ne přísněji:** limit jeden hlas na IP adresu by vyřadil rodiny i zákazníky mobilních operátorů. Otisk zařízení je sporný kvůli
soukromí a stejné iPhony by splývaly. SMS nebo přihlášení přes Google je fakticky registrace.

**Soukromí:** IP adresa se neukládá, jen její otisk, který se každý den mění a do dvou dnů se smaže.

### Vejde se tam celé Česko?

Hrubý odhad: na člověka 4 zápisy, 4 dotazy na bránu a 15 zmíněných surovin.
Ceny databáze jsou podle základního regionu v ceníku, evropský může být dražší.

| Hlasujících | Zápisy celkem | Přepočty za den | Brána |
|---|---|---|---|
| 10 tisíc | zdarma při nejvýš 5 tisících nových lidí denně | zdarma | zdarma |
| 100 tisíc | asi $0,4 | pod $0,1 | zdarma při nejvýš 25 tisících lidí denně, jinak $5 měsíčně |
| 1 milion | asi $4 | asi $0,4 | $5 měsíčně |
| 10 milionů | asi $36 | asi $4 | asi $14 |

| Riziko | Co s ním |
|---|---|
| Mobilní operátoři mají za jednou IP spoustu lidí a jejich lístky spadnou do karantény. | Sledovat karanténu, před Vánoci zvýšit limit. |
| V prosinci dojdou bezplatné limity. | Před kampaní zapnout placené tarify a upozornění na útratu. |
| GitHub Pages má měkký limit 100 GB měsíčně. | Web má i s daty asi 60 kB a soubory bude držet mezipaměť Cloudflare. |
| Plánované úlohy GitHubu se zpožďují a po 60 dnech bez aktivity ve veřejném repozitáři vypnou. | Po pauze úlohu znovu zapnout. |
| Dotaz `count()` musí skončit do 60 sekund. | Před kampaní zátěžový test, případně počítat po částech. |

## 5. Domény

Ověřeno 24. 12. 2026 v registru CZ.NIC. Volná doména může kdykoli zmizet.

| Doména | Stav | Poznámka |
|---|---|---|
| patridosalatu.cz | volná | Sama je otázkou i odpovědí. |
| dosalatu.cz | volná | Nejkratší, dobře se říká nahlas. |
| copatridosalatu.cz | volná | Přesně to, co lidé hledají, ale delší. |
| **bramborovejsalat.cz** | **naše** | Hovorová a zapamatovatelná. Pozor na záměnu s obsazenou bramborovysalat.cz, na plakátech a v médiích zdůrazňovat „bramborovEJ“. |
| salatokracie.cz, bramborokracie.cz | volné | Vtipné, ale bez vysvětlení nejasné. |
| salat21.cz | volná | Odkaz na D21, nedoporučuji kvůli možné záměně s cizí značkou. |
| bramborovysalat.com, bramborovysalat.eu | .com volná, .eu nejspíš volná (ověřeno jen přes DNS) | Pro české publikum slabší než .cz. |
| bramborovysalat.cz, bramborovy-salat.cz | obsazené | |

## 6. Postup

1. ~~Rešerše, seznam surovin, doména~~ hotovo.
2. ~~Web, brána, přepočet a jejich testy~~ hotovo.
3. Účty a klíče podle `SPUSTENI.md`, zveřejnění na GitHubu.
4. Zkouška s rodinou a známými, oprava seznamu surovin.
5. Zátěžový test a placené tarify (listopad 2027).
6. Kampaň 2027: oslovit média kolem 1. prosince, špička přijde 20.–24. 12. Po Vánocích článek s výsledky.

## 7. Jak spustit a otestovat u sebe

- Web: dvojklik na `index.html`.
- Testy brány: v této složce `python -m http.server 8791 --bind 127.0.0.1` a otevřít `http://127.0.0.1:8791/testy/worker.html`.
- Test přepočtu: `python testy/test_prepocet.py`.
- Nová surovina: řádek v `data/suroviny.js`, potom znovu nasadit bránu.

## Zdroje k technice

- Firestore, ceny: https://cloud.google.com/firestore/pricing
- Firestore, `count()`: https://firebase.google.com/docs/firestore/query-data/aggregation-queries
- Workers, limity: https://developers.cloudflare.com/workers/platform/limits/
- Workers, ceny: https://developers.cloudflare.com/workers/platform/pricing/
- Turnstile, tarify: https://developers.cloudflare.com/turnstile/plans/
- GitHub Pages, limity: https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits
- D21: https://en.wikipedia.org/wiki/D21_%E2%80%93_Jane%C4%8Dek_method
- Schvalovací hlasování: https://en.wikipedia.org/wiki/Approval_voting
