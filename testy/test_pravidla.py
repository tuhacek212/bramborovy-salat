"""Ověří publikovaná pravidla na skutečné databázi. Založí dva anonymní účty a na konci je i s lístky smaže."""
import json, pathlib, re, time, urllib.error, urllib.request
K = pathlib.Path(__file__).resolve().parent.parent
def cti(f): return (K / f).read_text(encoding='utf-8')
klic, projekt = (re.search(p + r": '([^']+)'", cti('data/nastaveni.js'))[1] for p in ('klic', 'projekt'))
DOK = f'projects/{projekt}/databases/(default)/documents'; FS = 'https://firestore.googleapis.com/v1/'
UCTY = 'https://identitytoolkit.googleapis.com/v1/accounts:'
def posli(url, telo=None, token=None):
    h = {'content-type': 'application/json'} | ({'authorization': 'Bearer ' + token} if token else {})
    try:
        with urllib.request.urlopen(urllib.request.Request(url, None if telo is None else json.dumps(telo).encode(), h), timeout=30) as r: return r.status, json.load(r)
    except urllib.error.HTTPError as e: return e.code, e.read().decode()
def ucet():
    kod, d = posli(UCTY + 'signUp?key=' + klic, {'returnSecureToken': True}); assert kod == 200, d
    return d['localId'], d['idToken']
def zapis(id, token, suroviny, hodnota={'integerValue': '1'}, cas=True, navic={}, kolekce='listky'):
    w = {'update': {'name': f'{DOK}/{kolekce}/{id}', 'fields': {'v': {'mapValue': {'fields': {s: hodnota for s in suroviny}}}, **navic}}}
    if cas: w['updateTransforms'] = [{'fieldPath': 't', 'setToServerValue': 'REQUEST_TIME'}]
    return posli(f'{FS}{DOK}:commit', {'writes': [w]}, token)[0]
def smaz(id, token): return posli(f'{FS}{DOK}:commit', {'writes': [{'delete': f'{DOK}/listky/{id}'}]}, token)[0]
chyb = 0
def over(co, mam, chci):
    global chyb; chyb += mam != chci; print('OK ' if mam == chci else 'CHYBA', co, mam)
vse = re.findall(r'"id": "([a-z]+)"', cti('data/suroviny.js'))
over('seznam v pravidlech sedí', re.findall(r"'([a-z]+)'", re.search(r'return \[(.*?)\]', cti('firestore.rules'), re.S)[1]) == vse, True)
(a, ta), (b, tb) = ucet(), ucet(); T = ['vejce', 'mrkev', 'jablko']
try:
    over('bez účtu', zapis(a, None, T), 403)
    over('cizí lístek', zapis(b, ta, T), 403)
    over('dvě suroviny', zapis(a, ta, T[:2]), 403)
    over('neznámá surovina', zapis(a, ta, T + ['beton']), 403)
    over('hodnota 100', zapis(a, ta, T, {'integerValue': '100'}), 403)
    over('text místo čísla', zapis(a, ta, T, {'stringValue': '1'}), 403)
    over('pole navíc', zapis(a, ta, T, navic={'x': {'stringValue': 'x'}}), 403)
    over('bez času', zapis(a, ta, T, cas=False), 403)
    over('jiná kolekce', zapis(a, ta, T, kolekce='jine'), 403)
    over('platný lístek', zapis(a, ta, T), 200)
    over('změna hned poté', zapis(a, ta, T + ['okurky']), 403)
    time.sleep(3)
    over('změna po chvíli, všech 65', zapis(a, ta, vse), 200)
    over('vlastní lístek přečtu', posli(f'{FS}{DOK}/listky/{a}', token=ta)[0], 200)
    over('cizí nepřečtu', posli(f'{FS}{DOK}/listky/{a}', token=tb)[0], 403)
    over('seznam nepřečtu', posli(f'{FS}{DOK}/listky', token=ta)[0], 403)
    over('cizí nesmažu', smaz(a, tb), 403)
finally:
    over('úklid lístku', smaz(a, ta), 200); smaz(b, tb)
    for t in (ta, tb): over('úklid účtu', posli(UCTY + 'delete?key=' + klic, {'idToken': t})[0], 200)
raise SystemExit(bool(chyb))
