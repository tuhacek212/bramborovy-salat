# Co zbývá do ostrého spuštění

Tajné klíče vkládej jen do uvedených políček. Nikdy je nedávej do souborů projektu ani do chatu.

## 1. Cloudflare a doména
1. Do účtu s Rychlopočty přidej `bramborovejsalat.cz`, tarif Free.
2. U Wedosu přepiš DNS servery domény na dva, které Cloudflare ukáže. Teď jsou tam servery Wedosu.
3. V části Turnstile založ widget pro `bramborovejsalat.cz`, režim Managed. Vzniknou dva klíče:
   veřejný patří do `data/nastaveni.js`, tajný do Workeru (krok 4).

## 2. Firebase
1. Založ nový projekt, například `bramborovejsalat`, a v něm Firestore v evropském regionu, v produkčním režimu.
2. Pravidla z `firestore.rules` vlož do záložky Rules. Zakazují přístup všem kromě servisních účtů.
3. Pro pole `t` v kolekcích `listky` a `karantena` přidej výjimku z indexování.
4. V Google Cloud (IAM, Service accounts) založ dva účty a ke každému klíč JSON:
   - `brana`, role Cloud Datastore User,
   - `prepocet`, role Cloud Datastore Viewer.
5. ID projektu patří do `worker/wrangler.toml` (řádek `PROJEKT`).

## 3. GitHub
1. Veřejný repozitář `bramborovy-salat`, ve kterém bude tento projekt.
2. Settings, Pages: zdroj GitHub Actions, vlastní doména `bramborovejsalat.cz`.
3. Teprve potom v Cloudflare DNS: CNAME `@` na `tuhacek212.github.io`. Nejdřív bez proxy, dokud GitHub nevydá certifikát, pak zapnout proxy
   a v SSL/TLS nastavit režim Full (strict).
4. Settings, Secrets, Actions: `GOOGLE_UCET` (klíč účtu `prepocet`), `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`.

## 4. Brána
1. V Actions spusť „Nasazení brány“.
2. V Cloudflare u Workeru `bramborovejsalat-api` přidej tři tajné hodnoty (Settings, Variables and Secrets):
   - `TAJEMSTVI`: náhodný text, aspoň 40 znaků. Po spuštění už ho neměnit, jinak všichni přijdou o svůj lístek.
   - `TURNSTILE_TAJNY`: tajný klíč widgetu.
   - `GOOGLE_UCET`: klíč účtu `brana`.

## 5. Zapnutí
1. V `data/nastaveni.js` nastavit `api: true` a doplnit veřejný klíč Turnstile.
2. Zkouška: hlas z telefonu i počítače, znovu načíst stránku, změnit hlas, počkat na přepočet.
3. V Cloudflare přidat hlavičky `Strict-Transport-Security`, `X-Frame-Options: DENY` a `X-Content-Type-Options: nosniff`.
4. Ve Firebase nastavit upozornění na útratu, pokud se zapne placený tarif.

## Kontrola karantény
Z jedné IP adresy se denně rovnou započítá 30 nových lístků, další jdou do kolekce `karantena`. Přepočet vypisuje, kolik jich tam je.
Mobilní operátoři a velké firmy mají za jednou adresou hodně lidí, takže před Vánoci je potřeba limit `NOVYCH_NA_IP` zvýšit
nebo oprávněné lístky přesunout do `listky`.
