"""Sečte lístky ve Firestore a přepíše data/vysledky.js. Jen standardní knihovna.
V GitHub Actions se přihlašuje bez klíče: GitHub potvrdí Googlu, že jde o tenhle repozitář (Workload Identity Federation).
Prostředí: PROJEKT, POSKYTOVATEL (projects/…/providers/…) a proměnné ACTIONS_ID_TOKEN_REQUEST_* od GitHubu."""
import datetime, json, os, pathlib, re, sys, time, urllib.error, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor

KOREN = pathlib.Path(__file__).resolve().parent.parent
FIRESTORE = os.environ.get('FIRESTORE_URL', 'https://firestore.googleapis.com')
NEJMIN = 20   # do tolika receptů web ukazuje označená vymyšlená čísla a k nim skutečný počet
WEB = os.environ.get('WEB_URL', 'https://bramborovejsalat.cz')
STS = os.environ.get('STS_URL', 'https://sts.googleapis.com')


def seznam_id():
    text = (KOREN / 'data/suroviny.js').read_text(encoding='utf-8')
    ids = [s['id'] for s in json.loads(text[text.index('= [') + 2:text.rindex(']') + 1])]
    if len(ids) != len(set(ids)) or not all(re.fullmatch(r'[a-z]+', i) for i in ids):
        sys.exit('Neplatné nebo opakované id v suroviny.js')
    return ids


def posli(url, data, hlavicky, precti=json.load):
    for pokus in range(4):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, data, hlavicky), timeout=70) as r:
                return precti(r)
        except urllib.error.HTTPError as e:
            if e.code not in (429, 500, 502, 503, 504) or pokus == 3:
                raise
        except (urllib.error.URLError, TimeoutError):
            if pokus == 3:
                raise
        time.sleep(2 ** pokus)


def pristup():
    google = '//iam.googleapis.com/' + os.environ['POSKYTOVATEL']
    adresa = os.environ['ACTIONS_ID_TOKEN_REQUEST_URL'] + '&audience=' + urllib.parse.quote('https:' + google, safe='')
    github = posli(adresa, None, {'authorization': 'Bearer ' + os.environ['ACTIONS_ID_TOKEN_REQUEST_TOKEN']})['value']
    return posli(STS + '/v1/token', json.dumps({
        'grantType': 'urn:ietf:params:oauth:grant-type:token-exchange', 'audience': google, 'scope': 'https://www.googleapis.com/auth/datastore',
        'requestedTokenType': 'urn:ietf:params:oauth:token-type:access_token', 'subjectTokenType': 'urn:ietf:params:oauth:token-type:jwt',
        'subjectToken': github}).encode(), {'content-type': 'application/json'})['access_token']


def obsah(text):
    return json.loads(text[text.index('= {') + 2:text.rindex(';')])


def prubeh(celkem):
    """Počet receptů na konci každého dne. Dřívější dny se přebírají z výsledků, které jsou právě na webu.
    Když se nepodaří je načíst, přepočet skončí chybou, aby se o ně nepřišlo."""
    stary = obsah(posli(WEB + '/data/vysledky.js', None, {}, lambda r: r.read().decode('utf-8'))).get('prubeh', {})
    return stary | {datetime.date.today().isoformat(): celkem}


def main():
    hlavicky = {'authorization': 'Bearer ' + pristup(), 'content-type': 'application/json'}
    url = f"{FIRESTORE}/v1/projects/{os.environ['PROJEKT']}/databases/(default)/documents:runAggregationQuery"

    def pocet(surovina=None):
        dotaz = {'from': [{'collectionId': 'listky'}]}
        if surovina:
            dotaz['where'] = {'fieldFilter': {'field': {'fieldPath': 'v.' + surovina}, 'op': 'EQUAL', 'value': {'integerValue': '1'}}}
        d = posli(url, json.dumps({'structuredAggregationQuery': {'structuredQuery': dotaz, 'aggregations': [{'alias': 'n', 'count': {}}]}}).encode(), hlavicky)
        return int(d[0]['result']['aggregateFields']['n']['integerValue'])

    ids = seznam_id()
    with ThreadPoolExecutor(8) as p:
        hlasy = dict(zip(ids, p.map(pocet, ids)))
    celkem = pocet()
    soubor = KOREN / 'data/vysledky.js'
    if celkem < NEJMIN:
        text = soubor.read_text(encoding='utf-8')
        ukazka = obsah(text)
        if not ukazka['zkusebni']:
            sys.exit('V souboru už nejsou zkušební čísla')
        soubor.write_text('// ZKUŠEBNÍ, VYMYŠLENÁ ČÍSLA. skutecnych: kolik receptů už je v databázi.\nwindow.VYSLEDKY = ' + json.dumps(ukazka | {'skutecnych': celkem, 'prubeh': prubeh(celkem)}) + ';\n', encoding='utf-8')
        print('Zatím jen', celkem, 'lístků, zůstávají zkušební čísla')
        return
    # Největší hádky: suroviny, které má v receptu nejblíž polovině lidí.
    trojka = sorted(ids, key=lambda i: abs(hlasy[i] - celkem / 2))[:3]
    vysledek = {
        'zkusebni': False, 'aktualizovano': datetime.datetime.now(datetime.timezone.utc).isoformat(timespec='seconds'),
        'listku': celkem, 'trojka': trojka, 'hlasy': hlasy, 'prubeh': prubeh(celkem)}
    # Zapisuje se až úplně nakonec: když cokoli selže, zůstanou na webu předchozí výsledky.
    soubor.write_text('// hlasy: v kolika receptech surovina je\nwindow.VYSLEDKY = ' + json.dumps(vysledek) + ';\n', encoding='utf-8')
    print('Lístků:', celkem)


if __name__ == '__main__':
    main()
