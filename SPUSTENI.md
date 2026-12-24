# Co zbývá do ostrého spuštění

Tajné klíče vkládej jen do uvedených políček. Nikdy je nedávej do souborů projektu ani do chatu.

## 1. Cloudflare a doména
1. Do účtu s Rychlopočty přidej `bramborovejsalat.cz`, tarif Free.
2. U Wedosu přepiš DNS servery domény na dva, které Cloudflare ukáže. Teď jsou tam servery Wedosu.
3. V části Turnstile založ widget pro `bramborovejsalat.cz`, režim Managed. Vzniknou dva klíče:
   veřejný patří do `data/nastaveni.js`, tajný do Workeru (krok 4).

## 2. Firebase
Hotovo: projekt `brsalat-46fa3` (tarif Spark, zdarma), Firestore ve Frankfurtu, pravidla nepustí zvenku nikoho, vypnutý index na poli `t`.

Hotové jsou i dva servisní účty: `brana` (Cloud Datastore User) a `prepocet` (Cloud Datastore Viewer). Ke každému existuje jeden klíč JSON,
který má u sebe jen správce. Do GitHubu a Cloudflare se vkládají až při zapnutí, jinak by přepočet nahradil zkušební čísla prázdnými.

## 3. GitHub
Hotovo: veřejný repozitář a zkušební web na https://tuhacek212.github.io/bramborovy-salat/. Po každém nahrání se sám aktualizuje.

Zbývá:
1. Settings, Pages: vlastní doména `bramborovejsalat.cz`.
2. Teprve potom v Cloudflare DNS: CNAME `@` na `tuhacek212.github.io`. Nejdřív bez proxy, dokud GitHub nevydá certifikát, pak zapnout proxy
   a v SSL/TLS nastavit režim Full (strict).
3. Settings, Secrets, Actions: `GOOGLE_UCET` (klíč účtu `prepocet`), `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`.
4. Tamtéž v záložce Variables: `PREPOCET` = `ano`. Tím se zapne přepočet každých 20 minut.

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
