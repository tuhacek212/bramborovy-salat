# Provoz webu

V projektu nejsou žádné tajné klíče a nic se nikam nevkládá. Klíč v `data/nastaveni.js` je veřejný, jen určuje projekt.

## Hotovo
- **Firebase** `brsalat-46fa3` (tarif Spark, zdarma): Firestore ve Frankfurtu, anonymní přihlášení, pravidla z `firestore.rules`, vypnutý index na poli `t`.
- **GitHub:** veřejný repozitář, web se po nahrání do větve `main` sám zveřejní.
- **Přepočet:** GitHub se do Google Cloudu hlásí bez klíče (Workload Identity Federation, fond `github`). Smí jen číst databázi
  a pustí to jen větev `main` tohoto repozitáře. Zapíná a vypíná se proměnnou `PREPOCET` (Settings, Secrets and variables, Actions, Variables).

- **Doména** `bramborovejsalat.cz`: v DNS u Wedosu čtyři záznamy A (`185.199.108.153` až `185.199.111.153`), dva AAAA (`2606:50c0:8000::153`, `2606:50c0:8001::153`)
  a CNAME `www` na `tuhacek212.github.io`. Certifikát i HTTPS obstarává GitHub. Kdyby web najednou hlásil chybu 508, vrátil Wedos do DNS adresy své ochrany (185.8.237.x).

## Údržba
- **Kolik lidí hlasovalo:** do 20 receptů je počet v horním pruhu webu, potom pod hlavní otázkou a ve statistice (i s denním přírůstkem). Počty po dnech jsou v `data/vysledky.js` na webu, položka `prubeh`.
- **Přepočet hned:** GitHub, Actions, „Web a přepočet výsledků“, Run workflow. Sám běží po čtvrthodině, GitHub ho ale může zdržet.
- **Po změně surovin:** doplnit `data/suroviny.js` i `firestore.rules`, pravidla publikovat ve Firebase (Firestore, Rules) a spustit `python testy/test_pravidla.py`.
- **Limity zdarma:** 20 000 uložených hlasů denně. Nad to se hlasy nezapíšou, prohlížeč to zkouší dál. Před velkou kampaní zapnout placený tarif Blaze a upozornění na útratu.
- **Mobilní sítě:** Firebase povolí 100 nových anonymních účtů za hodinu z jedné IP adresy. Před kampaní limit zvýšit (Authentication, Settings).
- **Vypnutí hlasování:** v `data/nastaveni.js` nastavit `klic: ''`.
