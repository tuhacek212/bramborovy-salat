# Co zbývá do ostrého spuštění

V projektu nejsou žádné tajné klíče a nic se nikam nevkládá. Klíč v `data/nastaveni.js` je veřejný, jen určuje projekt.

## Hotovo
- **Firebase** `brsalat-46fa3` (tarif Spark, zdarma): Firestore ve Frankfurtu, anonymní přihlášení, pravidla z `firestore.rules`, vypnutý index na poli `t`.
- **GitHub:** veřejný repozitář, web se po nahrání do větve `main` sám zveřejní.
- **Přepočet:** GitHub se do Google Cloudu hlásí bez klíče (Workload Identity Federation, fond `github`). Smí jen číst databázi
  a pustí to jen větev `main` tohoto repozitáře. Zapíná a vypíná se proměnnou `PREPOCET` (Settings, Secrets and variables, Actions, Variables).

## Zbývá: doména u Wedosu
1. V DNS domény `bramborovejsalat.cz` nastavit čtyři záznamy A pro kořen domény: `185.199.108.153`, `185.199.109.153`, `185.199.110.153`, `185.199.111.153`.
2. Záznam CNAME `www` na `tuhacek212.github.io`. Ostatní záznamy A, AAAA a CNAME pro kořen a `www` smazat, poštovní (MX, TXT) nechat.
3. Na GitHubu v Settings, Pages nastavit vlastní doménu a po vydání certifikátu zapnout Enforce HTTPS.

## Údržba
- **Po změně surovin:** doplnit `data/suroviny.js` i `firestore.rules`, pravidla publikovat ve Firebase (Firestore, Rules) a spustit `python testy/test_pravidla.py`.
- **Limity zdarma:** 20 000 uložených hlasů denně. Nad to se hlasy nezapíšou, prohlížeč to zkouší dál. Před velkou kampaní zapnout placený tarif Blaze a upozornění na útratu.
- **Mobilní sítě:** Firebase povolí 100 nových anonymních účtů za hodinu z jedné IP adresy. Před kampaní limit zvýšit (Authentication, Settings).
- **Vypnutí hlasování:** v `data/nastaveni.js` nastavit `klic: ''`.
